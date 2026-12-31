/**
 * 跨平台持久儲存（解除瀏覽器 Local Storage 5 MB 上限）與完整系統備份模組。
 *
 * 儲存策略：
 * - Tauri App（Windows / macOS / Linux / Android / iOS）：透過 Rust `window.tauriStorage` 讀寫 `app_data_dir/storage/*.json`（無 5 MB 上限）。
 * - 網頁版（瀏覽器）：使用 IndexedDB（`disasterpr-editor` / `kv`，容量依裝置磁碟配額可達數百 MB ～數 GB）。
 * - 若以上皆不可用，自動退回 `localStorage`。
 * - 小型介面偏好（主題、輸出格式、輸入模式等）維持放在 `localStorage`，啟動瞬間同步套用。
 *
 * 首次升級時會自動將原本 `localStorage` 中的大型資料搬移至新儲存區，確認寫入成功後才清除舊鍵，不會遺失資料。
 */
import { CardPackError } from './cardpack.js';
import { DEFAULT_LIBRARY_KEY, parseLibrary, serializeLibrary } from './library.js';
import { PLAY_HISTORY_PREFIX } from './game.js';

export const IDB_NAME = 'disasterpr-editor';
export const IDB_VERSION = 1;
export const IDB_STORE = 'kv';

export const BACKUP_FORMAT = 'disasterpr-editor-backup';
export const BACKUP_VERSION = 1;

export const LARGE_EXACT_KEYS = new Set([
  DEFAULT_LIBRARY_KEY,
  'disasterpr-editor:settings',
  'disasterpr-editor:draft',
]);

export const PREFERENCE_KEYS = [
  'disasterpr-editor:output-style',
  'disasterpr-editor:desktop-hint-dismissed',
  'disasterpr-editor:update-auto-check',
  'disasterpr-editor:update-skipped-version',
  'disasterpr-editor:q-input-mode',
];

/** 判斷儲存鍵是否屬於應存入無限容量後端的大型資料 */
export function isLargeStorageKey(key) {
  if (typeof key !== 'string' || !key) return false;
  return LARGE_EXACT_KEYS.has(key) || key.startsWith(PLAY_HISTORY_PREFIX);
}

/* ------------------------------------------------------------------ */
/* IndexedDB 低階輔助（僅瀏覽器環境）                                   */
/* ------------------------------------------------------------------ */

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('無法開啟 IndexedDB'));
  });
}

function idbGetAll(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const out = new Map();
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
          out.set(cursor.key, cursor.value);
        }
        cursor.continue();
      } else {
        resolve(out);
      }
    };
    req.onerror = () => reject(req.error ?? new Error('讀取 IndexedDB 失敗'));
  });
}

function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error ?? new Error('寫入 IndexedDB 失敗'));
    tx.onabort = () => reject(tx.error ?? new Error('寫入 IndexedDB 已中斷'));
  });
}

function idbDelete(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error ?? new Error('刪除 IndexedDB 失敗'));
  });
}

/* ------------------------------------------------------------------ */
/* 同步介面包裝器（供 library.js / game.js / app.js 無痛共用）         */
/* ------------------------------------------------------------------ */

