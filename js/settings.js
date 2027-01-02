/**
 * 遊戲設定檔（settings.json）處理。
 *
 * 本模組不依賴 DOM。設定檔中的文字卡包存放在 deckShelfData 欄位，
 * 其值是「JSON 字串」，內容為 {"pages":[{"label":"","answers":[],"questions":[]}, …]}，
 * 每個 page 是一個卡包欄位（空欄位為 label 空白且沒有內容）。
 * selectedCustomDeckIndices 記錄遊戲中啟用的欄位索引。
 *
 * 為避免改變遊戲的其他設定（例如 0.0 這類數字格式），輸出時只會替換
 * deckShelfData 與 selectedCustomDeckIndices 兩個欄位的原始文字，其他內容逐字元保留。
 * 圖片卡包（imageDeckShelfData）目前不支援編輯，會原樣保留。
 *
 * Steam 工作坊卡包的啟用狀態記錄在 selectedCommunity*FileIds（工作坊物品 ID 陣列），
 * 目前只讀取、不會修改。
 */
import {
  CardPackError,
  OutputStyle,
  PACK_MODE,
  createImageAnswer,
  createPack,
  createQuestion,
  detectInputStyle,
  escapeNonAscii,
  imageAnswerKey,
  imageQuestionKey,
  isMediaPack,
  normalizePackMode,
  nowTimestamp,
} from './cardpack.js';
import { addPack, getEntry, createOrigin, OriginType } from './library.js';

export const DECK_SHELF_KEY = 'deckShelfData';
export const IMAGE_DECK_SHELF_KEY = 'imageDeckShelfData';
export const GIF_DECK_SHELF_KEY = 'gifDeckShelfData';
export const SELECTED_DECKS_KEY = 'selectedCustomDeckIndices';
export const SELECTED_IMAGE_DECKS_KEY = 'selectedImageCustomDeckIndices';
export const SELECTED_GIF_DECKS_KEY = 'selectedGifCustomDeckIndices';

export const SHELF_SPECS = Object.freeze({
  [PACK_MODE.GENERAL]: Object.freeze({
    mode: PACK_MODE.GENERAL,
    shelfKey: DECK_SHELF_KEY,
    selectedKey: SELECTED_DECKS_KEY,
    isMedia: false,
    label: '經典',
  }),
  [PACK_MODE.IMAGE]: Object.freeze({
    mode: PACK_MODE.IMAGE,
    shelfKey: IMAGE_DECK_SHELF_KEY,
    selectedKey: SELECTED_IMAGE_DECKS_KEY,
    isMedia: true,
    label: '簡報',
  }),
  [PACK_MODE.GIF]: Object.freeze({
    mode: PACK_MODE.GIF,
    shelfKey: GIF_DECK_SHELF_KEY,
    selectedKey: SELECTED_GIF_DECKS_KEY,
    isMedia: true,
    label: '動圖',
  }),
});

/** 啟用的工作坊卡包：整體（舊版／經典同步欄位）、經典、簡報、動圖 */
export const COMMUNITY_KEYS = Object.freeze({
  all: 'selectedCommunityFileIds',
  general: 'selectedCommunityGeneralFileIds',
  image: 'selectedCommunityImageFileIds',
  gif: 'selectedCommunityGifFileIds',
});

/** 遊戲中每個模式最多可同時啟用的工作坊卡包數量 */
export const MAX_COMMUNITY_PER_MODE = 7;

/* ------------------------------------------------------------------ */
/* JSON 原始文字掃描                                                   */
/* ------------------------------------------------------------------ */

const WS = new Set([' ', '\t', '\n', '\r']);

function skipWs(text, i) {
  while (i < text.length && WS.has(text[i])) i += 1;
  return i;
}

/** 從字串開頭的引號掃到結尾引號之後 */
function scanString(text, i) {
  i += 1;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') i += 2;
    else if (c === '"') return i + 1;
    else i += 1;
  }
  throw new CardPackError('JSON 字串沒有結尾');
}