function safeLocalStorage() {
  try {
    const k = '__disasterpr-editor-test__';
    localStorage.setItem(k, k);
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}

function estimateCacheBytes(cache) {
  let chars = 0;
  for (const [k, v] of cache) {
    chars += String(k).length + String(v).length;
  }
  return chars * 2;
}

/**
 * 建立同步介面 Storage Adapter。
 * - 大型資料鍵：同步讀寫記憶體快取，背景依序非同步持久化至 Tauri 檔案／IndexedDB。
 * - 小型偏好鍵：直接讀寫 localStorage。
 */
export function createStorageAdapter({
  backend = 'localstorage',
  cache = new Map(),
  local = null,
  persistSet = null,
  persistRemove = null,
  getCustomUsage = null,
} = {}) {
  const isUnlimited = backend === 'tauri' || backend === 'indexeddb';
  let writeQueue = Promise.resolve();
  let lastError = null;

  const enqueue = (fn) => {
    writeQueue = writeQueue
      .then(fn)
      .then(() => { lastError = null; })
      .catch((err) => { lastError = err?.message ?? String(err); });
    return writeQueue;
  };

  return {
    available: isUnlimited || Boolean(local),
    backend,
    get lastError() { return lastError; },
    getItem(key) {
      if (isUnlimited && isLargeStorageKey(key)) {
        return cache.has(key) ? cache.get(key) : null;
      }
      try { return local ? local.getItem(key) : (cache.get(key) ?? null); } catch { return null; }
    },
    setItem(key, value) {
      const str = String(value);
      if (isUnlimited && isLargeStorageKey(key)) {
        cache.set(key, str);
        if (persistSet) enqueue(() => persistSet(key, str));
        return;
      }
      if (local) local.setItem(key, str);
      else cache.set(key, str);
    },
    removeItem(key) {
      if (isUnlimited && isLargeStorageKey(key)) {
        cache.delete(key);
        if (persistRemove) enqueue(() => persistRemove(key));
        return;
      }
      try {
        if (local) local.removeItem(key);
        else cache.delete(key);
      } catch { /* 忽略 */ }
    },
    trySet(key, value) {
      try { this.setItem(key, value); } catch { /* 忽略 */ }
    },
    keys() {
      const set = new Set();
      if (isUnlimited) {
        for (const k of cache.keys()) set.add(k);
      }
      if (local) {
        try {
          for (let i = 0; i < local.length; i++) {
            const k = local.key(i);
            if (k) set.add(k);
          }
        } catch { /* 忽略 */ }
      }
      return [...set];
    },
    get length() {
      return this.keys().length;
    },
    key(i) {
      return this.keys()[i] ?? null;
    },
    flush() {
      return writeQueue;
    },
    async getUsageInfo() {
      if (typeof getCustomUsage === 'function') {
        return getCustomUsage(cache);
      }
      const usage = estimateCacheBytes(cache);
      return { backend, usage, limit: 5 * 1024 * 1024, unlimited: false, dir: null };
    },
  };
}

/**
 * 將原本 localStorage 內的大型資料自動搬移至新儲存後端。
 * 確認寫入成功後才從 localStorage 移除，確保零資料遺失。
 */
export async function migrateLegacyLocalStorage({ local, cache, persistSet }) {
  if (!local || typeof persistSet !== 'function') return [];
  const toMigrate = [];
  try {
    for (let i = 0; i < local.length; i++) {
      const k = local.key(i);
      if (k && isLargeStorageKey(k) && !cache.has(k)) {
        const val = local.getItem(k);
        if (typeof val === 'string') toMigrate.push([k, val]);
      }
    }
  } catch {
    return [];
  }
  const migrated = [];
  for (const [k, val] of toMigrate) {
    try {
      await persistSet(k, val);
      cache.set(k, val);
      local.removeItem(k);
      migrated.push(k);
    } catch {
      // 搬移失敗時保留 localStorage 原資料
    }
  }
  return migrated;
}

/**
 * 初始化目前執行環境的最佳持久儲存後端（Tauri 檔案 → IndexedDB → localStorage）。
 */
export async function initPersistentStorage() {
  const local = safeLocalStorage();

  // 1. Tauri 全平台本機實體檔案
  if (typeof window !== 'undefined' && window.tauriStorage) {
    try {
      const ts = window.tauriStorage;
      const stats = await ts.stats();
      const cache = new Map();
      for (const key of stats?.keys ?? []) {
        if (!isLargeStorageKey(key)) continue;
        const val = await ts.get(key);
        if (typeof val === 'string') cache.set(key, val);
      }
      await migrateLegacyLocalStorage({
        local,
        cache,
        persistSet: (k, v) => ts.set(k, v),
      });
      return createStorageAdapter({
        backend: 'tauri',
        cache,
        local,
        persistSet: (k, v) => ts.set(k, v),
        persistRemove: (k) => ts.remove(k),
        getCustomUsage: async (c) => {
          try {
            const s = await ts.stats();
            return {
              backend: 'tauri',
              usage: Number(s?.totalBytes) || estimateCacheBytes(c),
              limit: null,
              unlimited: true,
              dir: s?.dir ?? null,
            };
          } catch {
            return {
              backend: 'tauri',
              usage: estimateCacheBytes(c),
              limit: null,
              unlimited: true,
              dir: null,
            };
          }
        },
      });
    } catch {
      // 若 Tauri 檔案介面暫時異常，繼續退回 IndexedDB
    }
  }

  // 2. 瀏覽器 IndexedDB
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openIdb();
      const cache = await idbGetAll(db);
      await migrateLegacyLocalStorage({
        local,
        cache,
        persistSet: (k, v) => idbPut(db, k, v),
      });
      return createStorageAdapter({
        backend: 'indexeddb',
        cache,
        local,
        persistSet: (k, v) => idbPut(db, k, v),
        persistRemove: (k) => idbDelete(db, k),
        getCustomUsage: async (c) => {
          let usage = estimateCacheBytes(c);
          let limit = null;
          try {
            if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
              const est = await navigator.storage.estimate();
              if (Number.isFinite(est?.quota) && est.quota > 0) limit = est.quota;
              if (Number.isFinite(est?.usage) && est.usage > usage) usage = est.usage;
            }
          } catch { /* 忽略 */ }
          return {
            backend: 'indexeddb',
            usage,
            limit,
            unlimited: true,
            dir: null,
          };
        },
      });
    } catch {
      // 無痕模式或 IndexedDB 被停用時退回 localStorage
    }
  }

  // 3. 退回 localStorage
  return createStorageAdapter({
    backend: 'localstorage',
    cache: new Map(),
    local,
    getCustomUsage: async () => {
      let chars = 0;
      if (local) {
        try {
          for (let i = 0; i < local.length; i++) {
            const k = local.key(i);
            if (k) chars += k.length + (local.getItem(k) ?? '').length;
          }
        } catch { /* 忽略 */ }
      }
      return {
        backend: 'localstorage',
        usage: chars * 2,
        limit: 5 * 1024 * 1024,
        unlimited: false,
        dir: null,
      };
    },
  });
}