/** 掃描一個 JSON 值，回傳結束位置 */
function scanValue(text, i) {
  const c = text[i];
  if (c === '"') return scanString(text, i);
  if (c === '{' || c === '[') {
    let depth = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '"') { i = scanString(text, i); continue; }
      if (ch === '{' || ch === '[') depth += 1;
      else if (ch === '}' || ch === ']') {
        depth -= 1;
        if (depth === 0) return i + 1;
      }
      i += 1;
    }
    throw new CardPackError('JSON 括號沒有對應');
  }
  // 數字、true、false、null
  while (i < text.length && !WS.has(text[i]) && text[i] !== ',' && text[i] !== '}' && text[i] !== ']') i += 1;
  return i;
}

/**
 * 找出 JSON 物件最外層每個欄位值在原始文字中的位置。
 * @param {string} text 必須是合法的 JSON 物件
 * @returns {Map<string, {start: number, end: number}>}
 */
export function scanTopLevelMembers(text) {
  const members = new Map();
  let i = skipWs(text, 0);
  if (text[i] !== '{') throw new CardPackError('設定檔必須是 JSON 物件');
  i = skipWs(text, i + 1);
  if (text[i] === '}') return members;
  for (;;) {
    const keyStart = i;
    i = scanString(text, i);
    const key = JSON.parse(text.slice(keyStart, i));
    i = skipWs(text, i);
    if (text[i] !== ':') throw new CardPackError('JSON 格式錯誤');
    i = skipWs(text, i + 1);
    const start = i;
    i = scanValue(text, i);
    members.set(key, { start, end: i });
    i = skipWs(text, i);
    if (text[i] === ',') { i = skipWs(text, i + 1); continue; }
    if (text[i] === '}') return members;
    throw new CardPackError('JSON 格式錯誤');
  }
}

/**
 * 將 JSON 文字中的 \uXXXX（非 ASCII 字元）還原為原始字元，其他跳脫序列保持不變。
 * 與 escapeNonAscii 互為反向操作。
 */
export function unescapeNonAscii(json) {
  return json.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, (m, body) => {
    if (body.length !== 5) return m;
    const code = parseInt(body.slice(1), 16);
    return code >= 0x7f ? String.fromCharCode(code) : m;
  });
}

/* ------------------------------------------------------------------ */
/* 解析                                                                */
/* ------------------------------------------------------------------ */

/** 判斷已解析的 JSON 是否像遊戲設定檔 */
export function looksLikeSettings(data) {
  return Boolean(data) && typeof data === 'object' && !Array.isArray(data) && typeof data[DECK_SHELF_KEY] === 'string';
}

function parseShelf(raw, key) {
  let shelf;
  try {
    shelf = JSON.parse(raw);
  } catch (err) {
    throw new CardPackError(`設定檔的 ${key} 內容損毀：${err.message}`, { cause: err });
  }
  if (!shelf || typeof shelf !== 'object' || !Array.isArray(shelf.pages)) {
    throw new CardPackError(`設定檔的 ${key} 缺少 pages 陣列`);
  }
  return shelf;
}

/** 驗證並正規化設定檔中的一個文字卡包欄位 */
function normalizePage(page, index) {
  const where = `第 ${index + 1} 個卡包欄位`;
  if (!page || typeof page !== 'object' || Array.isArray(page)) throw new CardPackError(`${where}格式不正確`);
  const label = page.label ?? '';
  if (typeof label !== 'string') throw new CardPackError(`${where}的 label 必須是字串`);
  const answers = page.answers ?? [];
  if (!Array.isArray(answers) || answers.some((a) => typeof a !== 'string')) {
    throw new CardPackError(`${where}的 answers 必須是字串陣列`);
  }
  const questions = page.questions ?? [];
  if (!Array.isArray(questions)) throw new CardPackError(`${where}的 questions 必須是陣列`);
  questions.forEach((q, qi) => {
    if (!q || typeof q !== 'object' || typeof q.segmentA !== 'string' || typeof q.segmentB !== 'string' ||
        (q.segmentC !== undefined && typeof q.segmentC !== 'string')) {
      throw new CardPackError(`${where}的第 ${qi + 1} 個題目格式不正確`);
    }
  });
  return page;
}