/* ------------------------------------------------------------------ */
/* 完整系統資料備份匯出與還原（純邏輯，可在 Node.js 測試）              */
/* ------------------------------------------------------------------ */

/**
 * 產生完整系統備份 JSON 物件。
 * @param {{library: object, playHistory?: Record<string, object[]>, preferences?: Record<string, string>, appVersion?: string, exportedAt?: string}} input
 */
export function createSystemBackup({
  library,
  playHistory = {},
  preferences = {},
  appVersion = '',
  exportedAt = new Date().toISOString(),
}) {
  const serializedLib = JSON.parse(serializeLibrary(library));
  const cleanHistory = {};
  for (const [key, list] of Object.entries(playHistory ?? {})) {
    if (Array.isArray(list) && list.length > 0) {
      cleanHistory[key] = structuredClone(list);
    }
  }
  const cleanPrefs = {};
  for (const [key, val] of Object.entries(preferences ?? {})) {
    if (typeof val === 'string') cleanPrefs[key] = val;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    appVersion: String(appVersion ?? ''),
    library: serializedLib,
    playHistory: cleanHistory,
    preferences: cleanPrefs,
  };
}

/**
 * 解析並驗證系統備份 JSON 文字。
 * @param {string} text
 * @returns {{exportedAt: string, appVersion: string, library: object, skipped: number, playHistory: Record<string, object[]>, preferences: Record<string, string>}}
 * @throws {CardPackError}
 */
export function parseSystemBackup(text) {
  if (typeof text !== 'string') throw new CardPackError('備份內容必須是文字');
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new CardPackError('備份檔案是空的');
  let data;
  try {
    data = JSON.parse(trimmed);
  } catch (err) {
    throw new CardPackError(`備份檔案不是有效的 JSON：${err.message}`, { cause: err });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new CardPackError('備份檔案必須是 JSON 物件');
  }
  if (data.format !== BACKUP_FORMAT) {
    throw new CardPackError('這不是災難公關編輯器的完整系統備份檔（format 欄位不符）');
  }
  if (!data.library || typeof data.library !== 'object') {
    throw new CardPackError('備份檔案缺少有效的 library 卡包庫資料');
  }
  const { library, skipped } = parseLibrary(JSON.stringify(data.library));
  const playHistory = {};
  if (data.playHistory && typeof data.playHistory === 'object' && !Array.isArray(data.playHistory)) {
    for (const [k, v] of Object.entries(data.playHistory)) {
      if (Array.isArray(v)) playHistory[k] = v;
    }
  }
  const preferences = {};
  if (data.preferences && typeof data.preferences === 'object' && !Array.isArray(data.preferences)) {
    for (const [k, v] of Object.entries(data.preferences)) {
      if (typeof v === 'string') preferences[k] = v;
    }
  }
  return {
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    appVersion: typeof data.appVersion === 'string' ? data.appVersion : '',
    library,
    skipped,
    playHistory,
    preferences,
  };
}