/** 驗證並正規化設定檔中的一個簡報／動圖卡包欄位 */
function normalizeMediaPage(page, index, modeLabel = '簡報') {
  const where = `${modeLabel}第 ${index + 1} 個卡包欄位`;
  if (!page || typeof page !== 'object' || Array.isArray(page)) throw new CardPackError(`${where}格式不正確`);
  const label = page.label ?? '';
  if (typeof label !== 'string') throw new CardPackError(`${where}的 label 必須是字串`);
  const questions = page.questions ?? [];
  if (!Array.isArray(questions) || questions.some((q) => typeof q !== 'string')) {
    throw new CardPackError(`${where}的 questions 必須是字串陣列`);
  }
  const answers = page.answers ?? [];
  if (!Array.isArray(answers)) throw new CardPackError(`${where}的 answers 必須是陣列`);
  answers.forEach((a, ai) => {
    if (!a || typeof a !== 'object') throw new CardPackError(`${where}的第 ${ai + 1} 張圖片卡格式不正確`);
  });
  return page;
}

function parseSelectedIndices(rawSelected, maxLen) {
  return Array.isArray(rawSelected)
    ? rawSelected.filter((n) => Number.isInteger(n) && n >= 0 && n < maxLen)
    : [];
}

/**
 * 解析遊戲設定檔文字（完整支援經典 deckShelfData、簡報 imageDeckShelfData、動圖 gifDeckShelfData）。
 */
export function parseSettings(text) {
  if (typeof text !== 'string') throw new CardPackError('輸入必須是文字');
  const clean = text.replace(/^﻿/, '');
  let data;
  try {
    data = JSON.parse(clean);
  } catch (err) {
    throw new CardPackError(`不是有效的 JSON：${err.message}`, { cause: err });
  }
  if (!looksLikeSettings(data)) {
    throw new CardPackError(`找不到 ${DECK_SHELF_KEY} 欄位，看起來不是遊戲設定檔`);
  }
  const members = scanTopLevelMembers(clean);

  const generalShelf = parseShelf(data[DECK_SHELF_KEY], DECK_SHELF_KEY);
  const generalPages = generalShelf.pages.map(normalizePage);
  const generalSelected = parseSelectedIndices(data[SELECTED_DECKS_KEY], generalPages.length);

  const shelves = {
    [PACK_MODE.GENERAL]: {
      present: true,
      shelf: generalShelf,
      pages: generalPages,
      selected: generalSelected,
    },
  };

  for (const mode of [PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    const spec = SHELF_SPECS[mode];
    if (typeof data[spec.shelfKey] === 'string') {
      const shelf = parseShelf(data[spec.shelfKey], spec.shelfKey);
      const pages = shelf.pages.map((p, idx) => normalizeMediaPage(p, idx, spec.label));
      const selected = parseSelectedIndices(data[spec.selectedKey], pages.length);
      shelves[mode] = { present: true, shelf, pages, selected };
    } else {
      shelves[mode] = { present: false, shelf: null, pages: [], selected: [] };
    }
  }

  const imagePages = shelves[PACK_MODE.IMAGE].pages;
  const gifPages = shelves[PACK_MODE.GIF].pages;

  return {
    text: clean,
    data,
    shelf: generalShelf,
    pages: generalPages,
    selected: generalSelected,
    shelves,
    inputStyle: detectInputStyle(clean),
    imagePageCount: imagePages.length,
    imageContentCount: imagePages.filter((p) => !isEmptyPage(p)).length,
    gifPageCount: gifPages.length,
    gifContentCount: gifPages.filter((p) => !isEmptyPage(p)).length,
    community: parseCommunitySelection(clean, members),
  };
}

/**
 * 讀取啟用的工作坊卡包 ID。ID 可能超過 JavaScript 的安全整數範圍，因此直接從原始文字取出，以字串表示。
 * 注意：遊戲本體會將經典模式的啟用清單同時寫入 `selectedCommunityGeneralFileIds` 與舊版相容欄位 `selectedCommunityFileIds`，
 * 簡報與動圖則分別獨立存於 `selectedCommunityImageFileIds` 與 `selectedCommunityGifFileIds`（各模式上限皆為 7 包）。
 * @returns {{all: string[], general: string[], image: string[], gif: string[], hasKey: Record<string, boolean>, byMode: Record<string, string[]>, legacyMismatch: boolean}}
 */
export function parseCommunitySelection(text, members = scanTopLevelMembers(text)) {
  const out = {};
  const hasKey = {};
  for (const [name, key] of Object.entries(COMMUNITY_KEYS)) {
    const span = members.get(key);
    hasKey[name] = Boolean(span);
    const raw = span ? text.slice(span.start, span.end) : '';
    out[name] = raw.startsWith('[')
      ? [...new Set([...raw.matchAll(/"?(\d+)"?/g)].map((m) => m[1].replace(/^0+(?=\d)/, '')))]
      : [];
  }
  const generalIds = hasKey.general ? out.general : out.all;
  const legacyMismatch = hasKey.general && hasKey.all &&
    (out.general.length !== out.all.length || out.general.some((id) => !out.all.includes(id)));
  out.hasKey = hasKey;
  out.byMode = {
    [PACK_MODE.GENERAL]: [...generalIds],
    [PACK_MODE.IMAGE]: [...out.image],
    [PACK_MODE.GIF]: [...out.gif],
  };
  out.legacyMismatch = legacyMismatch;
  return out;
}

/** 正規化單一模式的工作坊 ID 陣列（僅保留純數字字串並去重） */
export function normalizeCommunityIds(ids) {
  if (!Array.isArray(ids)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of ids) {
    const clean = String(raw ?? '').trim().replace(/^0+(?=\d)/, '');
    if (!/^\d+$/.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/** 依設定檔與可選覆寫值產生各模式的工作坊啟用清單 `{ general, image, gif }` */
export function normalizeCommunityByMode(doc, rawByMode = null) {
  const base = doc?.community?.byMode ?? {
    [PACK_MODE.GENERAL]: doc?.community?.hasKey?.general ? (doc.community.general ?? []) : (doc?.community?.all ?? []),
    [PACK_MODE.IMAGE]: doc?.community?.image ?? [],
    [PACK_MODE.GIF]: doc?.community?.gif ?? [],
  };
  return {
    [PACK_MODE.GENERAL]: normalizeCommunityIds(rawByMode?.[PACK_MODE.GENERAL] ?? base[PACK_MODE.GENERAL]),
    [PACK_MODE.IMAGE]: normalizeCommunityIds(rawByMode?.[PACK_MODE.IMAGE] ?? base[PACK_MODE.IMAGE]),
    [PACK_MODE.GIF]: normalizeCommunityIds(rawByMode?.[PACK_MODE.GIF] ?? base[PACK_MODE.GIF]),
  };
}

/** 工作坊卡包在設定檔（或編輯中的 communityByMode）中的啟用狀態 */
export function communityStatus(doc, fileId, communityByMode = null) {
  const id = String(fileId ?? '').trim();
  const byMode = communityByMode
    ? normalizeCommunityByMode(doc, communityByMode)
    : (doc?.community ? normalizeCommunityByMode(doc) : null);
  if (!byMode) return null;
  const general = byMode[PACK_MODE.GENERAL].includes(id);
  const image = byMode[PACK_MODE.IMAGE].includes(id);
  const gif = byMode[PACK_MODE.GIF].includes(id);
  return { enabled: general || image || gif, general, image, gif };
}

/* ------------------------------------------------------------------ */
/* 卡包欄位與卡包互轉                                                  */
/* ------------------------------------------------------------------ */

/** 欄位是否為空（沒有名稱也沒有內容） */
export function isEmptyPage(page) {
  return !page || ((page.label ?? '').trim() === '' &&
    !(page.answers?.length) && !(page.questions?.length));
}

/** 空白卡包欄位 */
export function emptyPage() {
  return { label: '', answers: [], questions: [] };
}

/** 將設定檔的卡包欄位轉換為卡包（匯入／匯出格式） */
export function pageToPack(page, { createdAt = nowTimestamp(), mode } = {}) {
  const pack = createPack({ label: page.label ?? '', createdAt, mode });
  pack.answers = [...(page.answers ?? [])];
  pack.questions = (page.questions ?? []).map((q) => createQuestion(q));
  return pack;
}

/** 將卡包轉換為設定檔的卡包欄位（設定檔只存 label、answers、questions） */
export function packToPage(pack) {
  return {
    label: pack.label,
    answers: [...pack.answers],
    questions: pack.questions.map((q) => ({
      segmentA: q.segmentA,
      segmentB: q.segmentB,
      segmentC: q.segmentC ?? '',
    })),
  };
}

/** 卡包欄位的內容比對鍵（用於找出相同內容的卡包） */
export function pageContentKey(page) {
  return JSON.stringify(packToPage({
    label: page.label ?? '',
    answers: page.answers ?? [],
    questions: (page.questions ?? []).map((q) => createQuestion(q)),
  }));
}

/* ------------------------------------------------------------------ */
/* 輸出                                                                */
/* ------------------------------------------------------------------ */

function replaceMember(text, key, rawValue) {
  const members = scanTopLevelMembers(text);
  const span = members.get(key);
  if (span) return text.slice(0, span.start) + rawValue + text.slice(span.end);
  // 欄位不存在時，加在物件結尾
  const end = text.lastIndexOf('}');
  const before = text.slice(0, end).trimEnd();
  const sep = before.endsWith('{') ? '' : ',';
  return `${before}${sep}${JSON.stringify(key)}:${rawValue}${text.slice(end)}`;
}

/** 將設定檔的簡報／動圖卡包欄位轉換為卡包（保留 fileName / gsUrl / publicUrl / timestampMs） */
export function mediaPageToPack(page, { createdAt = nowTimestamp(), mode = PACK_MODE.IMAGE } = {}) {
  const normalizedMode = normalizePackMode(mode) === PACK_MODE.GIF ? PACK_MODE.GIF : PACK_MODE.IMAGE;
  const pack = createPack({ label: page.label ?? '', createdAt, mode: normalizedMode });
  pack.imageQuestions = [...(page.questions ?? [])];
  pack.imageAnswers = (page.answers ?? []).map((a) => {
    const url = String(a?.publicUrl || a?.url || '');
    const card = createImageAnswer(url, a?.width, a?.height);
    if (typeof a?.fileName === 'string') card.fileName = a.fileName;
    if (typeof a?.gsUrl === 'string') card.gsUrl = a.gsUrl;
    if (typeof a?.publicUrl === 'string') card.publicUrl = a.publicUrl;
    if (typeof a?.timestampMs === 'number' && Number.isFinite(a.timestampMs)) card.timestampMs = a.timestampMs;
    return card;
  });
  return pack;
}

/** 將簡報／動圖卡包轉換為設定檔的卡包欄位（符合 DisasterPRPlus 遊戲格式） */
export function packToMediaPage(pack) {
  const now = Date.now();
  return {
    label: pack.label ?? '',
    answers: (pack.imageAnswers ?? []).map((card) => {
      const publicUrl = String(card?.url || card?.publicUrl || '');
      return {
        fileName: typeof card?.fileName === 'string' ? card.fileName : '',
        width: Number(card?.width) > 0 ? Math.round(Number(card.width)) : 500,
        height: Number(card?.height) > 0 ? Math.round(Number(card.height)) : 500,
        gsUrl: typeof card?.gsUrl === 'string' ? card.gsUrl : '',
        publicUrl,
        timestampMs: typeof card?.timestampMs === 'number' && Number.isFinite(card.timestampMs) ? card.timestampMs : now,
      };
    }),
    questions: [...(pack.imageQuestions ?? [])],
  };
}

/** 簡報／動圖卡包欄位的內容比對鍵 */
export function mediaPageContentKey(page, mode = PACK_MODE.IMAGE) {
  const normMode = normalizePackMode(mode) === PACK_MODE.GIF ? PACK_MODE.GIF : PACK_MODE.IMAGE;
  return JSON.stringify({
    mode: normMode,
    label: page?.label ?? '',
    questions: (page?.questions ?? []).map(imageQuestionKey),
    answers: (page?.answers ?? []).map((a) => String(a?.publicUrl || a?.url || '').trim()),
  });
}

function packMediaContentKey(pack) {
  const normMode = normalizePackMode(pack?.mode) === PACK_MODE.GIF ? PACK_MODE.GIF : PACK_MODE.IMAGE;
  return JSON.stringify({
    mode: normMode,
    label: pack?.label ?? '',
    questions: (pack?.imageQuestions ?? []).map(imageQuestionKey),
    answers: (pack?.imageAnswers ?? []).map(imageAnswerKey),
  });
}

/** 將純數字工作坊 ID 陣列輸出為無引號 JSON 整數陣列（避免超過 JS 安全整數造成精度流失，並相容 Unity ulong[]） */
function formatCommunityIdArray(ids) {
  const clean = normalizeCommunityIds(ids);
  if (clean.length > MAX_COMMUNITY_PER_MODE) {
    throw new CardPackError(`單一模式最多只能同時啟用 ${MAX_COMMUNITY_PER_MODE} 個工作坊卡包（目前選了 ${clean.length} 個）`);
  }
  return `[${clean.join(',')}]`;
}

/**
 * 產生修改後的設定檔文字。只替換有變更的模式欄位、啟用清單與工作坊啟用清單，其他內容逐字元保留。
 * 支援舊介面 `{ pages, selected, style }`（僅經典），以及新介面 `{ shelves: { general, image, gif }, community, style }`。
 */
export function buildSettings(doc, { pages, selected, shelves, community, style } = {}) {
  let text = doc.text;
  if (doc.inputStyle === 'escaped') text = unescapeNonAscii(text);

  const updates = {};
  if (shelves && typeof shelves === 'object') {
    for (const mode of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
      if (shelves[mode]) updates[mode] = shelves[mode];
    }
  } else {
    updates[PACK_MODE.GENERAL] = { pages: pages ?? doc.pages, selected: selected ?? doc.selected };
  }

  for (const [mode, change] of Object.entries(updates)) {
    const spec = SHELF_SPECS[mode];
    const orig = doc.shelves?.[mode];
    if (!spec || !orig?.present) continue;
    const outPages = change.pages ?? orig.pages;
    if (outPages.length !== orig.pages.length) {
      throw new CardPackError(`${spec.label}卡包欄位數量必須與原設定檔相同`);
    }
    const shelfObj = { ...orig.shelf, pages: outPages };
    const indices = [...new Set(change.selected ?? orig.selected)]
      .filter((n) => Number.isInteger(n) && n >= 0 && n < outPages.length)
      .sort((a, b) => a - b);
    text = replaceMember(text, spec.shelfKey, JSON.stringify(JSON.stringify(shelfObj)));
    text = replaceMember(text, spec.selectedKey, JSON.stringify(indices));
  }

  if (community && typeof community === 'object') {
    const members = scanTopLevelMembers(text);
    const norm = normalizeCommunityByMode(doc, community);
    const generalRaw = formatCommunityIdArray(norm[PACK_MODE.GENERAL]);
    // 經典模式：遊戲本體同時維護 selectedCommunityGeneralFileIds 與舊版 selectedCommunityFileIds
    if (members.has(COMMUNITY_KEYS.general) || norm[PACK_MODE.GENERAL].length > 0 || !members.has(COMMUNITY_KEYS.all)) {
      text = replaceMember(text, COMMUNITY_KEYS.general, generalRaw);
    }
    if (members.has(COMMUNITY_KEYS.all) || norm[PACK_MODE.GENERAL].length > 0) {
      text = replaceMember(text, COMMUNITY_KEYS.all, generalRaw);
    }
    if (members.has(COMMUNITY_KEYS.image) || doc.shelves?.[PACK_MODE.IMAGE]?.present || norm[PACK_MODE.IMAGE].length > 0) {
      text = replaceMember(text, COMMUNITY_KEYS.image, formatCommunityIdArray(norm[PACK_MODE.IMAGE]));
    }
    if (members.has(COMMUNITY_KEYS.gif) || doc.shelves?.[PACK_MODE.GIF]?.present || norm[PACK_MODE.GIF].length > 0) {
      text = replaceMember(text, COMMUNITY_KEYS.gif, formatCommunityIdArray(norm[PACK_MODE.GIF]));
    }
  }

  const targetStyle = style ?? (doc.inputStyle === 'escaped' ? OutputStyle.ESCAPED : OutputStyle.RAW);
  if (targetStyle === OutputStyle.ESCAPED) return escapeNonAscii(text);
  if (targetStyle === OutputStyle.RAW) return text;
  throw new CardPackError(`未知的輸出樣式：${targetStyle}`);
}

/* ------------------------------------------------------------------ */
/* 與卡包庫連結                                                        */
/* ------------------------------------------------------------------ */

/**
 * 將設定檔中所有模式（經典、簡報、動圖）有內容的卡包欄位加入卡包庫，並回傳各模式欄位對應。
 */
export function linkSettingsToLibrary(library, doc, { fileName = 'settings.json' } = {}) {
  const existingGeneral = new Map();
  const existingMedia = new Map();
  for (const entry of library.entries) {
    if (isMediaPack(entry.pack)) {
      const k = packMediaContentKey(entry.pack);
      if (!existingMedia.has(k)) existingMedia.set(k, entry);
    } else {
      const k = pageContentKey(packToPage(entry.pack));
      if (!existingGeneral.has(k)) existingGeneral.set(k, entry);
    }
  }

  const slotsByMode = {
    [PACK_MODE.GENERAL]: [],
    [PACK_MODE.IMAGE]: [],
    [PACK_MODE.GIF]: [],
  };
  const addedByMode = { [PACK_MODE.GENERAL]: 0, [PACK_MODE.IMAGE]: 0, [PACK_MODE.GIF]: 0 };
  const reusedByMode = { [PACK_MODE.GENERAL]: 0, [PACK_MODE.IMAGE]: 0, [PACK_MODE.GIF]: 0 };
  let added = 0;
  let reused = 0;

  for (const mode of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    const spec = SHELF_SPECS[mode];
    const shelfInfo = doc.shelves?.[mode];
    if (!shelfInfo?.present) continue;
    slotsByMode[mode] = shelfInfo.pages.map((page, i) => {
      const enabled = shelfInfo.selected.includes(i);
      if (isEmptyPage(page)) return { entryId: null, enabled };
      const map = spec.isMedia ? existingMedia : existingGeneral;
      const key = spec.isMedia ? mediaPageContentKey(page, mode) : pageContentKey(page);
      let entry = map.get(key);
      if (entry) {
        reused += 1;
        reusedByMode[mode] += 1;
      } else {
        const pack = spec.isMedia ? mediaPageToPack(page, { mode }) : pageToPack(page);
        entry = addPack(library, pack, {
          activate: false,
          origin: createOrigin(OriginType.SETTINGS, `${fileName}・${spec.label}欄位 ${i + 1}`),
        });
        map.set(key, entry);
        added += 1;
        addedByMode[mode] += 1;
      }
      return { entryId: entry.id, enabled };
    });
  }

  return {
    slots: slotsByMode[PACK_MODE.GENERAL],
    slotsByMode,
    added,
    reused,
    addedByMode,
    reusedByMode,
  };
}

/**
 * 依指定模式的欄位對應產生設定檔的卡包欄位與啟用清單。
 */
export function resolveSlots(library, doc, slots, mode = PACK_MODE.GENERAL) {
  const spec = SHELF_SPECS[mode] ?? SHELF_SPECS[PACK_MODE.GENERAL];
  const origPages = doc.shelves?.[spec.mode]?.pages ?? (spec.mode === PACK_MODE.GENERAL ? doc.pages : []);
  const missing = [];
  const emptyEnabled = [];
  const selected = [];
  const pages = origPages.map((original, i) => {
    const slot = slots?.[i] ?? { entryId: null, enabled: false };
    let page;
    if (slot.entryId === null) {
      page = emptyPage();
    } else {
      const entry = getEntry(library, slot.entryId);
      if (entry) {
        page = spec.isMedia ? packToMediaPage(entry.pack) : packToPage(entry.pack);
      } else {
        missing.push(i);
        page = original;
      }
    }
    if (slot.enabled) {
      if (isEmptyPage(page)) emptyEnabled.push(i);
      else selected.push(i);
    }
    return page;
  });
  return { pages, selected, missing, emptyEnabled };
}

/** 一次解析設定檔中所有存在模式的欄位 */
export function resolveAllSlots(library, doc, slotsByMode) {
  const out = {};
  for (const mode of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    if (!doc.shelves?.[mode]?.present) continue;
    out[mode] = resolveSlots(library, doc, slotsByMode?.[mode] ?? [], mode);
  }
  return out;
}

/** 將多個卡包放入設定檔欄位的方式 */
export const AssignMode = Object.freeze({
  /** 依序放入欄位 1 起，其餘欄位清空 */
  REPLACE: 'replace',
  /** 只放入空欄位，保留現有欄位；已在欄位中的卡包會略過 */
  FILL: 'fill',
});

/**
 * 將多個卡包依序放入設定檔欄位（不修改傳入的 slots）。
 * @param {{entryId: string|null, enabled: boolean}[]} slots 目前的欄位對應
 * @param {string[]} entryIds 要放入的卡包項目 ID（依此順序）
 * @param {{mode?: 'replace'|'fill', enable?: boolean}} [options] enable：是否啟用放入的欄位
 * @returns {{
 *   slots: {entryId: string|null, enabled: boolean}[],
 *   placed: {entryId: string, index: number}[],
 *   skipped: string[],
 *   overflow: string[],
 * }} skipped：FILL 模式下已在欄位中而略過的卡包；overflow：欄位不足而放不下的卡包
 */
export function assignPacksToSlots(slots, entryIds, { mode = AssignMode.REPLACE, enable = true } = {}) {
  const ids = [...new Set(entryIds)];
  const placed = [];
  const skipped = [];
  const overflow = [];
  let result;

  if (mode === AssignMode.REPLACE) {
    result = slots.map(() => ({ entryId: null, enabled: false }));
    ids.forEach((entryId, i) => {
      if (i >= result.length) {
        overflow.push(entryId);
        return;
      }
      result[i] = { entryId, enabled: enable };
      placed.push({ entryId, index: i });
    });
  } else if (mode === AssignMode.FILL) {
    result = slots.map((s) => ({ entryId: s.entryId ?? null, enabled: Boolean(s.enabled) }));
    const present = new Set(result.map((s) => s.entryId).filter(Boolean));
    let next = 0;
    for (const entryId of ids) {
      if (present.has(entryId)) {
        skipped.push(entryId);
        continue;
      }
      while (next < result.length && result[next].entryId !== null) next += 1;
      if (next >= result.length) {
        overflow.push(entryId);
        continue;
      }
      result[next] = { entryId, enabled: enable };
      placed.push({ entryId, index: next });
      next += 1;
    }
  } else {
    throw new CardPackError(`未知的放入方式：${mode}`);
  }
  return { slots: result, placed, skipped, overflow };
}
