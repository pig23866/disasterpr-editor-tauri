/**
 * 卡包編輯器介面。卡包業務邏輯在 cardpack.js，多卡包管理與儲存在 library.js，本檔只處理畫面與互動。
 */
import {
  OutputStyle,
  InputStyle,
  Severity,
  CardPackError,
  createPack,
  clonePack,
  toJSON,
  PACK_MODE,
  isImagePack,
  isGifPack,
  isMediaPack,
  normalizePackMode,
  splitHybridPack,
  createQuestion,
  createImageAnswer,
  imageAnswerKey,
  imageQuestionKey,
  validateImageAnswer,
  validateImageQuestion,
  parsePack,
  fromJSON,
  serializePack,
  validatePack,
  validateAnswer,
  validateQuestion,
  parseAnswerLines,
  parseQuestionLines,
  parseQuestionText,
  parseSmartQuestionText,
  parseColoredText,
  formatColoredText,
  questionBlankCount,
  MAX_ANSWERS_PER_PACK,
  MAX_QUESTIONS_PER_PACK,
  MAX_IMAGE_ANSWERS_PER_PACK,
  MAX_IMAGE_QUESTIONS_PER_PACK,
  importItemsWithReport,
  splitPack,
  packToHtmlPreview,
  timestampToDate,
  mergePacks,
  addItemsToPack,
  answerKey,
  questionKey,
  questionToText,
  DiffOp,
  diffPacks,
  diffHunks,
  formatDiff,
} from './cardpack.js';
import {
  DEFAULT_LIBRARY_KEY,
  createLibrary,
  addPack,
  getActiveEntry,
  getEntry,
  setActive,
  removeEntry,
  duplicateEntry,
  mergeEntries,
  touchEntry,
  loadLibrary,
  saveLibrary,
  OriginType,
  ORIGIN_LABELS,
  ORIGIN_DETAIL_MAX,
  createOrigin,
  normalizeOrigin,
  setOrigin,
  describeOrigin,
  getWorkshopRefs,
  serializeLibrary,
  parseLibrary,
} from './library.js';
import {
  createHistory,
  recordState,
  currentState,
  setCurrentActive,
  canUndo,
  canRedo,
  undo as historyUndo,
  redo as historyRedo,
  goTo as historyGoTo,
} from './history.js';
import {
  SHELF_SPECS,
  looksLikeSettings,
  parseSettings,
  buildSettings,
  linkSettingsToLibrary,
  resolveSlots,
  resolveAllSlots,
  isEmptyPage,
  assignPacksToSlots,
  AssignMode,
  MAX_COMMUNITY_PER_MODE,
  normalizeCommunityByMode,
  communityStatus,
  pageContentKey,
  packToPage,
} from './settings.js';
import { looksLikeWorkshopPack, workshopInfo, workshopToPack } from './workshop.js';
import {
  measureStorageUsage,
  getPlayModeLabel,
  createRoundState,
  createImageRoundState,
  getReverseTextAvailability,
  createReverseRoundState,
  createReverseImageRoundState,
  createPromptRoundState,
  createPromptImageRoundState,
  updatePromptRoundInput,
  createFillRoundState,
  createFillImageRoundState,
  refreshFillRoundPrompt,
  refreshReverseRoundPrompt,
  redrawReverseRoundHand,
  selectHandAnswer,
  removeSlotAnswer,
  refreshRoundQuestion,
  refreshImageRoundQuestion,
  redrawRoundHand,
  redrawImageRoundHand,
  canSubmitRound,
  buildRoundRecord,
  submitRound,
  loadPlayHistory,
  savePlayHistory,
  loadPlaySession,
  savePlaySession,
  renderRecordToDataUrl,
  renderImageRecordToDataUrl,
  combinePlayablePacks,
  gameSelectionKey,
  computeWhiteboardFontSize,
  PLAY_HISTORY_PREFIX,
  PLAY_SESSION_PREFIX,
} from './game.js';
import {
  PREFERENCE_KEYS,
  initPersistentStorage,
  createSystemBackup,
  parseSystemBackup,
} from './storage.js';

const STORAGE_LEGACY_DRAFT = 'disasterpr-editor:draft';
const STORAGE_STYLE = 'disasterpr-editor:output-style';
const STORAGE_SETTINGS = 'disasterpr-editor:settings';
const STORAGE_DESKTOP_HINT = 'disasterpr-editor:desktop-hint-dismissed';
const STORAGE_UPDATE_AUTO = 'disasterpr-editor:update-auto-check';
const STORAGE_UPDATE_SKIP = 'disasterpr-editor:update-skipped-version';
const STORAGE_Q_INPUT_MODE = 'disasterpr-editor:q-input-mode';
const STORAGE_PRIVACY_ACK = 'disasterpr-editor:privacy-ack';

const $ = (id) => document.getElementById(id);

const ALL_TABS = ['questions', 'answers', 'image-questions', 'image-answers'];
const TAB_TO_PROP = {
  questions: 'questions',
  answers: 'answers',
  'image-questions': 'imageQuestions',
  'image-answers': 'imageAnswers',
};

const state = {
  library: createLibrary(),
  tab: 'questions',
  view: 'editor',
  questionInputMode: 'seg',
  pages: { questions: 1, answers: 1, 'image-questions': 1, 'image-answers': 1 },
  pageSizes: { questions: 50, answers: 50, 'image-questions': 50, 'image-answers': 50 },
  selectionMode: { questions: false, answers: false, 'image-questions': false, 'image-answers': false },
  selectedIndices: {
    questions: new Set(),
    answers: new Set(),
    'image-questions': new Set(),
    'image-answers': new Set(),
  },
  packListFilter: 'all',
  workshopFilter: 'all',
  settingsMode: 'general',
  imageUrlEditUnlocked: false,
  gameMode: 'text',
  gameVariant: 'normal',
  gameReverseCount: 1,
  gameHoverHandIndex: null,
  gameSelectedPackIds: [],
  gamePopoverDraftIds: [],
  gameRound: null,
  gameHandDealSeq: 0,
  gameLastRenderedDealSeq: -1,
  gameJustPlacedSlot: -1,
  gameFillRenderKey: '',
  gamePromptError: null,
  /**
   * 開啟中的遊戲設定檔：{ doc, fileName, filePath, mtimeMs, slots: [{ entryId, enabled }] }
   * （filePath、mtimeMs 只有桌面版從電腦讀取或儲存時才有；mtimeMs 用來偵測檔案是否在讀取後被遊戲改過）
   */
  settings: null,
  /** 目前編輯中的卡包 */
  get entry() {
    return ensureActiveEntry();
  },
  get pack() {
    return this.entry.pack;
  },
  /** 此卡包匯入時偵測到的格式 */
  get importedStyle() {
    return this.entry.importedStyle;
  },
};

/** 確保卡包庫至少有一個卡包並已選取 */
function ensureActiveEntry() {
  const lib = state.library;
  let entry = getActiveEntry(lib);
  if (!entry) entry = addPack(lib, createPack(), { origin: createOrigin(OriginType.NEW) });
  lib.activeId = entry.id;
  return entry;
}

/* ------------------------------------------------------------------ */
/* 儲存（Tauri 本機檔案 / 網頁版 IndexedDB，自動退回 Local Storage）    */
/* ------------------------------------------------------------------ */

/** 啟動時由 initPersistentStorage() 替換為無限容量 Adapter */
let storage = {
  available: (() => {
    try {
      const k = '__disasterpr-editor-test__';
      localStorage.setItem(k, k);
      localStorage.removeItem(k);
      return true;
    } catch {
      return false;
    }
  })(),
  backend: 'localstorage',
  getItem(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setItem(key, value) {
    localStorage.setItem(key, value);
  },
  removeItem(key) {
    try { localStorage.removeItem(key); } catch { /* 忽略 */ }
  },
  trySet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* 忽略 */ }
  },
  keys() {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) out.push(k);
      }
    } catch { /* 忽略 */ }
    return out;
  },
  flush() { return Promise.resolve(); },
  async getUsageInfo() {
    const { usage, limit } = measureStorageUsage(localStorage);
    return { backend: 'localstorage', usage, limit, unlimited: false, dir: null };
  },
};

let saveTimer = 0;
let saveError = null;
let lastSavedAt = null;

function scheduleSave() {
  clearTimeout(saveTimer);
  setSaveStatus('pending');
  saveTimer = setTimeout(saveNow, 400);
}

function saveNow() {
  clearTimeout(saveTimer);
  commitHistory();
  if (!storage.available) {
    setSaveStatus('unavailable');
    return false;
  }
  try {
    saveLibrary(storage, state.library);
    saveError = null;
    lastSavedAt = new Date();
    setSaveStatus('saved');
    updateStorageMeter();
    return true;
  } catch (err) {
    saveError = err.message;
    setSaveStatus('error');
    updateStorageMeter();
    return false;
  }
}

function formatBytesMB(bytes) {
  return `${((Number(bytes) || 0) / 1024 / 1024).toFixed(2)} MB`;
}

function storageBackendLabel(backend) {
  if (backend === 'tauri') return '本機檔案';
  if (backend === 'indexeddb') return 'IndexedDB';
  return 'Local Storage';
}

async function updateStorageMeter() {
  const meter = $('storage-meter');
  if (!meter) return;
  if (!storage.available) {
    meter.hidden = true;
    return;
  }
  meter.hidden = false;
  const info = await storage.getUsageInfo();
  const fill = $('storage-fill');
  const bar = $('storage-progressbar');
  if (info.backend === 'tauri') {
    $('storage-text').textContent = formatBytesMB(info.usage);
    meter.title = info.dir
      ? `本機檔案儲存（無上限）：${info.dir}`
      : '本機檔案儲存（無 5 MB 上限）';
    bar.hidden = true;
    return;
  }
  if (info.backend === 'indexeddb') {
    const usedText = formatBytesMB(info.usage);
    if (info.limit && info.limit > 0) {
      const limitText = info.limit >= 1024 * 1024 * 1024
        ? `${(info.limit / 1024 / 1024 / 1024).toFixed(1)} GB`
        : `${Math.round(info.limit / 1024 / 1024)} MB`;
      const ratio = info.usage / info.limit;
      const pct = Math.min(100, Math.round(ratio * 100));
      $('storage-text').textContent = `${usedText} / ${limitText}`;
      bar.hidden = false;
      fill.style.width = `${Math.max(info.usage > 0 ? 2 : 0, Math.min(100, ratio * 100))}%`;
      fill.classList.toggle('danger', ratio > 0.9);
      fill.classList.toggle('warn', ratio > 0.7 && ratio <= 0.9);
      bar.setAttribute('aria-valuenow', String(pct));
    } else {
      $('storage-text').textContent = usedText;
      bar.hidden = true;
    }
    meter.title = '資料儲存於瀏覽器 IndexedDB（無 5 MB 上限）';
    return;
  }
  const limit = info.limit || 5 * 1024 * 1024;
  const ratio = info.usage / limit;
  const pct = Math.min(100, Math.round(ratio * 100));
  $('storage-text').textContent = `${formatBytesMB(info.usage)} / ${(limit / 1024 / 1024).toFixed(0)} MB`;
  meter.title = '瀏覽器 Local Storage 儲存空間使用量（上限約 5 MB）';
  bar.hidden = false;
  fill.style.width = `${Math.min(100, ratio * 100)}%`;
  fill.classList.toggle('danger', ratio > 0.9);
  fill.classList.toggle('warn', ratio > 0.7 && ratio <= 0.9);
  bar.setAttribute('aria-valuenow', String(pct));
}

function setSaveStatus(status) {
  const node = $('save-status');
  node.dataset.status = status;
  const timeStr = lastSavedAt?.toLocaleTimeString('zh-TW', { timeStyle: 'short' }) ?? '';
  const where = storage.backend === 'tauri'
    ? '本機檔案'
    : (storage.backend === 'indexeddb' ? '瀏覽器資料庫' : '此瀏覽器');
  node.textContent = {
    pending: '儲存中…',
    saved: `已儲存於${where}（${timeStr}）`,
    error: `⚠ ${saveError}。請先匯出備份！`,
    unavailable: '⚠ 此環境無法使用持久儲存（可能是隱私模式），關閉頁面後內容會遺失。',
  }[status];
}

/** 讀取卡包庫；若只有舊版單一草稿，會轉移到卡包庫 */
function loadFromStorage() {
  const messages = [];
  let result = null;
  try {
    result = loadLibrary(storage);
  } catch (err) {
    messages.push(`無法讀取已儲存的卡包：${err.message}`);
    // 保留損毀資料，避免被覆蓋後無法救回
    storage.trySet(`${DEFAULT_LIBRARY_KEY}:corrupt-${Date.now()}`, storage.getItem(DEFAULT_LIBRARY_KEY) ?? '');
  }
  if (result) {
    state.library = result.library;
    if (result.skipped) messages.push(`有 ${result.skipped} 個已儲存的卡包資料損毀，已略過`);
  }

  const legacy = storage.getItem(STORAGE_LEGACY_DRAFT);
  if (legacy) {
    try {
      const { pack } = fromJSON(JSON.parse(legacy));
      if (packHasContent(pack)) {
        addPack(state.library, pack, { origin: createOrigin(OriginType.OTHER, '舊版編輯器暫存的卡包') });
        messages.push('已將舊版編輯器暫存的卡包移到卡包列表');
      }
    } catch { /* 舊草稿損毀，略過 */ }
  }
  ensureActiveEntry();
  if (legacy !== null && saveNow()) storage.removeItem(STORAGE_LEGACY_DRAFT);
  return messages;
}

/* ------------------------------------------------------------------ */
/* 變更歷史（復原／重做）                                              */
/* ------------------------------------------------------------------ */

/** 變更歷史；init() 讀取卡包庫後才建立 */
let history = null;
/** 已修改但還沒記錄到歷史的變更說明 { label, key } */
let pendingChange = null;

/** 卡包庫快照（不含目前選取的卡包，切換卡包不算變更） */
function librarySnapshot() {
  return serializeLibrary({ ...state.library, activeId: null });
}

function resetHistory() {
  pendingChange = null;
  history = createHistory(librarySnapshot(), { activeId: state.entry.id });
  updateHistoryUI();
}

/**
 * 在修改卡包庫「之前」呼叫：先記錄之前尚未記錄的變更，再登記這次變更的說明。
 * key 相同的連續變更（例如在同一個欄位打字）會合併為一筆。
 */
function change(label, key = null) {
  if (!history) return;
  if (!(key && pendingChange?.key === key)) commitHistory();
  pendingChange = { label, key };
}

/** 將目前的卡包庫記錄到變更歷史（內容沒有改變時不會新增） */
function commitHistory() {
  if (!history) return null;
  const pending = pendingChange;
  pendingChange = null;
  const activeId = state.entry.id;
  const record = recordState(history, librarySnapshot(), {
    label: pending?.label ?? '編輯',
    key: pending?.key ?? null,
    afterId: activeId,
  });
  setCurrentActive(history, activeId);
  updateHistoryUI();
  return record;
}

/** 目前記錄的 ID，用於提示中的「復原」按鈕 */
function currentHistoryId() {
  commitHistory();
  return history ? currentState(history).id : null;
}

/** 提示中的「復原」按鈕：只有在之後沒有其他變更時才能直接復原 */
function undoAction(historyId) {
  return {
    label: '復原',
    run() {
      commitHistory();
      if (currentState(history).id === historyId) undoChange();
      else toast('之後已有其他變更，請從「變更歷史」選擇要回到的步驟');
    },
  };
}

/** 記住目前焦點所在的編輯欄位，重新繪製後放回 */
function captureFocus() {
  const node = document.activeElement;
  if (!node || node === document.body) return null;
  if (node.id === 'pack-label') return () => $('pack-label').focus();
  const item = node.closest?.('#question-list .item, #answer-list .item');
  if (!item) return null;
  const listId = item.parentElement.id;
  const { index } = item.dataset;
  const field = node.dataset.field;
  return () => {
    const row = $(listId).querySelector(`.item[data-index="${index}"]`);
    const target = row && (field ? row.querySelector(`input[data-field="${field}"]`) : row.querySelector('input[type="text"]'));
    target?.focus();
  };
}

/** 還原到歷史中的某一筆 */
function applyHistory(result) {
  if (!result) return false;
  const { library } = parseLibrary(result.state.snapshot);
  const previousId = state.entry.id;
  library.activeId = result.activeIds.find((id) => id && getEntry(library, id)) ??
    (getEntry(library, previousId) ? previousId : library.entries[0]?.id ?? null);
  const restoreFocus = library.activeId === previousId ? captureFocus() : null;
  state.library = library;
  ensureActiveEntry();
  setCurrentActive(history, state.entry.id);
  if (state.entry.id !== previousId) resetFilters();
  renderAll();
  scheduleSave();
  if ($('dlg-settings').open) renderSettings();
  restoreFocus?.();
  updateHistoryUI();
  return true;
}

function undoChange() {
  commitHistory();
  const undone = currentState(history);
  if (applyHistory(historyUndo(history))) toast(`已復原：${undone.label}`);
}

function redoChange() {
  commitHistory();
  const result = historyRedo(history);
  if (applyHistory(result)) toast(`已重做：${result.state.label}`);
}

function updateHistoryUI() {
  if (!history) return;
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
  const undoBtn = $('btn-undo');
  const redoBtn = $('btn-redo');
  undoBtn.disabled = !canUndo(history);
  redoBtn.disabled = !canRedo(history);
  undoBtn.title = canUndo(history) ? `復原：${currentState(history).label}（${mod}Z）` : '沒有可以復原的變更';
  redoBtn.title = canRedo(history)
    ? `重做：${history.states[history.index + 1].label}（${mod === '⌘' ? '⌘⇧Z' : 'Ctrl+Y'}）`
    : '沒有可以重做的變更';
  if ($('dlg-history').open) renderHistoryList();
}

function formatClock(ms) {
  return new Date(ms).toLocaleTimeString('zh-TW', { timeStyle: 'medium' });
}

function renderHistoryList() {
  const items = history.states.map((s, i) => {
    const status = i === history.index ? 'current' : i > history.index ? 'future' : 'past';
    const btn = el('button', { type: 'button', class: 'history-item', dataset: { index: i } },
      el('span', { class: 'history-label', textContent: s.label }),
      el('span', { class: 'history-time', textContent: formatClock(s.time) }),
    );
    btn.dataset.status = status;
    if (status === 'current') btn.setAttribute('aria-current', 'step');
    return el('li', {}, btn);
  }).reverse();
  $('history-list').replaceChildren(...items);
}

function openHistory() {
  commitHistory();
  renderHistoryList();
  $('dlg-history').showModal();
  $('history-list').querySelector('[aria-current]')?.focus();
}

function jumpToHistory(index) {
  commitHistory();
  const result = historyGoTo(history, index);
  if (applyHistory(result)) toast(`已回到：${result.state.label}`);
}

/** 文字欄位是否直接對應卡包內容（這些欄位的 Ctrl+Z 交給變更歷史處理） */
function isPackField(node) {
  return node.id === 'pack-label' || !!node.closest?.('#question-list, #answer-list, #image-question-list, #image-answer-list');
}

function bindHistoryShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing) return;
    const key = e.key.toLowerCase();
    const isUndo = key === 'z' && !e.shiftKey;
    const isRedo = (key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey);
    if (!isUndo && !isRedo) return;
    // 對話框中或尚未加入卡包的輸入框（新增欄、搜尋等）使用瀏覽器原本的復原
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t.matches?.('input, textarea, select, [contenteditable]') && !isPackField(t)) return;
    e.preventDefault();
    if (isUndo) undoChange(); else redoChange();
  });
}

function getPreferredStyle() {
  const s = storage.getItem(STORAGE_STYLE);
  return s === OutputStyle.RAW ? OutputStyle.RAW : OutputStyle.ESCAPED;
}

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

function showError(node, message) {
  node.textContent = message ?? '';
  node.hidden = !message;
}

let toastTimer = 0;
function toast(message, action) {
  const box = $('toast');
  const btn = $('toast-action');
  $('toast-text').textContent = message;
  if (action) {
    btn.textContent = action.label;
    btn.onclick = () => { box.hidden = true; action.run(); };
    btn.hidden = false;
  } else {
    btn.hidden = true;
    btn.onclick = null;
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  // 較長的訊息顯示久一點，讓使用者讀得完
  const duration = Math.max(action ? 6000 : 2500, message.length * 120);
  toastTimer = setTimeout(() => { box.hidden = true; }, duration);
}

function notice(lines) {
  const wrap = $('notices');
  wrap.replaceChildren();
  if (!lines?.length) return;
  const body = lines.length === 1 ? el('span', {}, lines[0]) : el('ul', {}, ...lines.map((l) => el('li', {}, l)));
  const close = el('button', { type: 'button', textContent: '知道了' });
  close.addEventListener('click', () => wrap.replaceChildren());
  wrap.append(el('div', { class: 'notice' }, body, close));
}

function packHasContent(pack = state.pack) {
  return (pack.answers?.length ?? 0) > 0 ||
    (pack.questions?.length ?? 0) > 0 ||
    (pack.imageAnswers?.length ?? 0) > 0 ||
    (pack.imageQuestions?.length ?? 0) > 0 ||
    pack.label.trim() !== '';
}

function formatDate(ts) {
  const d = timestampToDate(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' });
}

function safeFilename(name) {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
  return cleaned || '卡包';
}

/* ------------------------------------------------------------------ */
/* 繪製                                                                */
/* ------------------------------------------------------------------ */

function deleteButton(label) {
  return el('button', { type: 'button', class: 'delete', title: label, 'aria-label': label, textContent: '✕' });
}

/** 第三段文字留空時，遊戲只顯示 1 個填答處：淡化第二個填答處標記 */
function syncSecondBlank(container) {
  const c = container.querySelector('input[data-field="segmentC"], input[name="segmentC"]');
  const blank = container.querySelector('.blank-second');
  if (!c || !blank) return;
  const off = c.value === '';
  blank.classList.toggle('off', off);
  blank.title = off ? '第三段文字留空時，遊戲只會顯示 1 個填答處' : '';
}

function questionRow(q, i) {
  const selecting = state.selectionMode.questions;
  const selected = state.selectedIndices.questions.has(i);
  const inputs = el('div', { class: 'q-inputs' });
  const labels = ['第一段文字', '第二段文字', '第三段文字（可留空）'];
  ['segmentA', 'segmentB', 'segmentC'].forEach((field, n) => {
    if (n > 0) inputs.append(el('span', { class: n === 2 ? 'blank blank-second' : 'blank', 'aria-hidden': 'true' }));
    inputs.append(el('input', {
      type: 'text',
      value: q[field] ?? '',
      readOnly: selecting,
      'aria-label': `第 ${i + 1} 題${labels[n]}`,
      dataset: { field },
    }));
  });
  syncSecondBlank(inputs);
  const actionControl = selecting
    ? el('input', {
        type: 'checkbox',
        class: 'batch-check',
        checked: selected,
        'aria-label': `選取第 ${i + 1} 題`,
      })
    : deleteButton(`刪除第 ${i + 1} 題`);
  return el('li', {
    class: `item${selecting ? ' selectable' : ''}${selecting && selected ? ' is-selected' : ''}`,
    dataset: { index: i },
  },
    el('span', { class: 'idx', textContent: i + 1 }),
    inputs,
    actionControl,
    el('p', { class: 'msg', hidden: true }),
  );
}

function applyAnswerColorSwatch(textInput, parsed) {
  if (!textInput) return;
  if (!parsed?.colors?.length) {
    textInput.style.borderLeft = '';
    textInput.style.backgroundImage = '';
    textInput.style.backgroundSize = '';
    textInput.style.backgroundRepeat = '';
    textInput.style.paddingLeft = '';
    return;
  }
  if (parsed.colors.length === 1) {
    textInput.style.backgroundImage = '';
    textInput.style.backgroundSize = '';
    textInput.style.backgroundRepeat = '';
    textInput.style.paddingLeft = '';
    textInput.style.borderLeft = `6px solid ${parsed.colors[0]}`;
    return;
  }
  textInput.style.borderLeft = '';
  textInput.style.backgroundImage = `linear-gradient(to bottom, ${parsed.colors.join(', ')})`;
  textInput.style.backgroundSize = '6px 100%';
  textInput.style.backgroundRepeat = 'no-repeat';
  textInput.style.paddingLeft = '14px';
}

function answerColorTitle(parsed) {
  if (!parsed?.hasColor) return '設定答案文字顏色（<color=#RRGGBB>）';
  if (parsed.colors.length > 1) return `目前為多色文字：${parsed.colors.join('、')}（按一下改為單色）`;
  return `目前文字顏色 ${parsed.color}（按一下修改）`;
}

function answerRow(a, i) {
  const selecting = state.selectionMode.answers;
  const selected = state.selectedIndices.answers.has(i);
  const parsed = parseColoredText(a);
  const colorInput = el('input', {
    type: 'color',
    class: 'ans-color',
    value: (parsed.color && parsed.color.length === 7) ? parsed.color : '#ffffff',
    disabled: selecting,
    title: answerColorTitle(parsed),
    'aria-label': `第 ${i + 1} 個答案文字顏色`,
    dataset: { role: 'answer-color' },
  });
  const clearColorBtn = el('button', {
    type: 'button',
    class: 'color-clear ans-color-clear',
    title: '移除所有顏色標籤',
    'aria-label': `移除第 ${i + 1} 個答案顏色`,
    textContent: '✕',
    hidden: selecting || !parsed.hasColor,
  });
  const textInput = el('input', {
    type: 'text',
    value: a,
    readOnly: selecting,
    'aria-label': `第 ${i + 1} 個答案`,
    dataset: { role: 'answer-text' },
  });
  applyAnswerColorSwatch(textInput, parsed);

  const controls = el('div', { class: 'answer-item-controls' }, colorInput, clearColorBtn, textInput);
  const actionControl = selecting
    ? el('input', {
        type: 'checkbox',
        class: 'batch-check',
        checked: selected,
        'aria-label': `選取第 ${i + 1} 個答案`,
      })
    : deleteButton(`刪除第 ${i + 1} 個答案`);

  return el('li', {
    class: `item${selecting ? ' selectable' : ''}${selecting && selected ? ' is-selected' : ''}`,
    dataset: { index: i },
  },
    el('span', { class: 'idx', textContent: i + 1 }),
    controls,
    actionControl,
    el('p', { class: 'msg', hidden: true }),
  );
}

function getFilteredIndices(kind) {
  const prop = TAB_TO_PROP[kind];
  const term = $(`filter-${kind}`).value.trim().toLowerCase();
  const items = state.pack[prop] ?? [];
  const indices = [];
  for (let i = 0; i < items.length; i++) {
    if (!term) {
      indices.push(i);
      continue;
    }
    let text = '';
    if (kind === 'questions') {
      text = `${items[i].segmentA ?? ''}\n${items[i].segmentB ?? ''}\n${items[i].segmentC ?? ''}`.toLowerCase();
    } else if (kind === 'image-answers') {
      text = String(items[i]?.url ?? '').toLowerCase();
    } else {
      text = String(items[i]).toLowerCase();
    }
    if (text.includes(term)) indices.push(i);
  }
  return indices;
}

function updatePaginationAndBatchUI(kind, matchedIndices) {
  const prop = TAB_TO_PROP[kind];
  const items = state.pack[prop] ?? [];
  const total = items.length;
  const term = $(`filter-${kind}`).value.trim();
  const unit = kind === 'questions' ? '題' : kind === 'answers' ? '個' : '張';
  $(`filter-${kind}-count`).textContent = term
    ? `符合 ${matchedIndices.length} / ${total} ${unit}`
    : (total ? `共 ${total} ${unit}` : '');

  const size = state.pageSizes[kind];
  const totalPages = size > 0 ? Math.max(1, Math.ceil(matchedIndices.length / size)) : 1;
  state.pages[kind] = Math.min(Math.max(1, state.pages[kind]), totalPages);
  const page = state.pages[kind];

  const pageBar = $(`page-bar-${kind}`);
  pageBar.hidden = totalPages <= 1 && size === 50;
  $(`page-info-${kind}`).textContent = `${page} / ${totalPages}`;
  $(`page-prev-${kind}`).disabled = page <= 1;
  $(`page-next-${kind}`).disabled = page >= totalPages;
  $(`page-size-${kind}`).value = String(size);

  const selecting = state.selectionMode[kind];
  const toggleBtn = $(`select-mode-${kind}`);
  toggleBtn.textContent = selecting ? '退出批量管理' : '批量管理';
  toggleBtn.classList.toggle('select-active', selecting);
  toggleBtn.disabled = total === 0 && !selecting;

  const batchBar = $(`batch-bar-${kind}`);
  batchBar.hidden = !selecting;
  if (selecting) {
    const sel = state.selectedIndices[kind];
    // 清理越界的索引
    for (const idx of [...sel]) {
      if (idx < 0 || idx >= total) sel.delete(idx);
    }
    const allFilteredSelected = matchedIndices.length > 0 && matchedIndices.every((idx) => sel.has(idx));
    $(`batch-all-${kind}`).textContent = allFilteredSelected ? '取消全選' : '全選';
    $(`batch-all-${kind}`).disabled = matchedIndices.length === 0;
    $(`batch-count-${kind}`).textContent = `已選取 ${sel.size} ${unit}`;
    $(`batch-delete-${kind}`).disabled = sel.size === 0;
  }

  return size > 0
    ? matchedIndices.slice((page - 1) * size, page * size)
    : matchedIndices;
}

function renderQuestions() {
  const matched = getFilteredIndices('questions');
  const visible = updatePaginationAndBatchUI('questions', matched);
  $('question-list').replaceChildren(...visible.map((i) => questionRow(state.pack.questions[i], i)));
  const emptyNode = $('questions-empty');
  if (state.pack.questions.length === 0) {
    emptyNode.textContent = '還沒有題目。在上方輸入文字新增，或使用「批次新增」。';
    emptyNode.hidden = false;
  } else if (matched.length === 0) {
    emptyNode.textContent = '找不到符合搜尋條件的題目。';
    emptyNode.hidden = false;
  } else {
    emptyNode.hidden = true;
  }
}

function renderAnswers() {
  const matched = getFilteredIndices('answers');
  const visible = updatePaginationAndBatchUI('answers', matched);
  $('answer-list').replaceChildren(...visible.map((i) => answerRow(state.pack.answers[i], i)));
  const emptyNode = $('answers-empty');
  if (state.pack.answers.length === 0) {
    emptyNode.textContent = '還沒有答案。在上方輸入文字新增，或使用「批次新增」。';
    emptyNode.hidden = false;
  } else if (matched.length === 0) {
    emptyNode.textContent = '找不到符合搜尋條件的答案。';
    emptyNode.hidden = false;
  } else {
    emptyNode.hidden = true;
  }
}

function imageQuestionRow(q, i) {
  const selecting = state.selectionMode['image-questions'];
  const selected = state.selectedIndices['image-questions'].has(i);
  const input = el('input', {
    type: 'text',
    value: q ?? '',
    readOnly: selecting,
    'aria-label': `第 ${i + 1} 張情境卡`,
    dataset: { role: 'image-question-text' },
  });
  const actionControl = selecting
    ? el('input', {
        type: 'checkbox',
        class: 'batch-check',
        checked: selected,
        'aria-label': `選取第 ${i + 1} 張情境卡`,
      })
    : deleteButton(`刪除第 ${i + 1} 張情境卡`);
  return el('li', {
    class: `item${selecting ? ' selectable' : ''}${selecting && selected ? ' is-selected' : ''}`,
    dataset: { index: i },
  },
    el('span', { class: 'idx', textContent: i + 1 }),
    input,
    actionControl,
    el('p', { class: 'msg', hidden: true }),
  );
}

function renderImageQuestions() {
  if (!Array.isArray(state.pack.imageQuestions)) state.pack.imageQuestions = [];
  const matched = getFilteredIndices('image-questions');
  const visible = updatePaginationAndBatchUI('image-questions', matched);
  $('image-question-list').replaceChildren(...visible.map((i) => imageQuestionRow(state.pack.imageQuestions[i], i)));
  const emptyNode = $('image-questions-empty');
  if (state.pack.imageQuestions.length === 0) {
    emptyNode.textContent = '還沒有情境卡。在上方輸入文字新增，或使用「批次新增」。';
    emptyNode.hidden = false;
  } else if (matched.length === 0) {
    emptyNode.textContent = '找不到符合搜尋條件的情境卡。';
    emptyNode.hidden = false;
  } else {
    emptyNode.hidden = true;
  }
}

function imageAnswerRow(card, i) {
  const selecting = state.selectionMode['image-answers'];
  const selected = state.selectedIndices['image-answers'].has(i);
  const url = String(card?.url ?? '');
  const width = card?.width ?? 500;
  const height = card?.height ?? 500;

  const loadingHint = el('div', { class: 'img-loading', textContent: url ? '載入中…' : '尚無網址' });
  const img = el('img', {
    src: url,
    alt: `圖片卡 #${i + 1}`,
    loading: 'lazy',
  });
  img.addEventListener('load', () => {
    img.classList.add('loaded');
    loadingHint.hidden = true;
  });
  img.addEventListener('error', () => {
    img.classList.remove('loaded');
    loadingHint.hidden = false;
    loadingHint.textContent = '圖片無法載入';
  });

  const urlEditUnlocked = Boolean(state.imageUrlEditUnlocked);
  const actionControl = !urlEditUnlocked
    ? null
    : (selecting
      ? el('input', {
          type: 'checkbox',
          class: 'batch-check',
          checked: selected,
          'aria-label': `選取第 ${i + 1} 張圖片卡`,
        })
      : deleteButton(`刪除第 ${i + 1} 張圖片卡`));

  const urlInput = el('input', {
    type: 'text',
    value: url,
    readOnly: selecting,
    placeholder: '圖片網址',
    'aria-label': `第 ${i + 1} 張圖片網址`,
    dataset: { role: 'image-answer-url' },
  });
  const wInput = el('input', {
    type: 'number',
    min: '1',
    value: width,
    readOnly: selecting,
    title: '寬度',
    'aria-label': `第 ${i + 1} 張圖片寬度`,
    dataset: { role: 'image-answer-width' },
  });
  const hInput = el('input', {
    type: 'number',
    min: '1',
    value: height,
    readOnly: selecting,
    title: '高度',
    'aria-label': `第 ${i + 1} 張圖片高度`,
    dataset: { role: 'image-answer-height' },
  });

  const headChildren = [el('span', { class: 'idx', textContent: `#${i + 1}` })];
  if (actionControl) headChildren.push(actionControl);
  return el('li', {
    class: `image-card-item${selecting && urlEditUnlocked ? ' selectable' : ''}${selecting && urlEditUnlocked && selected ? ' is-selected' : ''}${urlEditUnlocked ? '' : ' is-url-locked'}`,
    dataset: { index: i },
  },
    el('div', { class: 'image-card-head' }, ...headChildren),
    el('div', { class: 'image-thumb-wrap' }, loadingHint, img),
    el('div', { class: 'image-card-fields', hidden: !urlEditUnlocked },
      urlInput,
      el('div', { class: 'image-card-dims' }, wInput, hInput),
    ),
    el('p', { class: 'msg', hidden: true }),
  );
}

function syncImageUrlEditUI() {
  const unlocked = Boolean(state.imageUrlEditUnlocked);
  if (!unlocked && state.selectionMode['image-answers']) {
    state.selectionMode['image-answers'] = false;
    state.selectedIndices['image-answers'].clear();
  }
  const btn = $('toggle-edit-image-urls');
  if (btn) {
    btn.textContent = unlocked ? '隱藏圖片編輯' : '啟用圖片編輯';
    btn.classList.toggle('active', unlocked);
    btn.setAttribute('aria-pressed', String(unlocked));
  }
  const addForm = $('add-image-answer-form');
  if (addForm) addForm.hidden = !unlocked;
  const addErr = $('add-image-answer-error');
  if (addErr && !unlocked) addErr.hidden = true;
  const selBtn = $('select-mode-image-answers');
  if (selBtn) selBtn.hidden = !unlocked;
  const bulkBtn = $('bulk-image-answers');
  if (bulkBtn) bulkBtn.hidden = !unlocked;
  const batchBar = $('batch-bar-image-answers');
  if (batchBar && !unlocked) batchBar.hidden = true;
  const warn = $('image-url-edit-warning');
  if (warn) warn.hidden = !unlocked;
}

function renderImageAnswers() {
  if (!Array.isArray(state.pack.imageAnswers)) state.pack.imageAnswers = [];
  syncImageUrlEditUI();
  const matched = getFilteredIndices('image-answers');
  const visible = updatePaginationAndBatchUI('image-answers', matched);
  $('image-answer-list').replaceChildren(...visible.map((i) => imageAnswerRow(state.pack.imageAnswers[i], i)));
  const emptyNode = $('image-answers-empty');
  if (state.pack.imageAnswers.length === 0) {
    emptyNode.textContent = state.imageUrlEditUnlocked
      ? '還沒有圖片卡。在上方貼上圖片網址新增，或使用「批次新增」。'
      : '還沒有圖片卡。請點擊「啟用圖片編輯」以新增或編輯圖片卡。';
    emptyNode.hidden = false;
  } else if (matched.length === 0) {
    emptyNode.textContent = '找不到符合搜尋條件的圖片卡。';
    emptyNode.hidden = false;
  } else {
    emptyNode.hidden = true;
  }
}

function renderKind(kind) {
  if (kind === 'questions') renderQuestions();
  else if (kind === 'answers') renderAnswers();
  else if (kind === 'image-questions') renderImageQuestions();
  else if (kind === 'image-answers') renderImageAnswers();
}

function packModeShortLabel(mode) {
  const m = normalizePackMode(mode);
  return m === PACK_MODE.GIF ? '動圖' : (m === PACK_MODE.IMAGE ? '簡報' : '經典');
}

function packModeFullLabel(mode) {
  const m = normalizePackMode(mode);
  return m === PACK_MODE.GIF ? '動圖模式 (gif)' : (m === PACK_MODE.IMAGE ? '簡報模式 (image)' : '經典模式 (general)');
}

function packModeTagClass(mode) {
  const m = normalizePackMode(mode);
  return m === PACK_MODE.GIF ? ' gif' : (m === PACK_MODE.IMAGE ? ' image' : '');
}

function isMediaGameMode(mode) {
  return mode === 'image' || mode === 'gif';
}

function packCountsText(pack) {
  if (isMediaPack(pack)) {
    return `${pack.imageQuestions?.length ?? 0} 情・${pack.imageAnswers?.length ?? 0} 圖`;
  }
  return `${pack.questions?.length ?? 0} 題・${pack.answers?.length ?? 0} 答`;
}

function visibleTabsForPack(pack = state.pack) {
  return isMediaPack(pack) ? ['image-questions', 'image-answers'] : ['questions', 'answers'];
}

function applyPackModeUI() {
  const imageMode = isMediaPack(state.pack);
  $('stat-wrap-questions').hidden = imageMode;
  $('stat-wrap-answers').hidden = imageMode;
  $('stat-wrap-image-questions').hidden = !imageMode;
  $('stat-wrap-image-answers').hidden = !imageMode;

  $('tab-questions').hidden = imageMode;
  $('tab-answers').hidden = imageMode;
  $('tab-image-questions').hidden = !imageMode;
  $('tab-image-answers').hidden = !imageMode;

  const validTabs = visibleTabsForPack(state.pack);
  if (!validTabs.includes(state.tab)) {
    selectTab(validTabs[0]);
  } else {
    selectTab(state.tab);
  }
}

function renderMeta() {
  const { pack } = state;
  const mode = normalizePackMode(pack.mode);
  const imageMode = mode === PACK_MODE.IMAGE;
  const gifMode = mode === PACK_MODE.GIF;
  $('pack-label').value = pack.label;
  const modeBadge = $('pack-mode');
  modeBadge.textContent = gifMode ? '動圖 (gif)' : (imageMode ? '簡報 (image)' : '經典 (general)');
  modeBadge.classList.toggle('image', imageMode);
  modeBadge.classList.toggle('gif', gifMode);
  $('pack-created').textContent = formatDate(pack.createdAt);
  const origin = describeOrigin(state.entry.origin);
  $('pack-origin').textContent = origin;
  $('pack-origin').title = `${origin}\n按一下修改來源`;
  const wsRefs = getWorkshopRefs(state.entry.origin);
  const isWorkshop = state.entry.origin?.type === OriginType.WORKSHOP;
  const directWsUrl = isWorkshop ? workshopPageUrl(state.entry.origin.ref) : null;
  const wsPageBtn = $('btn-workshop-page');
  const wsSourcesEl = $('pack-workshop-sources');
  if (wsRefs.length === 1) {
    wsPageBtn.hidden = false;
    wsPageBtn.href = workshopPageUrl(wsRefs[0].id) ?? '#';
    wsPageBtn.title = wsRefs[0].label
      ? `開啟 Steam 工作坊「${wsRefs[0].label}」頁面`
      : '開啟 Steam 工作坊卡包頁面';
    if (wsSourcesEl) {
      wsSourcesEl.hidden = true;
      wsSourcesEl.replaceChildren();
    }
  } else if (wsRefs.length > 1) {
    wsPageBtn.hidden = true;
    wsPageBtn.href = '#';
    if (wsSourcesEl) {
      wsSourcesEl.replaceChildren(
        ...wsRefs.map((ref) => el('a', {
          class: 'button workshop-source-chip',
          href: workshopPageUrl(ref.id) ?? '#',
          target: '_blank',
          rel: 'noopener',
          title: `開啟 Steam 工作坊「${ref.label || 'Steam 工作坊'}」頁面`,
          textContent: `🌐 ${ref.label || 'Steam 工作坊'}`,
        })),
      );
      wsSourcesEl.hidden = false;
    }
  } else {
    wsPageBtn.hidden = true;
    wsPageBtn.href = '#';
    if (wsSourcesEl) {
      wsSourcesEl.hidden = true;
      wsSourcesEl.replaceChildren();
    }
  }
  $('btn-workshop-update').hidden = !(desktop && directWsUrl);
  $('btn-workshop-restore').hidden = !(isWorkshop && (state.entry.workshopSnapshot?.pack || (desktop && directWsUrl)));
  applyPackModeUI();
}

/* ------------------------------------------------------------------ */
/* 卡包來源                                                            */
/* ------------------------------------------------------------------ */

function openOrigin() {
  const origin = normalizeOrigin(state.entry.origin);
  const select = $('origin-type');
  select.replaceChildren(...Object.entries(ORIGIN_LABELS).map(([value, label]) => el('option', { value, textContent: label })));
  select.value = origin.type;
  $('origin-detail').value = origin.detail;
  $('origin-detail').maxLength = ORIGIN_DETAIL_MAX;
  const info = [];
  if (origin.at) info.push(`記錄於 ${formatTime(origin.at)}`);
  if (origin.edited) info.push('曾手動修改');
  if (origin.ref && origin.type === OriginType.WORKSHOP) info.push(`連結到工作坊物品 ${origin.ref}（改變類型後會解除直接連結，但仍保留原始來源網址）`);
  $('origin-info').textContent = info.join('・');
  $('origin-info').hidden = !info.length;
  const wsLinksWrap = $('origin-workshop-links');
  const wsRefs = getWorkshopRefs(origin);
  if (wsLinksWrap) {
    if (wsRefs.length) {
      wsLinksWrap.replaceChildren(
        el('strong', { textContent: '原始 Steam 工作坊來源' }),
        el('div', { class: 'origin-workshop-links-list' },
          ...wsRefs.map((ref) => el('a', {
            class: 'button workshop-source-chip',
            href: workshopPageUrl(ref.id) ?? '#',
            target: '_blank',
            rel: 'noopener',
            textContent: `🌐 ${ref.label || 'Steam 工作坊'}`,
          })),
        ),
      );
      wsLinksWrap.hidden = false;
    } else {
      wsLinksWrap.hidden = true;
      wsLinksWrap.replaceChildren();
    }
  }
  $('dlg-origin').showModal();
  $('origin-detail').focus();
}

function confirmOrigin() {
  const type = $('origin-type').value;
  const detail = $('origin-detail').value.trim();
  const prev = normalizeOrigin(state.entry.origin);
  if (type !== prev.type || detail !== prev.detail) {
    change('修改卡包來源');
    setOrigin(state.entry, { type, detail });
    touchEntry(state.entry);
    scheduleSave();
    renderMeta();
    toast('已修改卡包來源');
  }
  $('dlg-origin').close();
}

function renderStats() {
  const q = state.pack.questions.length;
  const a = state.pack.answers.length;
  const iq = state.pack.imageQuestions?.length ?? 0;
  const ia = state.pack.imageAnswers?.length ?? 0;
  $('stat-questions').textContent = q;
  $('stat-answers').textContent = a;
  $('stat-image-questions').textContent = iq;
  $('stat-image-answers').textContent = ia;
  $('tab-count-questions').textContent = q;
  $('tab-count-answers').textContent = a;
  $('tab-count-image-questions').textContent = iq;
  $('tab-count-image-answers').textContent = ia;
}

function renderAll() {
  renderMeta();
  renderQuestions();
  renderAnswers();
  renderImageQuestions();
  renderImageAnswers();
  refresh({ save: false });
}

/** 內容變更後：更新統計、驗證、卡包列表、暫存 */
function refresh({ save = true } = {}) {
  if (save) touchEntry(state.entry);
  renderStats();
  applyValidation();
  renderPackList();
  if (save) scheduleSave();
}

/* ------------------------------------------------------------------ */
/* 卡包列表                                                            */
/* ------------------------------------------------------------------ */

function packDisplayName(pack) {
  return pack.label.trim() || '（未命名卡包）';
}

function renderPackList() {
  const { library } = state;
  const activeId = state.entry.id;
  $('pack-count').textContent = library.entries.length;
  // 只剩一個空白卡包時，刪除沒有意義
  $('btn-delete').disabled = library.entries.length === 1 && !packHasContent(state.pack);
  $('btn-clear-pack').disabled = state.pack.questions.length === 0 &&
    state.pack.answers.length === 0 &&
    (state.pack.imageQuestions?.length ?? 0) === 0 &&
    (state.pack.imageAnswers?.length ?? 0) === 0;
  const activeMode = normalizePackMode(state.pack.mode);
  const sameModeEntries = library.entries.filter((e) => normalizePackMode(e.pack.mode) === activeMode);
  const singleSameMode = sameModeEntries.length < 2;
  const single = library.entries.length < 2;
  $('btn-merge').disabled = singleSameMode;
  $('btn-diff').disabled = single;
  $('btn-diff').title = single ? '需要至少兩個卡包才能比較' : '比較兩個卡包的差異';
  $('btn-pick').disabled = singleSameMode;
  $('btn-merge').title = singleSameMode
    ? `需要至少兩個「${packModeShortLabel(activeMode)}模式」卡包才能合併`
    : '選擇相同模式的卡包合併為一個新卡包';
  $('btn-pick').title = singleSameMode
    ? `需要至少兩個「${packModeShortLabel(activeMode)}模式」卡包`
    : `從其他${packModeShortLabel(activeMode)}模式卡包勾選項目加入目前卡包`;

  const counts = { all: library.entries.length, general: 0, image: 0, gif: 0 };
  for (const e of library.entries) counts[normalizePackMode(e.pack.mode)]++;
  for (const key of ['all', 'general', 'image', 'gif']) {
    $(`pack-filter-count-${key}`).textContent = counts[key];
  }
  for (const btn of $('pack-filter-tabs').querySelectorAll('[data-pack-filter]')) {
    btn.setAttribute('aria-selected', String(btn.dataset.packFilter === state.packListFilter));
  }

  const filtered = state.packListFilter === 'all'
    ? library.entries
    : library.entries.filter((e) => normalizePackMode(e.pack.mode) === state.packListFilter);

  if (!filtered.length) {
    $('pack-list').replaceChildren(el('li', {
      class: 'pack-list-empty',
      textContent: `沒有「${packModeShortLabel(state.packListFilter)}」分類的卡包`,
    }));
    return;
  }

  $('pack-list').replaceChildren(...filtered.map((entry) => {
    const { pack } = entry;
    const mode = normalizePackMode(pack.mode);
    const errors = validatePack(pack).filter((x) => x.severity === Severity.ERROR).length;
    const btn = el('button', {
      type: 'button',
      class: 'pack-item',
      dataset: { id: entry.id },
    },
      el('span', { class: 'pack-name', textContent: packDisplayName(pack) }),
      el('span', { class: 'pack-sub' },
        el('span', { class: `tag mode-tag${packModeTagClass(mode)}`, textContent: packModeShortLabel(mode) }),
        packCountsText(pack),
        ...(errors ? [el('span', { class: 'pack-err', textContent: `${errors} 個錯誤` })] : []),
        ...slotLabelsOf(entry.id).map((label) => el('span', { class: 'tag', textContent: label })),
      ),
    );
    if (entry.id === activeId) btn.setAttribute('aria-current', 'true');
    return el('li', {}, btn);
  }));
}

function resetFilters() {
  for (const kind of ALL_TABS) {
    $(`filter-${kind}`).value = '';
    state.pages[kind] = 1;
    state.selectionMode[kind] = false;
    state.selectedIndices[kind].clear();
  }
}

/** 切換到指定卡包 */
function switchPack(id) {
  if (id === state.entry.id) return;
  commitHistory();
  setActive(state.library, id);
  setCurrentActive(history, id);
  resetFilters();
  renderAll();
  scheduleSave();
  document.querySelector('.editor').scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function openNewPack() {
  $('new-pack-label').value = '';
  const curMode = normalizePackMode(state.pack.mode);
  for (const radio of document.querySelectorAll('input[name="new-pack-mode"]')) {
    radio.checked = radio.value === curMode;
  }
  $('dlg-new-pack').showModal();
  $('new-pack-label').focus();
}

function confirmNewPack() {
  const label = $('new-pack-label').value.trim();
  const mode = normalizePackMode(document.querySelector('input[name="new-pack-mode"]:checked')?.value);
  $('dlg-new-pack').close();
  change(`新增${packModeShortLabel(mode)}模式卡包`);
  addPack(state.library, createPack({ label, mode }), { origin: createOrigin(OriginType.NEW) });
  resetFilters();
  renderAll();
  scheduleSave();
  if (!label) $('pack-label').focus();
  toast(`已新增${packModeFullLabel(mode)}卡包`);
}

function summarizePackDiff(diff) {
  const parts = [];
  if (diff.fields?.length) parts.push('卡包資訊');
  if (diff.questions?.added || diff.questions?.removed) {
    parts.push(`題目 −${diff.questions.removed} ＋${diff.questions.added}`);
  }
  if (diff.answers?.added || diff.answers?.removed) {
    parts.push(`答案 −${diff.answers.removed} ＋${diff.answers.added}`);
  }
  if (diff.imageQuestions?.added || diff.imageQuestions?.removed) {
    parts.push(`情境卡 −${diff.imageQuestions.removed} ＋${diff.imageQuestions.added}`);
  }
  if (diff.imageAnswers?.added || diff.imageAnswers?.removed) {
    parts.push(`圖片卡 −${diff.imageAnswers.removed} ＋${diff.imageAnswers.added}`);
  }
  return parts.join('、') || '內容相同';
}

async function applyWorkshopUpdateFromItem(entry, item, result) {
  const candidates = splitHybridPack(result.pack);
  const nextPack = candidates.find((p) => normalizePackMode(p.mode) === normalizePackMode(entry.pack.mode)) ?? candidates[0];
  if (!nextPack) {
    toast('找不到對應模式的卡包內容');
    return;
  }
  const diff = diffPacks(entry.pack, nextPack, { ignoreOrder: true });
  if (diff.identical) {
    entry.workshopSnapshot = { pack: structuredClone(toJSON(nextPack)), at: item.mtimeMs || Date.now() };
    scheduleSave();
    toast('目前已是本機 Steam 工作坊的最新內容，沒有變更');
    return;
  }
  const summary = summarizePackDiff(diff);
  if (!await appConfirm(
    `確定要以本機 Steam 工作坊內容更新「${packDisplayName(entry.pack)}」嗎？\n\n變更內容：${summary}\n\n（更新前的內容可透過「復原」按鈕救回）`,
    { title: '更新工作坊卡包', confirmText: '確認更新' },
  )) {
    return;
  }
  change(`更新工作坊卡包「${packDisplayName(entry.pack)}」`);
  entry.pack = clonePack(nextPack);
  entry.workshopSnapshot = { pack: structuredClone(toJSON(nextPack)), at: item.mtimeMs || Date.now() };
  touchEntry(entry);
  renderAll();
  saveNow();
  toast(`已從 Steam 工作坊更新（${summary}）`, undoAction(currentHistoryId()));
}

async function updateCurrentWorkshopPack() {
  const entry = state.entry;
  const ref = entry.origin?.type === OriginType.WORKSHOP ? entry.origin.ref : null;
  if (!desktop || !ref || !workshopPageUrl(ref)) return;
  const btn = $('btn-workshop-update');
  btn.disabled = true;
  try {
    const result = await desktop.findWorkshop();
    if (result) setWorkshop(result);
    const item = workshop?.items.find((x) => x.fileId === ref);
    if (!item) {
      toast(`在本機 Steam 工作坊中找不到 ID ${ref}，請確認已在 Steam 訂閱並下載完成`);
      return;
    }
    if (item.error) {
      toast(`無法讀取工作坊卡包：${item.error}`);
      return;
    }
    const converted = workshopToPack(item.data);
    await applyWorkshopUpdateFromItem(entry, item, converted);
  } catch (err) {
    toast(`更新工作坊卡包失敗：${cleanIpcError(err)}`);
  } finally {
    btn.disabled = false;
  }
}

async function restoreCurrentWorkshopPack() {
  const entry = state.entry;
  if (entry.origin?.type !== OriginType.WORKSHOP) return;
  const btn = $('btn-workshop-restore');
  btn.disabled = true;
  try {
    let origPack = null;
    if (entry.workshopSnapshot?.pack) {
      origPack = fromJSON(entry.workshopSnapshot.pack).pack;
    } else if (desktop && workshopPageUrl(entry.origin.ref)) {
      const result = await desktop.findWorkshop();
      if (result) setWorkshop(result);
      const item = workshop?.items.find((x) => x.fileId === entry.origin.ref);
      if (!item) {
        toast(`找不到原始快照，且在本機 Steam 工作坊中找不到 ID ${entry.origin.ref}`);
        return;
      }
      const converted = workshopToPack(item.data);
      const candidates = splitHybridPack(converted.pack);
      origPack = candidates.find((p) => normalizePackMode(p.mode) === normalizePackMode(entry.pack.mode)) ?? candidates[0];
      if (origPack) entry.workshopSnapshot = { pack: structuredClone(toJSON(origPack)), at: item.mtimeMs || Date.now() };
    }
    if (!origPack) {
      toast('找不到原始工作坊版本快照');
      return;
    }
    const diff = diffPacks(entry.pack, origPack, { ignoreOrder: true });
    if (diff.identical) {
      toast('目前內容與原始工作坊版本相同，無需復原');
      return;
    }
    const summary = summarizePackDiff(diff);
    if (!await appConfirm(
      `確定要將「${packDisplayName(entry.pack)}」復原為工作坊原始版本嗎？\n\n變更內容：${summary}\n\n（目前的修改可透過「復原」按鈕救回）`,
      { title: '⚠ 復原工作坊原始版本', confirmText: '確認復原', danger: true },
    )) {
      return;
    }
    change(`復原工作坊原始版本「${packDisplayName(entry.pack)}」`);
    entry.pack = clonePack(origPack);
    touchEntry(entry);
    renderAll();
    saveNow();
    toast(`已復原為工作坊原始版本（${summary}）`, undoAction(currentHistoryId()));
  } catch (err) {
    toast(`復原失敗：${cleanIpcError(err)}`);
  } finally {
    btn.disabled = false;
  }
}

function duplicateCurrentPack() {
  change(`複製卡包「${packDisplayName(state.pack)}」`);
  duplicateEntry(state.library, state.entry.id);
  resetFilters();
  renderAll();
  scheduleSave();
  toast(`已複製為「${packDisplayName(state.pack)}」`);
}

async function deleteCurrentPack() {
  const { entry } = state;
  const name = packDisplayName(entry.pack);
  const slotNote = slotLabelsOf(entry.id).length
    ? `\n此卡包對應${slotLabelsOf(entry.id).join('、')}，刪除後下載設定檔時，該欄位會保留設定檔原本的內容。`
    : '';
  if ((packHasContent(entry.pack) || slotNote) &&
      !await appConfirm(
        `確定要刪除卡包「${name}」嗎？\n（刪除後可在提示中按「復原」，建議先匯出備份）${slotNote}`,
        { title: '⚠ 刪除卡包', confirmText: '確認刪除', danger: true },
      )) return;
  change(`刪除卡包「${name}」`);
  removeEntry(state.library, entry.id);
  ensureActiveEntry();
  resetFilters();
  renderAll();
  scheduleSave();
  toast(`已刪除卡包「${name}」`, undoAction(currentHistoryId()));
}

async function clearCurrentPack() {
  const qCount = state.pack.questions.length;
  const aCount = state.pack.answers.length;
  const iqCount = state.pack.imageQuestions?.length ?? 0;
  const iaCount = state.pack.imageAnswers?.length ?? 0;
  if (!qCount && !aCount && !iqCount && !iaCount) return;
  const name = packDisplayName(state.pack);
  if (!await appConfirm(
    `確定要清空卡包「${name}」的所有內容嗎？（${qCount} 題、${aCount} 答、${iqCount} 情境、${iaCount} 圖片）\n（清空後可在提示或變更歷史中復原）`,
    { title: '⚠ 清空卡包內容', confirmText: '確認清空', danger: true },
  )) return;
  change(`清空卡包「${name}」內容`);
  state.pack.questions = [];
  state.pack.answers = [];
  state.pack.imageQuestions = [];
  state.pack.imageAnswers = [];
  for (const kind of ALL_TABS) {
    state.pages[kind] = 1;
    state.selectedIndices[kind].clear();
  }
  renderAll();
  scheduleSave();
  toast(`已清空卡包「${name}」內容`, undoAction(currentHistoryId()));
}

/* ------------------------------------------------------------------ */
/* 驗證顯示                                                            */
/* ------------------------------------------------------------------ */

function issueLocation(issue) {
  if (issue.kind === 'answer') return `答案 #${issue.index + 1}`;
  if (issue.kind === 'question') return `題目 #${issue.index + 1}`;
  if (issue.kind === 'imageQuestion') return `情境卡 #${issue.index + 1}`;
  if (issue.kind === 'imageAnswer') return `圖片卡 #${issue.index + 1}`;
  return '卡包';
}

function applyValidation() {
  const issues = validatePack(state.pack);
  const byRow = new Map();
  for (const issue of issues) {
    if (issue.index === null) continue;
    const key = `${issue.kind}:${issue.index}`;
    if (!byRow.has(key)) byRow.set(key, []);
    byRow.get(key).push(issue);
  }

  const lists = [
    ['question', $('question-list')],
    ['answer', $('answer-list')],
    ['imageQuestion', $('image-question-list')],
    ['imageAnswer', $('image-answer-list')],
  ];
  for (const [kind, list] of lists) {
    for (const row of list.children) {
      const rowIssues = byRow.get(`${kind}:${row.dataset.index}`) ?? [];
      const errors = rowIssues.filter((x) => x.severity === Severity.ERROR);
      row.classList.toggle('has-error', errors.length > 0);
      row.classList.toggle('has-warning', errors.length === 0 && rowIssues.length > 0);
      const msg = row.querySelector('.msg');
      msg.textContent = rowIssues.map((x) => x.message).join('；');
      msg.hidden = rowIssues.length === 0;
      for (const input of row.querySelectorAll('input[type="text"]')) {
        const bad = errors.some((x) => x.field === null || x.field === (input.dataset.field ?? null));
        input.classList.toggle('invalid', bad);
        input.setAttribute('aria-invalid', String(bad));
      }
    }
  }

  // 卡包名稱
  const labelIssue = issues.find((x) => x.kind === 'pack' && x.field === 'label');
  $('pack-label').classList.toggle('invalid', Boolean(labelIssue));
  showError($('pack-label-error'), labelIssue?.message);

  // 分頁標記
  const errCount = (kind) => issues.filter((x) => x.kind === kind && x.severity === Severity.ERROR).length;
  $('tab-count-questions').classList.toggle('error', errCount('question') > 0);
  $('tab-count-answers').classList.toggle('error', errCount('answer') > 0);
  $('tab-count-image-questions').classList.toggle('error', errCount('imageQuestion') > 0);
  $('tab-count-image-answers').classList.toggle('error', errCount('imageAnswer') > 0);

  // 摘要
  const box = $('validation');
  const errors = issues.filter((x) => x.severity === Severity.ERROR);
  const warnings = issues.filter((x) => x.severity === Severity.WARNING);
  box.hidden = issues.length === 0;
  box.classList.toggle('has-errors', errors.length > 0);
  box.classList.toggle('only-warnings', errors.length === 0 && warnings.length > 0);
  const parts = [];
  if (errors.length) parts.push(`${errors.length} 個錯誤`);
  if (warnings.length) parts.push(`${warnings.length} 個提醒`);
  $('validation-title').textContent = errors.length
    ? `${parts.join('、')}（有錯誤時遊戲可能無法匯入）`
    : parts.join('、');
  const ordered = [...errors, ...warnings].slice(0, 100);
  $('validation-list').replaceChildren(...ordered.map((issue) => {
    const text = `${issue.severity === Severity.ERROR ? '錯誤' : '提醒'}｜${issueLocation(issue)}：${issue.message}`;
    if (issue.index === null && issue.field !== 'label') return el('li', {}, text);
    const btn = el('button', { type: 'button', textContent: text });
    btn.addEventListener('click', () => jumpTo(issue));
    return el('li', {}, btn);
  }));
  return issues;
}

function jumpTo(issue) {
  if (issue.kind === 'pack') {
    $('pack-label').focus();
    return;
  }
  const kindMap = {
    question: 'questions',
    answer: 'answers',
    imageQuestion: 'image-questions',
    imageAnswer: 'image-answers',
  };
  const listIdMap = {
    questions: 'question-list',
    answers: 'answer-list',
    'image-questions': 'image-question-list',
    'image-answers': 'image-answer-list',
  };
  const kind = kindMap[issue.kind] ?? 'answers';
  selectTab(kind);
  const filter = $(`filter-${kind}`);
  let matched = getFilteredIndices(kind);
  if (!matched.includes(issue.index)) {
    filter.value = '';
    matched = getFilteredIndices(kind);
  }
  const pos = matched.indexOf(issue.index);
  const size = state.pageSizes[kind];
  state.pages[kind] = size > 0 && pos >= 0 ? Math.floor(pos / size) + 1 : 1;
  renderKind(kind);
  applyValidation();

  const list = $(listIdMap[kind]);
  const row = list.querySelector(`[data-index="${issue.index}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const input = row.querySelector(issue.field ? `[data-field="${issue.field}"]` : 'input[type="text"]') ?? row.querySelector('input[type="text"]');
  input?.focus({ preventScroll: true });
  row.classList.remove('flash');
  void row.offsetWidth;
  row.classList.add('flash');
}

/* ------------------------------------------------------------------ */
/* 分頁與搜尋                                                          */
/* ------------------------------------------------------------------ */

function selectTab(tab) {
  state.tab = tab;
  for (const name of ALL_TABS) {
    const active = name === tab;
    $(`tab-${name}`).setAttribute('aria-selected', String(active));
    $(`tab-${name}`).tabIndex = active ? 0 : -1;
    $(`panel-${name}`).hidden = !active;
  }
}

function applyFilter(kind) {
  state.pages[kind] = 1;
  renderKind(kind);
  applyValidation();
}

/* ------------------------------------------------------------------ */
/* 編輯、選色器、智慧輸入、批量管理與分頁                              */
/* ------------------------------------------------------------------ */

function syncAnswerRowColorUI(row, rawValue) {
  const parsed = parseColoredText(rawValue);
  const colorInput = row.querySelector('input[data-role="answer-color"]');
  const clearBtn = row.querySelector('.ans-color-clear');
  const textInput = row.querySelector('input[data-role="answer-text"]');
  if (colorInput) {
    colorInput.value = (parsed.color && parsed.color.length === 7) ? parsed.color : '#ffffff';
    colorInput.title = answerColorTitle(parsed);
  }
  if (clearBtn) clearBtn.hidden = state.selectionMode.answers || !parsed.hasColor;
  applyAnswerColorSwatch(textInput, parsed);
}

function toggleBatchRowSelection(kind, index) {
  const sel = state.selectedIndices[kind];
  if (sel.has(index)) sel.delete(index); else sel.add(index);
  renderKind(kind);
  applyValidation();
}

function bindBatchAndPagination() {
  for (const kind of ALL_TABS) {
    const prop = TAB_TO_PROP[kind];
    $(`select-mode-${kind}`).addEventListener('click', () => {
      state.selectionMode[kind] = !state.selectionMode[kind];
      state.selectedIndices[kind].clear();
      renderKind(kind);
      applyValidation();
    });

    $(`batch-all-${kind}`).addEventListener('click', () => {
      const matched = getFilteredIndices(kind);
      const sel = state.selectedIndices[kind];
      const allSelected = matched.length > 0 && matched.every((idx) => sel.has(idx));
      if (allSelected) {
        for (const idx of matched) sel.delete(idx);
      } else {
        for (const idx of matched) sel.add(idx);
      }
      renderKind(kind);
      applyValidation();
    });

    $(`batch-delete-${kind}`).addEventListener('click', async () => {
      const sel = state.selectedIndices[kind];
      if (!sel.size) return;
      const unitMap = {
        questions: '個題目',
        answers: '個答案',
        'image-questions': '張情境卡',
        'image-answers': '張圖片卡',
      };
      const unit = unitMap[kind];
      if (!await appConfirm(
        `確定要刪除選取的 ${sel.size} ${unit}嗎？\n（刪除後可按「復原」）`,
        { title: '⚠ 批量刪除', confirmText: '確認刪除', danger: true },
      )) return;
      const count = sel.size;
      change(`批量刪除 ${count} ${unit}`);
      state.pack[prop] = (state.pack[prop] ?? []).filter((_, idx) => !sel.has(idx));
      sel.clear();
      state.selectionMode[kind] = false;
      renderKind(kind);
      refresh();
      toast(`已批量刪除 ${count} ${unit}`, undoAction(currentHistoryId()));
    });

    $(`page-prev-${kind}`).addEventListener('click', () => {
      if (state.pages[kind] > 1) {
        state.pages[kind]--;
        renderKind(kind);
        applyValidation();
      }
    });

    $(`page-next-${kind}`).addEventListener('click', () => {
      state.pages[kind]++;
      renderKind(kind);
      applyValidation();
    });

    $(`page-size-${kind}`).addEventListener('change', (e) => {
      state.pageSizes[kind] = Number(e.target.value) || 0;
      state.pages[kind] = 1;
      renderKind(kind);
      applyValidation();
    });
  }
}

function bindListEditing() {
  $('question-list').addEventListener('input', (e) => {
    if (state.selectionMode.questions) return;
    const input = e.target.closest('input[data-field]');
    if (!input) return;
    const i = Number(input.closest('.item').dataset.index);
    change(`編輯第 ${i + 1} 題`, `q:${state.entry.id}:${i}:${input.dataset.field}`);
    state.pack.questions[i][input.dataset.field] = input.value;
    syncSecondBlank(input.closest('.q-inputs'));
    refresh();
  });

  $('answer-list').addEventListener('input', (e) => {
    if (state.selectionMode.answers) return;
    const row = e.target.closest('.item');
    if (!row) return;
    const i = Number(row.dataset.index);
    const textInput = e.target.closest('input[data-role="answer-text"]');
    if (textInput) {
      change(`編輯第 ${i + 1} 個答案`, `a:${state.entry.id}:${i}`);
      state.pack.answers[i] = textInput.value;
      syncAnswerRowColorUI(row, textInput.value);
      refresh();
      return;
    }
    const colorInput = e.target.closest('input[data-role="answer-color"]');
    if (colorInput) {
      change(`修改第 ${i + 1} 個答案顏色`, `ac:${state.entry.id}:${i}`);
      const updated = formatColoredText(state.pack.answers[i], colorInput.value);
      state.pack.answers[i] = updated;
      const tInput = row.querySelector('input[data-role="answer-text"]');
      if (tInput) tInput.value = updated;
      syncAnswerRowColorUI(row, updated);
      refresh();
    }
  });

  const onListClick = (kind) => (e) => {
    const row = e.target.closest('.item');
    if (!row) return;
    const i = Number(row.dataset.index);

    if (state.selectionMode[kind]) {
      // 若點擊的是 checkbox 本身，交由瀏覽器預設切換再同步；若點擊列其他區域則手動切換
      if (!e.target.closest('.batch-check')) e.preventDefault();
      toggleBatchRowSelection(kind, i);
      return;
    }

    if (kind === 'answers' && e.target.closest('.ans-color-clear')) {
      change(`移除第 ${i + 1} 個答案顏色`);
      const updated = formatColoredText(state.pack.answers[i], null);
      state.pack.answers[i] = updated;
      const tInput = row.querySelector('input[data-role="answer-text"]');
      if (tInput) tInput.value = updated;
      syncAnswerRowColorUI(row, updated);
      refresh();
      return;
    }

    const btn = e.target.closest('.delete');
    if (!btn) return;
    if (kind === 'image-answers' && !state.imageUrlEditUnlocked) return;
    const prop = TAB_TO_PROP[kind];
    const arr = state.pack[prop];
    const labelMap = {
      questions: `刪除第 ${i + 1} 題`,
      answers: `刪除答案「${arr[i]}」`,
      'image-questions': `刪除第 ${i + 1} 張情境卡`,
      'image-answers': `刪除第 ${i + 1} 張圖片卡`,
    };
    const label = labelMap[kind];
    change(label);
    arr.splice(i, 1);
    renderKind(kind);
    refresh();
    toast(`已${label}`, undoAction(currentHistoryId()));
  };
  $('question-list').addEventListener('click', onListClick('questions'));
  $('answer-list').addEventListener('click', onListClick('answers'));
  $('image-question-list').addEventListener('click', onListClick('image-questions'));
  $('image-answer-list').addEventListener('click', onListClick('image-answers'));

  $('image-question-list').addEventListener('input', (e) => {
    if (state.selectionMode['image-questions']) return;
    const input = e.target.closest('input[data-role="image-question-text"]');
    if (!input) return;
    const i = Number(input.closest('.item').dataset.index);
    change(`編輯第 ${i + 1} 張情境卡`, `iq:${state.entry.id}:${i}`);
    state.pack.imageQuestions[i] = input.value;
    refresh();
  });

  $('image-answer-list').addEventListener('input', (e) => {
    if (state.selectionMode['image-answers'] || !state.imageUrlEditUnlocked) return;
    const row = e.target.closest('.image-card-item');
    if (!row) return;
    const i = Number(row.dataset.index);
    const card = state.pack.imageAnswers[i];
    if (!card) return;
    const urlInput = e.target.closest('input[data-role="image-answer-url"]');
    if (urlInput) {
      change(`編輯第 ${i + 1} 張圖片網址`, `iau:${state.entry.id}:${i}`);
      card.url = urlInput.value;
      const img = row.querySelector('img');
      const hint = row.querySelector('.img-loading');
      if (img) {
        img.classList.remove('loaded');
        if (hint) { hint.hidden = false; hint.textContent = card.url ? '載入中…' : '尚無網址'; }
        img.src = card.url;
      }
      refresh();
      return;
    }
    const wInput = e.target.closest('input[data-role="image-answer-width"]');
    if (wInput) {
      change(`編輯第 ${i + 1} 張圖片寬度`, `iaw:${state.entry.id}:${i}`);
      const n = Number(wInput.value);
      card.width = Number.isFinite(n) && n > 0 ? Math.round(n) : 500;
      refresh();
      return;
    }
    const hInput = e.target.closest('input[data-role="image-answer-height"]');
    if (hInput) {
      change(`編輯第 ${i + 1} 張圖片高度`, `iah:${state.entry.id}:${i}`);
      const n = Number(hInput.value);
      card.height = Number.isFinite(n) && n > 0 ? Math.round(n) : 500;
      refresh();
    }
  });

  $('pack-label').addEventListener('input', (e) => {
    change('修改卡包名稱', `label:${state.entry.id}`);
    state.pack.label = e.target.value;
    refresh();
  });

  for (const kind of ALL_TABS) {
    $(`filter-${kind}`).addEventListener('input', () => applyFilter(kind));
  }
}

function setQuestionInputMode(mode) {
  const isSmart = mode === 'smart';
  state.questionInputMode = isSmart ? 'smart' : 'seg';
  $('q-mode-seg').classList.toggle('active', !isSmart);
  $('q-mode-seg').setAttribute('aria-pressed', String(!isSmart));
  $('q-mode-smart').classList.toggle('active', isSmart);
  $('q-mode-smart').setAttribute('aria-pressed', String(isSmart));
  $('add-question-form').hidden = isSmart;
  $('add-smart-question-form').hidden = !isSmart;
  showError($('add-question-error'), null);
  storage.trySet(STORAGE_Q_INPUT_MODE, state.questionInputMode);
}

function updateSmartQuestionPreview() {
  const raw = $('smart-question-input').value;
  const box = $('smart-question-preview');
  if (!raw.trim()) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  let parsed;
  try {
    parsed = parseSmartQuestionText(raw);
  } catch (err) {
    box.replaceChildren(
      el('div', { class: 'preview-status err', textContent: `⚠ ${err.message}` }),
    );
    return;
  }
  const vErrors = validateQuestion(parsed);
  if (vErrors.length) {
    box.replaceChildren(
      el('div', { class: 'preview-status err', textContent: `⚠ ${vErrors.map((x) => x.message).join('；')}` }),
    );
    return;
  }
  const blanks = questionBlankCount(parsed);
  const sentence = el('div', { class: 'preview-sentence' });
  if (parsed.segmentA) sentence.append(el('span', { textContent: parsed.segmentA }));
  sentence.append(el('span', { class: 'preview-blank', 'aria-label': '空格 1' }));
  if (parsed.segmentB) sentence.append(el('span', { textContent: parsed.segmentB }));
  if (blanks === 2) {
    sentence.append(el('span', { class: 'preview-blank', 'aria-label': '空格 2' }));
    if (parsed.segmentC) sentence.append(el('span', { textContent: parsed.segmentC }));
  }

  const isDup = state.pack.questions.some((q) => questionKey(q) === questionKey(parsed));
  const status = el('div', {
    class: `preview-status ${isDup ? 'warn' : 'ok'}`,
    textContent: isDup
      ? '⚠ 此題目已存在於目前卡包中（仍可新增，但會標示為重複提醒）'
      : `✓ 格式正確（共 ${blanks} 個填答處）`,
  });
  box.replaceChildren(sentence, status);
}

function updateAddAnswerPreview() {
  const raw = $('add-answer-input').value;
  const parsed = parseColoredText(raw);
  $('add-answer-color').value = (parsed.color && parsed.color.length === 7) ? parsed.color : '#ffffff';
  $('add-answer-color-clear').hidden = !parsed.hasColor;

  const box = $('add-answer-preview');
  if (!raw.trim()) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  const errs = validateAnswer(raw.trim());
  if (errs.length) {
    box.replaceChildren(el('div', { class: 'preview-status err', textContent: `⚠ ${errs.join('；')}` }));
    return;
  }
  const chip = el('div', { class: 'preview-answer-chip' }, renderColoredSpan(raw.trim()));

  const isDup = state.pack.answers.some((a) => answerKey(a) === answerKey(raw));
  const isLong = parsed.text.trim().length > 50;
  let statusClass = 'ok';
  let statusText = parsed.colors.length > 1
    ? `✓ 格式正確（多色文字：${parsed.colors.join('、')}）`
    : (parsed.color ? `✓ 格式正確（文字顏色 ${parsed.color}）` : '✓ 格式正確');
  if (isDup) {
    statusClass = 'warn';
    statusText = '⚠ 此答案已存在於目前卡包中';
  } else if (isLong) {
    statusClass = 'warn';
    statusText = `⚠ 答案文字共 ${parsed.text.trim().length} 字（建議不超過 50 字，以免遊戲內顯示不完整）`;
  }
  box.replaceChildren(chip, el('div', { class: `preview-status ${statusClass}`, textContent: statusText }));
}

function jumpListToLastPage(kind) {
  const size = state.pageSizes[kind];
  if (size > 0) {
    const matched = getFilteredIndices(kind);
    state.pages[kind] = Math.max(1, Math.ceil(matched.length / size));
  }
}

function flashListItem(listId, index) {
  const row = $(listId)?.querySelector(`li[data-index="${index}"]`);
  if (!row) return;
  row.classList.remove('flash');
  void row.offsetWidth;
  row.classList.add('flash');
}

function bindAddForms() {
  const savedMode = storage.getItem(STORAGE_Q_INPUT_MODE);
  if (savedMode === 'smart') setQuestionInputMode('smart');
  $('q-mode-seg').addEventListener('click', () => setQuestionInputMode('seg'));
  $('q-mode-smart').addEventListener('click', () => setQuestionInputMode('smart'));

  const qForm = $('add-question-form');
  syncSecondBlank(qForm);
  qForm.addEventListener('input', () => {
    syncSecondBlank(qForm);
    showError($('add-question-error'), null);
    for (const input of qForm.querySelectorAll('input')) input.classList.remove('invalid');
  });
  qForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = qForm.elements;
    const q = createQuestion(f.segmentA.value, f.segmentB.value, f.segmentC.value);
    const errors = validateQuestion(q);
    if (errors.length) {
      showError($('add-question-error'), errors.map((x) => x.message).join('；'));
      for (const err of errors) {
        if (err.field) f[err.field].classList.add('invalid');
        else for (const input of qForm.querySelectorAll('input')) input.classList.add('invalid');
      }
      return;
    }
    change('新增題目');
    state.pack.questions.push(q);
    jumpListToLastPage('questions');
    renderQuestions();
    flashListItem('question-list', state.pack.questions.length - 1);
    refresh();
    qForm.reset();
    syncSecondBlank(qForm);
    f.segmentA.focus();
    toast(`已新增第 ${state.pack.questions.length} 題`);
  });

  const smartForm = $('add-smart-question-form');
  const smartInput = $('smart-question-input');
  smartInput.addEventListener('input', () => {
    showError($('add-question-error'), null);
    smartInput.classList.remove('invalid');
    updateSmartQuestionPreview();
  });
  smartForm.addEventListener('submit', (e) => {
    e.preventDefault();
    let q;
    try {
      q = parseSmartQuestionText(smartInput.value);
    } catch (err) {
      showError($('add-question-error'), err.message);
      smartInput.classList.add('invalid');
      return;
    }
    const errors = validateQuestion(q);
    if (errors.length) {
      showError($('add-question-error'), errors.map((x) => x.message).join('；'));
      smartInput.classList.add('invalid');
      return;
    }
    change('新增題目');
    state.pack.questions.push(q);
    jumpListToLastPage('questions');
    renderQuestions();
    flashListItem('question-list', state.pack.questions.length - 1);
    refresh();
    smartInput.value = '';
    updateSmartQuestionPreview();
    smartInput.focus();
    toast(`已新增第 ${state.pack.questions.length} 題`);
  });

  const aForm = $('add-answer-form');
  const aInput = $('add-answer-input');
  const aColor = $('add-answer-color');
  const aColorClear = $('add-answer-color-clear');

  aColor.addEventListener('input', () => {
    const start = aInput.selectionStart ?? 0;
    const end = aInput.selectionEnd ?? 0;
    const hex = String(aColor.value || '').trim().toUpperCase();
    if (start < end && /^#[0-9A-F]{6}$/.test(hex)) {
      const before = aInput.value.slice(0, start);
      const selected = aInput.value.slice(start, end);
      const after = aInput.value.slice(end);
      const tag = `<color=${hex}>`;
      const prevParsed = parseColoredText(before);
      const restore = after
        ? (prevParsed.segments[prevParsed.segments.length - 1]?.color
            ? `<color=${prevParsed.segments[prevParsed.segments.length - 1].color}>`
            : '</color>')
        : '';
      aInput.value = `${before}${tag}${selected}${restore}${after}`;
      const newStart = start + tag.length;
      aInput.setSelectionRange(newStart, newStart + selected.length);
    } else {
      aInput.value = formatColoredText(aInput.value, hex);
    }
    updateAddAnswerPreview();
  });
  aColorClear.addEventListener('click', () => {
    aInput.value = formatColoredText(aInput.value, null);
    aColor.value = '#ffffff';
    updateAddAnswerPreview();
    aInput.focus();
  });
  aInput.addEventListener('input', () => {
    showError($('add-answer-error'), null);
    aInput.classList.remove('invalid');
    updateAddAnswerPreview();
  });
  aForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = aInput.value.trim();
    const errors = validateAnswer(aInput.value.length && !value ? aInput.value : value);
    if (errors.length) {
      showError($('add-answer-error'), errors.join('；'));
      aInput.classList.add('invalid');
      return;
    }
    change(`新增答案「${value}」`);
    state.pack.answers.push(value);
    jumpListToLastPage('answers');
    renderAnswers();
    flashListItem('answer-list', state.pack.answers.length - 1);
    refresh();
    aInput.value = '';
    aColor.value = '#ffffff';
    updateAddAnswerPreview();
    aInput.focus();
    toast(`已新增答案「${parseColoredText(value).text}」`);
  });

  // 情境卡新增表單
  const iqForm = $('add-image-question-form');
  const iqInput = $('add-image-question-input');
  iqInput.addEventListener('input', () => {
    showError($('add-image-question-error'), null);
    iqInput.classList.remove('invalid');
  });
  iqForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = iqInput.value.trim();
    const errs = validateImageQuestion(iqInput.value.length && !value ? iqInput.value : value);
    if (errs.length) {
      showError($('add-image-question-error'), errs.join('；'));
      iqInput.classList.add('invalid');
      return;
    }
    if (!Array.isArray(state.pack.imageQuestions)) state.pack.imageQuestions = [];
    change('新增情境卡');
    state.pack.imageQuestions.push(value);
    jumpListToLastPage('image-questions');
    renderImageQuestions();
    flashListItem('image-question-list', state.pack.imageQuestions.length - 1);
    refresh();
    iqInput.value = '';
    iqInput.focus();
    toast(`已新增第 ${state.pack.imageQuestions.length} 張情境卡`);
  });

  // 圖片卡新增表單（含即時縮圖預覽與自動讀取寬高）
  const iaForm = $('add-image-answer-form');
  const iaUrl = $('add-image-answer-url');
  const iaWidth = $('add-image-answer-width');
  const iaHeight = $('add-image-answer-height');
  const iaPreview = $('add-image-answer-preview');

  const updateImageAnswerPreview = () => {
    const url = iaUrl.value.trim();
    if (!url) {
      iaPreview.hidden = true;
      iaPreview.replaceChildren();
      return;
    }
    iaPreview.hidden = false;
    const status = el('div', { class: 'preview-status', textContent: '圖片預覽載入中…' });
    const img = el('img', { src: url, alt: '圖片預覽' });
    img.addEventListener('load', () => {
      if (!iaWidth.value && img.naturalWidth) iaWidth.value = String(img.naturalWidth);
      if (!iaHeight.value && img.naturalHeight) iaHeight.value = String(img.naturalHeight);
      const isDup = (state.pack.imageAnswers ?? []).some((c) => imageAnswerKey(c) === url);
      status.className = `preview-status ${isDup ? 'warn' : 'ok'}`;
      status.textContent = isDup
        ? `⚠ 此圖片網址已存在於目前卡包中（${img.naturalWidth}×${img.naturalHeight}）`
        : `✓ 圖片載入成功（${img.naturalWidth}×${img.naturalHeight}）`;
    });
    img.addEventListener('error', () => {
      status.className = 'preview-status err';
      status.textContent = '⚠ 無法載入此圖片網址（請確認網址正確，或目標伺服器是否允許跨網域顯示）';
    });
    iaPreview.replaceChildren(img, status);
  };

  let iaPreviewTimer = 0;
  iaUrl.addEventListener('input', () => {
    showError($('add-image-answer-error'), null);
    iaUrl.classList.remove('invalid');
    clearTimeout(iaPreviewTimer);
    iaPreviewTimer = setTimeout(updateImageAnswerPreview, 250);
  });
  iaForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.imageUrlEditUnlocked) return;
    const url = iaUrl.value.trim();
    const card = createImageAnswer(url, iaWidth.value || 500, iaHeight.value || 500);
    const errs = validateImageAnswer(card);
    if (errs.length) {
      showError($('add-image-answer-error'), errs.join('；'));
      iaUrl.classList.add('invalid');
      return;
    }
    if (!Array.isArray(state.pack.imageAnswers)) state.pack.imageAnswers = [];
    change('新增圖片卡');
    state.pack.imageAnswers.push(card);
    jumpListToLastPage('image-answers');
    renderImageAnswers();
    flashListItem('image-answer-list', state.pack.imageAnswers.length - 1);
    refresh();
    iaUrl.value = '';
    iaWidth.value = '';
    iaHeight.value = '';
    updateImageAnswerPreview();
    iaUrl.focus();
    toast(`已新增第 ${state.pack.imageAnswers.length} 張圖片卡`);
  });
}

/* ------------------------------------------------------------------ */
/* 批次新增                                                            */
/* ------------------------------------------------------------------ */

let bulkKind = 'answers';

function openBulk(kind) {
  bulkKind = kind;
  const titles = {
    answers: '批次新增答案',
    questions: '批次新增題目',
    'image-questions': '批次新增情境卡',
    'image-answers': '批次新增圖片卡',
  };
  const hints = {
    answers: '每行一個答案，空白行會被略過，前後空白會自動移除。亦支援 <#RRGGBB>答案 顏色語法。',
    questions: '每行一個題目，可使用 ___、__、OO、{} 或 [] 表示填答處（需有 1 或 2 個；有 2 個時，第二個填答處後面必須有文字）。例如：今天的___要感謝___。',
    'image-questions': '每行一個情境卡內容，空白行會被略過，前後空白會自動移除。',
    'image-answers': '每行一個圖片網址（https://…），亦可用 Tab 或逗號分隔寬高，例如：https://example.com/a.png,500,500。空白行會被略過。',
  };
  const placeholders = {
    answers: '答案一\n<#FDE047>彩色答案二\n答案三',
    questions: '今天的___要感謝___。\n開拓者的每日任務竟然是 {} 和 {}。\n___是誰的錯？',
    'image-questions': '當你發現明天要交報告時的表情：\n開拓者看到垃圾桶時的眼神：',
    'image-answers': 'https://example.com/image1.png\nhttps://example.com/image2.jpg,800,600',
  };
  $('dlg-bulk-title').textContent = titles[kind] ?? '批次新增';
  $('bulk-hint').textContent = hints[kind] ?? '';
  $('bulk-text').placeholder = placeholders[kind] ?? '';
  $('bulk-text').value = '';
  showError($('bulk-error'), null);
  $('dlg-bulk').showModal();
  $('bulk-text').focus();
}

function parseFlexibleQuestionLines(text) {
  const questions = [];
  const errors = [];
  String(text)
    .split(/\r?\n/)
    .forEach((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const q = /[_＿]{3,}/.test(trimmed)
          ? parseQuestionText(trimmed)
          : parseSmartQuestionText(trimmed);
        questions.push(q);
      } catch (err) {
        errors.push({ line: i + 1, text: trimmed, message: err.message });
      }
    });
  return { questions, errors };
}

function confirmBulk() {
  const text = $('bulk-text').value;
  if (bulkKind === 'answers') {
    const answers = parseAnswerLines(text).map((l) => l.trim());
    if (!answers.length) return showError($('bulk-error'), '沒有可新增的答案');
    change(`批次新增 ${answers.length} 個答案`);
    state.pack.answers.push(...answers);
    jumpListToLastPage('answers');
    renderAnswers();
    toast(`已新增 ${answers.length} 個答案`);
  } else if (bulkKind === 'image-questions') {
    const list = parseAnswerLines(text).map((l) => l.trim());
    if (!list.length) return showError($('bulk-error'), '沒有可新增的情境卡');
    if (!Array.isArray(state.pack.imageQuestions)) state.pack.imageQuestions = [];
    change(`批次新增 ${list.length} 張情境卡`);
    state.pack.imageQuestions.push(...list);
    jumpListToLastPage('image-questions');
    renderImageQuestions();
    toast(`已新增 ${list.length} 張情境卡`);
  } else if (bulkKind === 'image-answers') {
    const lines = parseAnswerLines(text).map((l) => l.trim());
    const cards = [];
    for (const line of lines) {
      const parts = line.split(/[\t,]/).map((s) => s.trim());
      if (!parts[0]) continue;
      cards.push(createImageAnswer(parts[0], parts[1] || 500, parts[2] || 500));
    }
    if (!cards.length) return showError($('bulk-error'), '沒有可新增的圖片卡');
    if (!Array.isArray(state.pack.imageAnswers)) state.pack.imageAnswers = [];
    change(`批次新增 ${cards.length} 張圖片卡`);
    state.pack.imageAnswers.push(...cards);
    jumpListToLastPage('image-answers');
    renderImageAnswers();
    toast(`已新增 ${cards.length} 張圖片卡`);
  } else {
    const { questions, errors } = parseFlexibleQuestionLines(text);
    const invalid = questions
      .map((q, i) => ({ q, errs: validateQuestion(q), i }))
      .filter((x) => x.errs.length);
    if (errors.length || invalid.length) {
      const msgs = errors.map((x) => `第 ${x.line} 行：${x.message}`);
      if (invalid.length) msgs.push(`有 ${invalid.length} 個題目內容不合法（例如只有空格）`);
      return showError($('bulk-error'), msgs.slice(0, 8).join('\n') + (msgs.length > 8 ? '\n…' : ''));
    }
    if (!questions.length) return showError($('bulk-error'), '沒有可新增的題目');
    change(`批次新增 ${questions.length} 個題目`);
    state.pack.questions.push(...questions);
    jumpListToLastPage('questions');
    renderQuestions();
    toast(`已新增 ${questions.length} 個題目`);
  }
  refresh();
  $('dlg-bulk').close();
}

/* ------------------------------------------------------------------ */
/* 匯入                                                                */
/* ------------------------------------------------------------------ */

const STYLE_NAMES = {
  [InputStyle.ESCAPED]: '新版（\\uXXXX）',
  [InputStyle.RAW]: '舊版（原始字元）',
  [InputStyle.ASCII]: '僅含 ASCII 字元，新舊版本相同',
};

/** 匯入對話框文字框內容的來源檔案名稱（由檔案讀入時記錄，使用者修改內容後清除） */
let importSourceName = null;

function currentImportMode() {
  return document.querySelector('input[name="import-mode"]:checked')?.value ?? 'new';
}

function updateImportModeHint() {
  $('import-mode-hint').textContent = currentImportMode() === 'merge'
    ? `將貼上的 JSON 或選擇的多個 .json / .txt 檔案內容直接併入目前卡包「${packDisplayName(state.pack)}」，自動略過重複項目，並在有重複時顯示匯入完成報告。`
    : '貼上從遊戲匯出的卡包內容，匯入後會新增為一個新的卡包，不會覆蓋現有卡包。開啟遊戲設定檔（settings.json）時會自動切換到「遊戲設定檔」。一次選擇或拖放多個檔案時，每個檔案會各自成為一個卡包。';
}

function openImport() {
  importSourceName = null;
  $('import-text').value = '';
  showError($('import-error'), null);
  updateImportModeHint();
  $('dlg-import').showModal();
  $('import-text').focus();
}

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    $('import-text').value = text;
    importSourceName = null;
    showError($('import-error'), null);
  } catch {
    showError($('import-error'), '無法讀取剪貼簿，請點選文字框後手動貼上（Ctrl+V 或 ⌘V）。');
    $('import-text').focus();
  }
}

async function readFileToTextarea(file) {
  const text = await file.text().catch(() => null);
  if (text !== null && isSettingsText(text)) {
    $('dlg-import').close();
    await loadSettingsText(text, file.name);
    return;
  }
  try {
    $('import-text').value = await file.text();
    importSourceName = file.name;
    showError($('import-error'), null);
  } catch {
    showError($('import-error'), '無法讀取檔案');
  }
}

/** 列表中只有一個未使用過的空白卡包時移除它，避免匯入後留下多餘的空白卡包 */
function dropPristinePlaceholder() {
  const { entries } = state.library;
  if (entries.length === 1 && !packHasContent(entries[0].pack) && !slotNumbersOf(entries[0].id).length) {
    removeEntry(state.library, entries[0].id);
  }
}

/**
 * 匯入的卡包會新增為新的卡包，不會覆蓋現有卡包
 * @param {string} source 來源說明（檔案名稱或「貼上的內容」）
 */
function addImported(result, source) {
  dropPristinePlaceholder();
  const packsToAdd = splitHybridPack(result.pack);
  const summaries = [];
  for (const p of packsToAdd) {
    addPack(state.library, p, {
      importedStyle: result.inputStyle,
      origin: createOrigin(OriginType.IMPORT, source),
    });
    const modeName = `${packModeShortLabel(p.mode)}模式`;
    summaries.push(`「${packDisplayName(p)}」（${modeName}）：${packCountsText(p)}`);
  }
  if (packsToAdd.length > 1) {
    return `${summaries.join('、')}（原檔同時含文字與圖片，已自動拆分為兩個獨立卡包），格式為${STYLE_NAMES[result.inputStyle]}`;
  }
  return `${summaries[0]}，格式為${STYLE_NAMES[result.inputStyle]}`;
}

function finishImport(messages) {
  resetFilters();
  renderAll();
  saveNow();
  notice(messages);
}

/** 若文字是遊戲設定檔則回傳 true */
function isSettingsText(text) {
  try {
    return looksLikeSettings(JSON.parse(text.replace(/^\uFEFF/, '')));
  } catch {
    return false;
  }
}

function showImportReport(report) {
  const dupIA = report.duplicateImageAnswers ?? [];
  const dupIQ = report.duplicateImageQuestions ?? [];
  const addIA = report.addedImageAnswers ?? 0;
  const addIQ = report.addedImageQuestions ?? 0;

  const addedParts = [];
  if (report.addedAnswers || report.addedQuestions || (!addIA && !addIQ)) {
    addedParts.push(`${report.addedAnswers} 個答案 ／ ${report.addedQuestions} 個題目`);
  }
  if (addIA || addIQ) addedParts.push(`${addIQ} 張情境卡 ／ ${addIA} 張圖片卡`);

  const skippedParts = [];
  if (report.duplicateAnswers.length || report.duplicateQuestions.length || (!dupIA.length && !dupIQ.length)) {
    skippedParts.push(`${report.duplicateAnswers.length} 個答案 ／ ${report.duplicateQuestions.length} 個題目`);
  }
  if (dupIA.length || dupIQ.length) skippedParts.push(`${dupIQ.length} 張情境卡 ／ ${dupIA.length} 張圖片卡`);

  $('import-report-badges').replaceChildren(
    el('span', { class: 'report-badge added', textContent: `新增：${addedParts.join(' ・ ')}` }),
    el('span', { class: 'report-badge skipped', textContent: `跳過重複：${skippedParts.join(' ・ ')}` }),
  );

  const sections = [];
  if (report.duplicateAnswers.length) {
    sections.push(el('div', {},
      el('h3', { textContent: `重複的答案卡（${report.duplicateAnswers.length} 個）` }),
      el('div', { class: 'report-chips' },
        ...report.duplicateAnswers.map((a) => el('span', { class: 'report-chip', textContent: a }))),
    ));
  }
  if (report.duplicateQuestions.length) {
    sections.push(el('div', {},
      el('h3', { textContent: `重複的題目卡（${report.duplicateQuestions.length} 題）` }),
      el('ul', { class: 'report-q-list' },
        ...report.duplicateQuestions.map((q) => el('li', { textContent: questionToText(q) }))),
    ));
  }
  if (dupIQ.length) {
    sections.push(el('div', {},
      el('h3', { textContent: `重複的情境卡（${dupIQ.length} 張）` }),
      el('ul', { class: 'report-q-list' },
        ...dupIQ.map((q) => el('li', { textContent: q }))),
    ));
  }
  if (dupIA.length) {
    sections.push(el('div', {},
      el('h3', { textContent: `重複的圖片卡（${dupIA.length} 張）` }),
      el('div', { class: 'report-img-chips' },
        ...dupIA.map((u) => el('div', { class: 'report-url-item', textContent: u }))),
    ));
  }
  $('import-report-details').replaceChildren(...sections);
  $('dlg-import-report').showModal();
}

function hasImportDuplicates(report) {
  return report.duplicateAnswers.length > 0 ||
    report.duplicateQuestions.length > 0 ||
    (report.duplicateImageAnswers?.length ?? 0) > 0 ||
    (report.duplicateImageQuestions?.length ?? 0) > 0;
}

function formatImportSuccessToast(report) {
  const parts = [];
  if (report.addedQuestions || report.addedAnswers) {
    parts.push(`${report.addedQuestions} 個題目、${report.addedAnswers} 個答案`);
  }
  if (report.addedImageQuestions || report.addedImageAnswers) {
    parts.push(`${report.addedImageQuestions} 張情境卡、${report.addedImageAnswers} 張圖片卡`);
  }
  return parts.length ? `匯入成功！新增 ${parts.join('、')}` : '匯入完成，沒有新增任何項目';
}

/** 解析卡包 JSON 文字；若為 Steam 工作坊 pack.json 格式則自動轉換 */
function parsePackInput(text) {
  const trimmed = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (trimmed) {
    try {
      const data = JSON.parse(trimmed);
      if (looksLikeWorkshopPack(data)) {
        const res = workshopToPack(data);
        return { ...res, inputStyle: InputStyle.RAW, repaired: false };
      }
    } catch { /* 交給 parsePack 處理錯誤或自動修復 */ }
  }
  return parsePack(text);
}

async function confirmImport() {
  const text = $('import-text').value;
  if (isSettingsText(text)) {
    $('dlg-import').close();
    await loadSettingsText(text, 'settings.json');
    return;
  }
  let result;
  try {
    result = parsePackInput(text);
  } catch (err) {
    showError($('import-error'), err instanceof CardPackError ? err.message : `匯入失敗：${err.message}`);
    return;
  }

  if (currentImportMode() === 'merge') {
    const targetMode = normalizePackMode(state.pack.mode);
    const srcMode = normalizePackMode(result.pack.mode);
    if (targetMode !== srcMode) {
      showError(
        $('import-error'),
        `模式不符！目前卡包為「${packModeFullLabel(targetMode)}」，匯入內容為「${packModeFullLabel(srcMode)}」。各模式必須分開，請切換到相同模式的卡包，或改選「新增為獨立卡包」。`,
      );
      return;
    }
    change(`匯入卡牌併入「${packDisplayName(state.pack)}」`);
    const report = importItemsWithReport(state.pack, result.pack);
    $('dlg-import').close();
    renderAll();
    saveNow();
    if (hasImportDuplicates(report)) {
      showImportReport(report);
    } else {
      toast(formatImportSuccessToast(report), undoAction(currentHistoryId()));
    }
    return;
  }

  change(`匯入卡包「${packDisplayName(result.pack)}」`);
  const summary = addImported(result, importSourceName ?? '貼上的內容');
  $('dlg-import').close();
  finishImport([`已匯入${summary}。`, ...result.notices]);
}

/** 一次匯入多個檔案：依匯入對話框選項決定建立獨立卡包或併入目前卡包 */
async function importFiles(files) {
  const list = [...files];
  if (!list.length) return;

  const mergeIntoCurrent = $('dlg-import').open && currentImportMode() === 'merge';
  if (mergeIntoCurrent) {
    const parsedPacks = [];
    const failed = [];
    for (const file of list) {
      try {
        const text = await file.text();
        if (isSettingsText(text)) {
          $('dlg-import').close();
          await loadSettingsText(text, file.name);
          continue;
        }
        const parsed = parsePackInput(text).pack;
        if (normalizePackMode(parsed.mode) !== normalizePackMode(state.pack.mode)) {
          failed.push(`${file.name}：模式不符（${packModeShortLabel(parsed.mode)}模式無法併入${packModeShortLabel(state.pack.mode)}模式卡包）`);
          continue;
        }
        parsedPacks.push(parsed);
      } catch (err) {
        failed.push(`${file.name}：${err instanceof CardPackError ? err.message : err.message}`);
      }
    }
    $('dlg-import').close();
    if (parsedPacks.length) {
      change(`從 ${parsedPacks.length} 個檔案併入卡牌`);
      const report = importItemsWithReport(state.pack, parsedPacks);
      renderAll();
      saveNow();
      if (failed.length) notice(failed.map((f) => `部分檔案匯入失敗 ${f}`));
      if (hasImportDuplicates(report)) {
        showImportReport(report);
      } else {
        toast(formatImportSuccessToast(report), undoAction(currentHistoryId()));
      }
    } else if (failed.length) {
      notice(failed.map((f) => `匯入失敗 ${f}`));
    }
    return;
  }

  let recordedChange = false;
  const recordImportChange = () => {
    if (recordedChange) return;
    change(list.length > 1 ? `匯入 ${list.length} 個檔案` : `匯入「${list[0].name}」`);
    recordedChange = true;
  };
  const ok = [];
  const failed = [];
  const extra = [];
  for (const file of list) {
    try {
      const text = await file.text();
      if (isSettingsText(text)) {
        if ($('dlg-import').open) $('dlg-import').close();
        await loadSettingsText(text, file.name);
        continue;
      }
      const result = parsePackInput(text);
      recordImportChange();
      ok.push(addImported(result, file.name));
      extra.push(...result.notices.map((n) => `${file.name}：${n}`));
    } catch (err) {
      failed.push(`${file.name}：${err instanceof CardPackError ? err.message : err.message}`);
    }
  }
  if ($('dlg-import').open) $('dlg-import').close();
  if (!ok.length && !failed.length) return;
  if (ok.length) {
    finishImport([
      `已匯入 ${ok.length} 個卡包：`,
      ...ok,
      ...failed.map((f) => `匯入失敗 ${f}`),
      ...extra,
    ]);
  } else {
    notice(failed.map((f) => `匯入失敗 ${f}`));
  }
}

/* ------------------------------------------------------------------ */
/* 匯出（單一 JSON、自動分包、HTML 預覽）                              */
/* ------------------------------------------------------------------ */

function currentExportStyle() {
  return document.querySelector('input[name="export-style"]:checked')?.value ?? OutputStyle.ESCAPED;
}

function currentExportMode() {
  return document.querySelector('input[name="export-mode"]:checked')?.value ?? 'single';
}

function updateExportText() {
  const mode = currentExportMode();
  const style = currentExportStyle();

  $('export-single-panel').hidden = mode !== 'single';
  $('export-chunks-panel').hidden = mode !== 'chunks';
  $('export-html-panel').hidden = mode !== 'html';
  $('export-style-fieldset').hidden = mode === 'html';

  const hint = $('export-style-hint');
  if (mode !== 'html' && state.importedStyle === InputStyle.RAW && style === OutputStyle.ESCAPED) {
    hint.textContent = '提示：此卡包匯入時是舊版格式。若你的遊戲版本較舊，請改選「舊版」。';
    hint.hidden = false;
  } else {
    hint.hidden = true;
  }

  const imageMode = isMediaPack(state.pack);
  const modeShort = packModeShortLabel(state.pack.mode);
  const overLimit = imageMode
    ? ((state.pack.imageAnswers?.length ?? 0) > MAX_IMAGE_ANSWERS_PER_PACK || (state.pack.imageQuestions?.length ?? 0) > MAX_IMAGE_QUESTIONS_PER_PACK)
    : (state.pack.answers.length > MAX_ANSWERS_PER_PACK || state.pack.questions.length > MAX_QUESTIONS_PER_PACK);
  const limitNotice = $('export-limit-notice');
  if (overLimit && mode === 'single') {
    limitNotice.textContent = imageMode
      ? `提醒：此${modeShort}卡包超過單包上限（${MAX_IMAGE_ANSWERS_PER_PACK} 圖片／${MAX_IMAGE_QUESTIONS_PER_PACK} 情境），建議切換至「自動分包」匯出。`
      : `提醒：此卡包超過單包上限（${MAX_QUESTIONS_PER_PACK} 題／${MAX_ANSWERS_PER_PACK} 答），建議切換至「自動分包」匯出。`;
    limitNotice.hidden = false;
  } else {
    limitNotice.hidden = true;
  }

  if (mode === 'single') {
    $('export-text').value = serializePack(state.pack, { style });
  } else if (mode === 'chunks') {
    const chunks = splitPack(state.pack);
    $('export-chunks-summary').textContent = imageMode
      ? `依單包上限（${MAX_IMAGE_ANSWERS_PER_PACK} 張圖片／${MAX_IMAGE_QUESTIONS_PER_PACK} 張情境）共拆分為 ${chunks.length} 個編號${modeShort}卡包，可逐一點擊複製或一次下載全部檔案：`
      : `依單包上限（${MAX_ANSWERS_PER_PACK} 個答案／${MAX_QUESTIONS_PER_PACK} 個題目）共拆分為 ${chunks.length} 個編號卡包，可逐一點擊複製或一次下載全部檔案：`;
    $('export-chunks-list').replaceChildren(...chunks.map((chunk) => {
      const copyBtn = el('button', {
        type: 'button',
        textContent: '複製內容',
        dataset: { chunkIndex: chunk.index },
      });
      copyBtn.addEventListener('click', async () => {
        const json = serializePack(chunk.pack, { style: currentExportStyle() });
        try {
          await navigator.clipboard.writeText(json);
          copyBtn.textContent = '✓ 已複製';
          toast(`已複製「${chunk.label}」到剪貼簿`);
        } catch {
          toast('無法自動複製，請改用下載分包檔案');
        }
      });
      return el('li', { class: 'chunk-item' },
        el('div', { class: 'chunk-meta' },
          el('span', { class: 'chunk-title', textContent: chunk.label }),
          el('span', { class: 'chunk-sub', textContent: packCountsText(chunk.pack) }),
        ),
        copyBtn,
      );
    }));
  } else if (mode === 'html') {
    $('export-html-summary').textContent = imageMode
      ? `將${packModeShortLabel(state.pack.mode)}卡包「${packDisplayName(state.pack)}」（${state.pack.imageQuestions?.length ?? 0} 張情境卡、${state.pack.imageAnswers?.length ?? 0} 張圖片卡，含即時搜尋）匯出為獨立 HTML 網頁檔案。`
      : `將「${packDisplayName(state.pack)}」（${state.pack.questions.length} 題、${state.pack.answers.length} 個答案，含 <#RRGGBB> 文字顏色與即時搜尋）匯出為獨立 HTML 網頁檔案，方便瀏覽與分享。`;
  }
}

function openExport() {
  const issues = validatePack(state.pack);
  const errors = issues.filter((x) => x.severity === Severity.ERROR);
  showError($('export-error'), errors.length
    ? `卡包目前有 ${errors.length} 個錯誤，遊戲可能無法匯入。建議先修正後再匯出。`
    : null);
  const style = getPreferredStyle();
  for (const radio of document.querySelectorAll('input[name="export-style"]')) {
    radio.checked = radio.value === style;
  }
  updateExportText();
  $('dlg-export').showModal();
}

async function copyExport() {
  const text = $('export-text').value;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = $('export-text');
    ta.focus();
    ta.select();
    if (!document.execCommand?.('copy')) {
      toast('無法自動複製，請手動複製文字框中的內容');
      return;
    }
  }
  toast('已複製到剪貼簿，可以到遊戲中匯入了');
}

function triggerBlobDownload(content, mimeType, fileName) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadExport(ext = 'json') {
  const mime = ext === 'txt' ? 'text/plain;charset=utf-8' : 'application/json;charset=utf-8';
  triggerBlobDownload($('export-text').value, mime, `${safeFilename(state.pack.label)}.${ext}`);
}

async function downloadExportChunks(ext = 'txt') {
  const style = currentExportStyle();
  const chunks = splitPack(state.pack);
  const mime = ext === 'txt' ? 'text/plain;charset=utf-8' : 'application/json;charset=utf-8';
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    triggerBlobDownload(serializePack(c.pack, { style }), mime, `${safeFilename(c.label)}.${ext}`);
    if (chunks.length > 1) await new Promise((r) => setTimeout(r, 80));
  }
  toast(`已匯出 ${chunks.length} 個分包檔案（.${ext}）`);
}

function downloadExportHtml() {
  const html = packToHtmlPreview(state.pack, {
    workshopRefs: getWorkshopRefs(state.entry.origin),
  });
  triggerBlobDownload(html, 'text/html;charset=utf-8', `${safeFilename(state.pack.label)}.html`);
  toast('已匯出 HTML 卡牌庫預覽檔案');
}

/* ------------------------------------------------------------------ */
/* 合併卡包                                                            */
/* ------------------------------------------------------------------ */

function checkedMergeIds() {
  return [...$('merge-list').querySelectorAll('input:checked')].map((i) => i.value);
}

function openMerge() {
  const activeId = state.entry.id;
  const activeMode = normalizePackMode(state.pack.mode);
  const candidates = state.library.entries.filter((e) => normalizePackMode(e.pack.mode) === activeMode);
  $('merge-list').replaceChildren(...candidates.map((entry) => el('li', {},
    el('label', {},
      el('input', { type: 'checkbox', value: entry.id, checked: entry.id === activeId }),
      el('span', { textContent: packDisplayName(entry.pack) }),
      el('span', { class: 'sub', textContent: `[${packModeShortLabel(activeMode)}] ${packCountsText(entry.pack)}` }),
    ),
  )));
  $('merge-label').value = '';
  $('merge-remove').checked = false;
  showError($('merge-error'), null);
  updateMergePreview();
  $('dlg-merge').showModal();
}

function updateMergePreview() {
  const ids = checkedMergeIds();
  const packs = ids.map((id) => getEntry(state.library, id).pack);
  showError($('merge-error'), null);
  $('merge-confirm').disabled = packs.length < 2;
  if (packs.length < 2) {
    $('merge-label').placeholder = '';
    $('merge-preview').textContent = `已選擇 ${packs.length} 個同模式卡包，請至少選擇兩個。`;
    return;
  }
  const { pack, stats } = mergePacks(packs);
  $('merge-label').placeholder = pack.label || '合併的卡包';
  if (isMediaPack(pack)) {
    const dup = (stats.duplicateImageQuestions ?? 0) + (stats.duplicateImageAnswers ?? 0);
    $('merge-preview').textContent =
      `合併 ${packs.length} 個${packModeShortLabel(pack.mode)}卡包 → ${stats.imageQuestions} 張情境卡、${stats.imageAnswers} 張圖片卡` +
      (dup ? `（剔除 ${stats.duplicateImageQuestions} 張重複情境、${stats.duplicateImageAnswers} 張重複圖片）` : '（沒有重複項目）');
  } else {
    const dup = stats.duplicateQuestions + stats.duplicateAnswers;
    $('merge-preview').textContent =
      `合併 ${packs.length} 個經典卡包 → ${stats.questions} 個題目、${stats.answers} 個答案` +
      (dup ? `（剔除 ${stats.duplicateQuestions} 個重複題目、${stats.duplicateAnswers} 個重複答案）` : '（沒有重複項目）');
  }
}

async function confirmMerge() {
  const ids = checkedMergeIds();
  if (ids.length < 2) return showError($('merge-error'), '請至少選擇兩個卡包');
  const removeSources = $('merge-remove').checked;
  if (removeSources && !await appConfirm(
    `合併後會刪除 ${ids.length} 個原本的卡包，確定要繼續嗎？`,
    { title: '⚠ 確認合併並刪除原卡包', confirmText: '確認合併', danger: true },
  )) return;
  const label = $('merge-label').value.trim() || $('merge-label').placeholder;
  change(`合併 ${ids.length} 個卡包為「${label}」`);
  const { entry, stats } = mergeEntries(state.library, ids, { label, removeSources });
  $('dlg-merge').close();
  resetFilters();
  renderAll();
  saveNow();
  toast(`已合併為「${packDisplayName(entry.pack)}」：${packCountsText(entry.pack)}`,
    undoAction(currentHistoryId()));
}

/* ------------------------------------------------------------------ */
/* 比較卡包（diff）                                                    */
/* ------------------------------------------------------------------ */

const DIFF_CONTEXT = 3;
const DIFF_SIGN = { [DiffOp.SAME]: '', [DiffOp.REMOVED]: '−', [DiffOp.ADDED]: '＋' };
const DIFF_OP_LABEL = { [DiffOp.SAME]: '相同', [DiffOp.REMOVED]: '刪除', [DiffOp.ADDED]: '新增' };

function diffEntries() {
  return [getEntry(state.library, $('diff-a').value), getEntry(state.library, $('diff-b').value)];
}

function diffOptions() {
  return { ignoreOrder: $('diff-ignore-order').checked };
}

function openDiff() {
  const { entries } = state.library;
  if (entries.length < 2) return;
  const options = entries.map((e) => el('option', {
    value: e.id,
    textContent: `${packDisplayName(e.pack)}（[${packModeShortLabel(e.pack.mode)}] ${packCountsText(e.pack)}）`,
  }));
  $('diff-a').replaceChildren(...options);
  $('diff-b').replaceChildren(...options.map((o) => o.cloneNode(true)));
  const activeId = state.entry.id;
  $('diff-a').value = activeId;
  $('diff-b').value = entries.find((e) => e.id !== activeId).id;
  renderDiff();
  $('dlg-diff').showModal();
}

function swapDiff() {
  const a = $('diff-a').value;
  $('diff-a').value = $('diff-b').value;
  $('diff-b').value = a;
  renderDiff();
}

function diffLine(o, toText) {
  return el('li', { class: `diff-line ${o.op}` },
    el('span', { class: 'no', textContent: o.indexA === null ? '' : o.indexA + 1, title: 'A 中的位置' }),
    el('span', { class: 'no', textContent: o.indexB === null ? '' : o.indexB + 1, title: 'B 中的位置' }),
    el('span', { class: 'sign', textContent: DIFF_SIGN[o.op], title: DIFF_OP_LABEL[o.op] }),
    el('span', { class: 'text', textContent: toText(o.item) }),
  );
}

function diffGap(count) {
  return el('li', { class: 'diff-line gap', textContent: `⋯ ${count} 個相同的項目 ⋯` });
}

/** 依選項產生要顯示的行：完整、只有變更（忽略順序時），或變更前後各 DIFF_CONTEXT 個相同項目 */
function diffSectionLines(d, toText) {
  const full = $('diff-full').checked;
  if (full) return d.ops.map((o) => diffLine(o, toText));
  if (diffOptions().ignoreOrder) {
    const lines = d.ops.filter((o) => o.op !== DiffOp.SAME).map((o) => diffLine(o, toText));
    return d.same ? [...lines, diffGap(d.same)] : lines;
  }
  const lines = [];
  let shown = 0;
  for (const h of diffHunks(d.ops, DIFF_CONTEXT)) {
    const from = d.ops.indexOf(h.ops[0]);
    if (from > shown) lines.push(diffGap(from - shown));
    lines.push(...h.ops.map((o) => diffLine(o, toText)));
    shown = from + h.ops.length;
  }
  if (shown < d.ops.length) lines.push(diffGap(d.ops.length - shown));
  return lines;
}

function renderDiff() {
  const [ea, eb] = diffEntries();
  const result = $('diff-result');
  if (!ea || !eb) return;
  if (ea.id === eb.id) {
    $('diff-summary').textContent = 'A 與 B 是同一個卡包，請選擇兩個不同的卡包。';
    result.replaceChildren();
    $('diff-copy').disabled = true;
    return;
  }
  $('diff-copy').disabled = false;
  const diff = diffPacks(ea.pack, eb.pack, diffOptions());
  const sections = [];

  if (diff.fields.length) {
    const names = { label: '卡包名稱', mode: '類型' };
    sections.push(el('section', { class: 'diff-section' },
      el('h3', { textContent: '卡包資訊' }),
      el('dl', { class: 'diff-fields' }, ...diff.fields.flatMap((f) => [
        el('dt', { textContent: names[f.field] ?? f.field }),
        el('dd', {},
          el('span', { class: 'diff-sign removed', textContent: '− ' }), String(f.a ?? ''),
          el('br'),
          el('span', { class: 'diff-sign added', textContent: '＋ ' }), String(f.b ?? ''),
        ),
      ])),
    ));
  }
  for (const [title, d, toText] of [
    ['題目', diff.questions, questionToText],
    ['答案', diff.answers, String],
    ['情境卡', diff.imageQuestions, String],
    ['圖片卡', diff.imageAnswers, (c) => String(c?.url ?? c)],
  ]) {
    if (!d || !d.ops.length) continue;
    const changed = d.added + d.removed > 0;
    sections.push(el('section', { class: 'diff-section' },
      el('h3', {},
        title,
        el('span', { class: 'count', textContent: changed ? `−${d.removed} ＋${d.added}・${d.same} 個相同` : `${d.same} 個，完全相同` }),
      ),
      ...(changed || $('diff-full').checked ? [el('ol', { class: 'diff-lines' }, ...diffSectionLines(d, toText))] : []),
    ));
  }
  result.replaceChildren(...sections);

  const q = diff.questions;
  const a = diff.answers;
  const iq = diff.imageQuestions ?? { added: 0, removed: 0 };
  const ia = diff.imageAnswers ?? { added: 0, removed: 0 };
  if (diff.identical) {
    $('diff-summary').textContent = '兩個卡包的內容相同。';
  } else {
    const parts = [];
    if (q.added || q.removed || a.added || a.removed) parts.push(`題目 −${q.removed} ＋${q.added}、答案 −${a.removed} ＋${a.added}`);
    if (iq.added || iq.removed || ia.added || ia.removed) parts.push(`情境卡 −${iq.removed} ＋${iq.added}、圖片卡 −${ia.removed} ＋${ia.added}`);
    if (diff.fields.length) parts.push('卡包資訊不同');
    $('diff-summary').textContent = `從 A 到 B：${parts.join('，')}。`;
  }
}

async function copyDiff() {
  const [ea, eb] = diffEntries();
  if (!ea || !eb || ea.id === eb.id) return;
  const options = diffOptions();
  const text = formatDiff(diffPacks(ea.pack, eb.pack, options), {
    ...options,
    labelA: packDisplayName(ea.pack),
    labelB: packDisplayName(eb.pack),
    context: DIFF_CONTEXT,
  });
  try {
    await navigator.clipboard.writeText(text);
    toast('已複製差異');
  } catch {
    toast('無法複製到剪貼簿');
  }
}

/* ------------------------------------------------------------------ */
/* 從其他卡包匯入（勾選）                                              */
/* ------------------------------------------------------------------ */

function pickSource() {
  return getEntry(state.library, $('pick-source').value)?.pack ?? null;
}

function openPick() {
  const activeMode = normalizePackMode(state.pack.mode);
  const activeIsMedia = isMediaPack(state.pack);
  const others = state.library.entries.filter((e) => e.id !== state.entry.id && normalizePackMode(e.pack.mode) === activeMode);
  if (!others.length) {
    toast(`目前沒有其他「${packModeShortLabel(activeMode)}模式」的卡包可以匯入`);
    return;
  }
  $('pick-target').textContent = packDisplayName(state.pack);
  $('pick-q-legend').textContent = activeIsMedia ? '情境卡' : '題目';
  $('pick-a-legend').textContent = activeIsMedia ? '圖片卡' : '答案';
  $('pick-source').replaceChildren(...others.map((e) => el('option', {
    value: e.id,
    textContent: `${packDisplayName(e.pack)}（${packCountsText(e.pack)}）`,
  })));
  $('pick-filter').value = '';
  renderPickLists();
  $('dlg-pick').showModal();
}

function pickItem(kind, index, text, exists) {
  return el('li', {},
    el('label', { class: exists ? 'exists' : '' },
      el('input', { type: 'checkbox', disabled: exists, dataset: { kind, index } }),
      el('span', { textContent: text }),
      ...(exists ? [el('span', { class: 'tag', textContent: '已存在' })] : []),
    ),
  );
}

function renderPickLists() {
  const source = pickSource();
  const target = state.pack;
  if (!source) return;
  if (isMediaPack(target)) {
    const haveIQ = new Set((target.imageQuestions ?? []).map(imageQuestionKey));
    const haveIA = new Set((target.imageAnswers ?? []).map(imageAnswerKey));
    $('pick-q-list').replaceChildren(...(source.imageQuestions ?? []).map((q, i) =>
      pickItem('imageQuestion', i, q, haveIQ.has(imageQuestionKey(q)))));
    $('pick-a-list').replaceChildren(...(source.imageAnswers ?? []).map((c, i) =>
      pickItem('imageAnswer', i, c?.url ?? '', haveIA.has(imageAnswerKey(c)))));
  } else {
    const haveQ = new Set(target.questions.map(questionKey));
    const haveA = new Set(target.answers.map(answerKey));
    $('pick-q-list').replaceChildren(...source.questions.map((q, i) =>
      pickItem('question', i, questionToText(q), haveQ.has(questionKey(q)))));
    $('pick-a-list').replaceChildren(...source.answers.map((a, i) =>
      pickItem('answer', i, a, haveA.has(answerKey(a)))));
  }
  applyPickFilter();
}

function applyPickFilter() {
  const term = $('pick-filter').value.trim().toLowerCase();
  for (const li of [...$('pick-q-list').children, ...$('pick-a-list').children]) {
    li.hidden = term !== '' && !li.textContent.toLowerCase().includes(term);
  }
  updatePickSummary();
}

/** 可勾選（未停用且未被篩選隱藏）的核取方塊 */
function pickBoxes(listId, { visibleOnly = true } = {}) {
  return [...$(listId).querySelectorAll('input')].filter((i) =>
    !i.disabled && (!visibleOnly || !i.closest('li').hidden));
}

function updatePickSummary() {
  for (const [list, all, count] of [['pick-q-list', 'pick-q-all', 'pick-q-count'], ['pick-a-list', 'pick-a-all', 'pick-a-count']]) {
    const boxes = pickBoxes(list);
    const checked = boxes.filter((b) => b.checked).length;
    $(all).checked = boxes.length > 0 && checked === boxes.length;
    $(all).indeterminate = checked > 0 && checked < boxes.length;
    $(all).disabled = boxes.length === 0;
    $(count).textContent = `（${checked}／${boxes.length}）`;
  }
  const q = pickBoxes('pick-q-list', { visibleOnly: false }).filter((b) => b.checked).length;
  const a = pickBoxes('pick-a-list', { visibleOnly: false }).filter((b) => b.checked).length;
  $('pick-summary').textContent = isMediaPack(state.pack)
    ? `已勾選 ${q} 張情境卡、${a} 張圖片卡`
    : `已勾選 ${q} 個題目、${a} 個答案`;
  $('pick-confirm').disabled = q + a === 0;
}

function confirmPick() {
  const source = pickSource();
  if (!source) return;
  const indexes = (list) => pickBoxes(list, { visibleOnly: false })
    .filter((b) => b.checked)
    .map((b) => Number(b.dataset.index));
  change(`從「${packDisplayName(source)}」匯入項目`);
  let result;
  if (isMediaPack(state.pack)) {
    const imageQuestions = indexes('pick-q-list').map((i) => source.imageQuestions[i]);
    const imageAnswers = indexes('pick-a-list').map((i) => source.imageAnswers[i]);
    result = addItemsToPack(state.pack, { imageQuestions, imageAnswers });
    $('dlg-pick').close();
    renderImageQuestions();
    renderImageAnswers();
    refresh();
    const skipped = result.skippedImageQuestions + result.skippedImageAnswers;
    toast(`已匯入 ${result.imageQuestions} 張情境卡、${result.imageAnswers} 張圖片卡${skipped ? `（略過 ${skipped} 個重複項目）` : ''}`,
      undoAction(currentHistoryId()));
  } else {
    const questions = indexes('pick-q-list').map((i) => source.questions[i]);
    const answers = indexes('pick-a-list').map((i) => source.answers[i]);
    result = addItemsToPack(state.pack, { questions, answers });
    $('dlg-pick').close();
    renderQuestions();
    renderAnswers();
    refresh();
    const skipped = result.skippedQuestions + result.skippedAnswers;
    toast(`已匯入 ${result.questions} 個題目、${result.answers} 個答案${skipped ? `（略過 ${skipped} 個重複項目）` : ''}`,
      undoAction(currentHistoryId()));
  }
}

/* ------------------------------------------------------------------ */
/* 遊戲設定檔                                                          */
/* ------------------------------------------------------------------ */

/** 指定卡包在設定檔中對應到的所有欄位（跨經典／簡報／動圖） */
function slotRefsOf(entryId) {
  if (!state.settings?.slotsByMode) return [];
  const refs = [];
  for (const mode of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    const list = state.settings.slotsByMode[mode] ?? [];
    list.forEach((slot, i) => {
      if (slot.entryId === entryId) refs.push({ mode, index: i, label: SHELF_SPECS[mode].label });
    });
  }
  return refs;
}

function slotNumbersOf(entryId) {
  return slotRefsOf(entryId).map((r) => r.index + 1);
}

function slotLabelsOf(entryId) {
  return slotRefsOf(entryId).map((r) => `設定檔${r.label}欄位 ${r.index + 1}`);
}

function normalizeSlotsByMode(doc, rawSlotsByMode, legacySlots = null) {
  const out = {};
  for (const mode of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    const shelf = doc.shelves?.[mode];
    if (!shelf?.present) {
      out[mode] = [];
      continue;
    }
    const src = rawSlotsByMode?.[mode] ?? (mode === PACK_MODE.GENERAL ? legacySlots : null);
    out[mode] = shelf.pages.map((_, i) => {
      const s = src?.[i];
      return {
        entryId: typeof s?.entryId === 'string' ? s.entryId : null,
        enabled: s ? Boolean(s.enabled) : shelf.selected.includes(i),
      };
    });
  }
  return out;
}

function saveSettingsState() {
  if (!storage.available) return;
  try {
    if (!state.settings) {
      storage.removeItem(STORAGE_SETTINGS);
      return;
    }
    const { doc, fileName, filePath, mtimeMs, slotsByMode, communityByMode } = state.settings;
    storage.setItem(STORAGE_SETTINGS, JSON.stringify({
      version: 3,
      text: doc.text,
      fileName,
      filePath,
      mtimeMs,
      slots: slotsByMode[PACK_MODE.GENERAL] ?? [],
      slotsByMode,
      communityByMode: normalizeCommunityByMode(doc, communityByMode),
    }));
  } catch (err) {
    saveError = `無法儲存設定檔：${err.message}`;
    setSaveStatus('error');
  }
}

function loadSettingsState() {
  const raw = storage.getItem(STORAGE_SETTINGS);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    const doc = parseSettings(saved.text);
    const slotsByMode = normalizeSlotsByMode(doc, saved.slotsByMode, saved.slots);
    const communityByMode = normalizeCommunityByMode(doc, saved.communityByMode);
    const filePath = typeof saved.filePath === 'string' ? saved.filePath : null;
    const mtimeMs = filePath && typeof saved.mtimeMs === 'number' ? saved.mtimeMs : null;
    return {
      doc,
      fileName: saved.fileName || 'settings.json',
      filePath,
      mtimeMs,
      slots: slotsByMode[PACK_MODE.GENERAL],
      slotsByMode,
      communityByMode,
    };
  } catch {
    return null;
  }
}

function openSettings() {
  showError($('settings-load-error'), null);
  $('settings-text').value = '';
  if (state.settings) {
    const activeMode = normalizePackMode(state.pack.mode);
    if (state.settings.doc.shelves?.[activeMode]?.present) {
      state.settingsMode = activeMode;
    } else if (!state.settings.doc.shelves?.[state.settingsMode]?.present) {
      state.settingsMode = PACK_MODE.GENERAL;
    }
  }
  renderSettings();
  if (state.settings) {
    const style = state.settings.doc.inputStyle === InputStyle.ESCAPED ? OutputStyle.ESCAPED : OutputStyle.RAW;
    for (const radio of document.querySelectorAll('input[name="settings-style"]')) radio.checked = radio.value === style;
  }
  if (!$('dlg-settings').open) $('dlg-settings').showModal();
}

/** 讀取設定檔文字，將其中的經典／簡報／動圖卡包加入卡包庫 */
async function loadSettingsText(text, fileName, { open = true, errorNode = null, filePath = null, mtimeMs = null, confirmMessage = null } = {}) {
  let doc;
  try {
    doc = parseSettings(text);
  } catch (err) {
    const message = err instanceof CardPackError ? err.message : `無法開啟設定檔：${err.message}`;
    if (errorNode) return showError(errorNode, message), false;
    if (!$('dlg-settings').open) openSettings();
    showError($('settings-load-error'), message);
    return false;
  }
  if (state.settings && !await appConfirm(
    confirmMessage ?? '已經有開啟中的設定檔，要改為開啟新的設定檔嗎？\n（卡包列表中的卡包會保留）',
    { title: '切換遊戲設定檔', confirmText: '確認開啟' },
  )) return false;

  change(`開啟設定檔「${fileName}」`);
  dropPristinePlaceholder();
  const { slots, slotsByMode, added, reused } = linkSettingsToLibrary(state.library, doc, { fileName });
  if (!getActiveEntry(state.library) || !getEntry(state.library, state.library.activeId)) {
    const firstEntryId = [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]
      .flatMap((m) => slotsByMode[m] ?? [])
      .find((x) => x.entryId)?.entryId ?? null;
    state.library.activeId = firstEntryId;
  }
  state.settings = {
    doc,
    fileName,
    filePath,
    mtimeMs: filePath ? mtimeMs : null,
    slots,
    slotsByMode,
    communityByMode: normalizeCommunityByMode(doc),
  };
  saveSettingsState();
  resetFilters();
  renderAll();
  saveNow();
  const summaryParts = [];
  for (const mode of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    const s = doc.shelves?.[mode];
    if (!s?.present) continue;
    const filled = s.pages.filter((p) => !isEmptyPage(p)).length;
    summaryParts.push(`${SHELF_SPECS[mode].label} ${filled}/${s.pages.length}`);
  }
  const lines = [
    `已開啟設定檔「${fileName}」（${summaryParts.join('、')} 個有內容欄位）。` +
    (added ? `新增 ${added} 個卡包到列表` : '') +
    (added && reused ? '，' : '') +
    (reused ? `${reused} 個與列表中現有的卡包相同，直接沿用` : '') + '。',
  ];
  notice(lines);
  if (open) openSettings();
  return true;
}

async function unloadSettings() {
  if (!await appConfirm(
    '確定要關閉設定檔嗎？卡包列表中的卡包會保留，但欄位對應會被清除。',
    { title: '關閉遊戲設定檔', confirmText: '確認關閉' },
  )) return;
  state.settings = null;
  saveSettingsState();
  renderAll();
  renderSettings();
}

function slotIssues(slot, index, resolved, mode) {
  const msgs = [];
  if (resolved.missing.includes(index)) {
    msgs.push({ level: 'warning', text: '對應的卡包已從列表刪除，將保留設定檔原本的內容。' });
  }
  if (resolved.emptyEnabled.includes(index)) {
    msgs.push({ level: 'warning', text: '欄位是空的，即使勾選啟用也不會寫入啟用清單。' });
  }
  const entry = slot.entryId ? getEntry(state.library, slot.entryId) : null;
  if (entry) {
    const errors = validatePack(entry.pack).filter((x) => x.severity === Severity.ERROR).length;
    if (errors) msgs.push({ level: 'error', text: `卡包有 ${errors} 個錯誤，遊戲可能無法使用。` });
    const others = (state.settings.slotsByMode[mode] ?? [])
      .flatMap((s, i) => (s.entryId === entry.id && i !== index ? [i + 1] : []));
    if (others.length) msgs.push({ level: 'warning', text: `與欄位 ${others.join('、')} 使用同一個卡包。` });
  }
  return msgs;
}

function renderSettings() {
  const loaded = Boolean(state.settings);
  $('settings-empty').hidden = loaded;
  $('settings-loaded').hidden = !loaded;
  if (!loaded) return renderDesktopSettings();

  const { doc, fileName, filePath, slotsByMode } = state.settings;
  if (!doc.shelves?.[state.settingsMode]?.present) state.settingsMode = PACK_MODE.GENERAL;
  const mode = state.settingsMode;
  const spec = SHELF_SPECS[mode];
  const slots = slotsByMode[mode] ?? [];
  const allResolved = resolveAllSlots(state.library, doc, slotsByMode);
  const resolved = allResolved[mode] ?? { pages: [], selected: [], missing: [], emptyEnabled: [] };

  $('settings-source').hidden = !(desktop && filePath);
  $('settings-source-path').textContent = filePath ?? '';
  if (desktop) {
    $('settings-download').hidden = true;
    $('settings-replace-hint').hidden = true;
    $('settings-save-hint').hidden = false;
    $('settings-save').hidden = !filePath;
    $('settings-save-as').hidden = false;
    $('settings-save-as').classList.toggle('primary', !filePath);
  }

  for (const m of [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF]) {
    const present = Boolean(doc.shelves?.[m]?.present);
    const filled = (slotsByMode[m] ?? []).filter((s) => Boolean(s.entryId)).length;
    const btn = $('settings-mode-tabs').querySelector(`[data-settings-mode="${m}"]`);
    if (btn) {
      btn.disabled = !present;
      btn.setAttribute('aria-selected', String(m === mode));
      btn.title = present ? '' : `此設定檔不含${SHELF_SPECS[m].label}卡包欄位`;
    }
    $(`settings-count-${m}`).textContent = present ? `${filled}/${doc.shelves[m].pages.length}` : '—';
  }

  $('settings-info').textContent =
    `設定檔「${fileName}」：目前編輯【${spec.label}模式】共 ${slots.length} 個欄位。為每個欄位選擇對應模式的卡包，勾選「啟用」會在遊戲中使用；儲存時所有模式會一併寫入。`;

  const origPages = doc.shelves?.[mode]?.pages ?? [];
  $('slot-list').replaceChildren(...slots.map((slot, i) => {
    const select = el('select', { 'aria-label': `${spec.label}欄位 ${i + 1} 的卡包`, dataset: { slot: i } });
    select.append(el('option', { value: '', textContent: '（空欄位）' }));
    if (resolved.missing.includes(i)) {
      const label = origPages[i]?.label || '未命名';
      select.append(el('option', { value: '__missing__', textContent: `（已刪除，保留原本內容：${label}）` }));
    }
    for (const entry of state.library.entries) {
      if (normalizePackMode(entry.pack.mode) !== mode) continue;
      select.append(el('option', {
        value: entry.id,
        textContent: `${packDisplayName(entry.pack)}（${packCountsText(entry.pack)}）`,
      }));
    }
    select.value = resolved.missing.includes(i) ? '__missing__' : (slot.entryId ?? '');

    const enabled = el('input', { type: 'checkbox', checked: slot.enabled, dataset: { slotEnable: i } });
    const edit = el('button', {
      type: 'button',
      textContent: '編輯',
      disabled: !slot.entryId || resolved.missing.includes(i),
      dataset: { slotEdit: i },
    });
    const issues = slotIssues(slot, i, resolved, mode);
    const level = issues.some((x) => x.level === 'error') ? 'error' : 'warning';
    return el('li', { class: 'slot' },
      el('span', { class: 'slot-no', textContent: `欄位 ${i + 1}` }),
      select,
      el('label', { class: 'inline-check' }, enabled, '啟用'),
      edit,
      el('p', { class: `msg ${level}`, hidden: issues.length === 0, textContent: issues.map((x) => x.text).join(' ') }),
    );
  }));

  const warn = $('settings-warn');
  const currentCommunity = getSettingsCommunity();
  const communityIdsForMode = currentCommunity[mode] ?? [];
  const enabledCount = resolved.selected.length + communityIdsForMode.length;
  warn.hidden = enabledCount > 0;
  warn.textContent = enabledCount ? '' : `目前沒有任何啟用的${spec.label}卡包欄位。`;
  renderCommunitySummary(doc);
}

let workshopAutoloadPromise = null;

function getSettingsCommunity() {
  if (!state.settings) return { general: [], image: [], gif: [] };
  if (!state.settings.communityByMode) {
    state.settings.communityByMode = normalizeCommunityByMode(state.settings.doc);
  }
  return state.settings.communityByMode;
}

function hasUnsavedCommunityChanges() {
  if (!state.settings) return false;
  const orig = normalizeCommunityByMode(state.settings.doc);
  const curr = getSettingsCommunity();
  return [PACK_MODE.GENERAL, PACK_MODE.IMAGE, PACK_MODE.GIF].some((m) => {
    const a = orig[m] ?? [];
    const b = curr[m] ?? [];
    return a.length !== b.length || a.some((id) => !b.includes(id));
  });
}

function setCommunityPackEnabled(mode, fileId, enabled) {
  if (!state.settings) {
    toast('請先開啟遊戲設定檔（settings.json），才能修改工作坊卡包啟用狀態');
    return false;
  }
  const normMode = normalizePackMode(mode);
  const id = String(fileId ?? '').trim();
  if (!/^\d+$/.test(id)) return false;

  const byMode = getSettingsCommunity();
  const list = byMode[normMode] ?? [];
  const exists = list.includes(id);

  if (enabled) {
    if (exists) return true;
    if (list.length >= MAX_COMMUNITY_PER_MODE) {
      toast(`${SHELF_SPECS[normMode].label}模式最多只能同時啟用 ${MAX_COMMUNITY_PER_MODE} 個工作坊卡包（目前已達 ${MAX_COMMUNITY_PER_MODE}/${MAX_COMMUNITY_PER_MODE}），請先停用其他卡包`);
      return false;
    }
    byMode[normMode] = [...list, id];
  } else {
    if (!exists) return true;
    byMode[normMode] = list.filter((x) => x !== id);
  }

  saveSettingsState();
  if ($('dlg-settings').open) renderSettings();
  if ($('dlg-workshop').open) renderWorkshop();
  if ($('dlg-workshop-preview').open) updateWorkshopPreviewToggle();
  return true;
}

function maybeAutoloadWorkshopForSettings() {
  if (!desktop || workshop || !desktopConsent || workshopAutoloadPromise) return;
  workshopAutoloadPromise = desktop.findWorkshop()
    .then((res) => {
      if (res) {
        setWorkshop(res);
        if ($('dlg-settings').open && state.settings) renderSettings();
        if ($('dlg-workshop').open) renderWorkshop();
      }
    })
    .catch(() => {})
    .finally(() => { workshopAutoloadPromise = null; });
}

/** 設定檔中各模式啟用的工作坊卡包（支援直接勾選／取消，各模式上限 7 包） */
function renderCommunitySummary(doc) {
  const mode = state.settingsMode;
  const spec = SHELF_SPECS[mode];
  const byMode = getSettingsCommunity();
  const modeIds = byMode[mode] ?? [];
  const gCount = byMode[PACK_MODE.GENERAL].length;
  const iCount = byMode[PACK_MODE.IMAGE].length;
  const fCount = byMode[PACK_MODE.GIF].length;
  const anyEnabled = gCount + iCount + fCount > 0;

  $('settings-community').hidden = !anyEnabled && !desktop && !state.settings;
  $('settings-community-open').hidden = !desktop;
  $('settings-community-title').textContent = `Steam 工作坊卡包（${spec.label}：${modeIds.length}/${MAX_COMMUNITY_PER_MODE}）`;
  $('settings-community-overview').textContent =
    `全部模式：經典 ${gCount}/${MAX_COMMUNITY_PER_MODE} ・ 簡報 ${iCount}/${MAX_COMMUNITY_PER_MODE} ・ 動圖 ${fCount}/${MAX_COMMUNITY_PER_MODE}`;

  if (desktop && !workshop && desktopConsent) maybeAutoloadWorkshopForSettings();

  const notes = [];
  if (doc.community?.legacyMismatch) {
    notes.push('偵測到舊版欄位 selectedCommunityFileIds 與 selectedCommunityGeneralFileIds 內容不同，儲存時會自動以經典模式清單同步。');
  }
  notes.push(`每個模式最多可同時啟用 ${MAX_COMMUNITY_PER_MODE} 個工作坊卡包；修改後按下「儲存設定檔」或「下載設定檔」才會寫入 settings.json。`);
  if (hasUnsavedCommunityChanges()) {
    notes.push('⚠ 工作坊啟用狀態有尚未儲存的變更。');
  }
  $('settings-community-text').textContent = notes.join(' ');

  const listEl = $('settings-community-list');
  const candidates = new Map();
  for (const id of modeIds) {
    const item = workshop?.items.find((x) => x.fileId === id);
    candidates.set(id, { id, item, title: item?.info.title || '（本機未找到此卡包）', enabled: true, missing: !item });
  }
  if (workshop?.items) {
    for (const item of workshop.items) {
      if (normalizePackMode(item.info.mode) !== mode) continue;
      if (!candidates.has(item.fileId)) {
        candidates.set(item.fileId, {
          id: item.fileId,
          item,
          title: item.info.title || '（未命名）',
          enabled: false,
          missing: false,
        });
      }
    }
  }

  const rows = [...candidates.values()].sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.title.localeCompare(b.title, 'zh-Hant');
  });

  if (!rows.length) {
    listEl.hidden = true;
    listEl.replaceChildren();
    return;
  }

  const isFull = modeIds.length >= MAX_COMMUNITY_PER_MODE;
  listEl.replaceChildren(...rows.map((row) => {
    const blocked = !row.enabled && isFull;
    const cb = el('input', {
      type: 'checkbox',
      checked: row.enabled,
      disabled: blocked,
      dataset: { communityToggle: row.id, communityMode: mode },
    });
    const metaText = row.missing ? '未找到' : (row.item?.info.isMedia ? `${row.item.info.imageQuestions}情・${row.item.info.imageAnswers}圖` : `${row.item?.info.questions ?? 0}題・${row.item?.info.answers ?? 0}答`);
    const label = el('label', {
      class: `community-toggle-item${row.enabled ? ' is-enabled' : ''}${blocked ? ' is-disabled' : ''}`,
      title: blocked ? `${spec.label}模式已達 ${MAX_COMMUNITY_PER_MODE} 包上限，請先取消勾選其他卡包` : row.title,
    },
      cb,
      el('span', { class: 'community-toggle-label', textContent: row.title }),
      el('span', { class: 'community-toggle-meta', textContent: metaText }),
    );
    return el('li', {}, label);
  }));
  listEl.hidden = false;
}

function onSlotChange(e) {
  const t = e.target;
  if (!state.settings) return;
  const list = state.settings.slotsByMode[state.settingsMode];
  if (!list) return;
  if (t.dataset.slot !== undefined) {
    if (t.value === '__missing__') return;
    const slot = list[Number(t.dataset.slot)];
    slot.entryId = t.value || null;
    if (slot.entryId && !slot.enabled) slot.enabled = true;
  } else if (t.dataset.slotEnable !== undefined) {
    list[Number(t.dataset.slotEnable)].enabled = t.checked;
  } else {
    return;
  }
  saveSettingsState();
  renderSettings();
  renderPackList();
}

function onSlotEdit(e) {
  const btn = e.target.closest('[data-slot-edit]');
  if (!btn || !state.settings) return;
  const list = state.settings.slotsByMode[state.settingsMode];
  const slot = list?.[Number(btn.dataset.slotEdit)];
  if (!slot?.entryId || !getEntry(state.library, slot.entryId)) return;
  $('dlg-settings').close();
  if (slot.entryId !== state.entry.id) switchPack(slot.entryId);
}

function settingsOutput() {
  const { doc, slotsByMode } = state.settings;
  const resolved = resolveAllSlots(state.library, doc, slotsByMode);
  const shelves = {};
  for (const [mode, r] of Object.entries(resolved)) {
    shelves[mode] = { pages: r.pages, selected: r.selected };
  }
  const style = document.querySelector('input[name="settings-style"]:checked')?.value;
  return buildSettings(doc, { shelves, community: getSettingsCommunity(), style });
}

function settingsHasErrors() {
  const { slotsByMode } = state.settings;
  return Object.values(slotsByMode).flat().some((slot) => {
    const entry = slot.entryId ? getEntry(state.library, slot.entryId) : null;
    return entry && validatePack(entry.pack).some((x) => x.severity === Severity.ERROR);
  });
}

async function confirmSettingsErrors() {
  return !settingsHasErrors() ||
    await appConfirm(
      '有卡包含有錯誤，遊戲可能無法正確讀取設定檔。仍要繼續嗎？',
      { title: '⚠ 卡包含有錯誤', confirmText: '仍要繼續', danger: true },
    );
}

async function downloadSettings() {
  if (!state.settings || !await confirmSettingsErrors()) return;
  let text;
  try {
    text = settingsOutput();
  } catch (err) {
    toast(`無法產生設定檔：${err.message}`);
    return;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: state.settings.fileName || 'settings.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已下載設定檔，請關閉遊戲後再替換原本的設定檔（遊戲執行中會覆蓋設定檔，且要重開遊戲才會讀取新檔）');
}

async function copySettings() {
  if (!state.settings || !await confirmSettingsErrors()) return;
  try {
    await navigator.clipboard.writeText(settingsOutput());
    toast('已複製設定檔內容');
  } catch {
    toast('無法複製到剪貼簿，請改用「下載設定檔」');
  }
}

async function loadSettingsFile(file) {
  if (!file) return;
  try {
    await loadSettingsText(await file.text(), file.name);
  } catch (err) {
    showError($('settings-load-error'), `無法讀取檔案：${err.message}`);
  }
}

/* ------------------------------------------------------------------ */
/* 匯出多個卡包                                                        */
/* ------------------------------------------------------------------ */

function packErrorCount(pack) {
  return validatePack(pack).filter((x) => x.severity === Severity.ERROR).length;
}

function multiBoxes() {
  return [...$('multi-list').querySelectorAll('input[type="checkbox"]')];
}

function multiEntries() {
  return multiBoxes().filter((b) => b.checked).map((b) => getEntry(state.library, b.value)).filter(Boolean);
}

function multiMode() {
  return document.querySelector('input[name="multi-mode"]:checked')?.value ?? 'merge';
}

function multiStyle() {
  return document.querySelector('input[name="multi-style"]:checked')?.value ?? OutputStyle.ESCAPED;
}

/** 依匯出方式設定預設的輸出格式：合併沿用偏好，設定檔沿用原檔格式 */
function setMultiDefaultStyle() {
  let style = getPreferredStyle();
  if (multiMode() === 'settings' && state.settings) {
    style = state.settings.doc.inputStyle === InputStyle.ESCAPED ? OutputStyle.ESCAPED : OutputStyle.RAW;
  }
  for (const radio of document.querySelectorAll('input[name="multi-style"]')) radio.checked = radio.value === style;
}

function renderMultiList(checkedIds = null) {
  const activeMode = normalizePackMode(state.pack.mode);
  $('multi-list').replaceChildren(...state.library.entries.map((entry) => {
    const errors = packErrorCount(entry.pack);
    const mode = normalizePackMode(entry.pack.mode);
    const checked = checkedIds ? checkedIds.has(entry.id) : (packHasContent(entry.pack) && mode === activeMode);
    return el('li', {},
      el('label', {},
        el('input', { type: 'checkbox', value: entry.id, checked }),
        el('span', { textContent: packDisplayName(entry.pack) }),
        el('span', { class: 'sub' },
          `[${packModeShortLabel(mode)}] ${packCountsText(entry.pack)}`,
          ...(errors ? [' ・', el('span', { class: 'err', textContent: `${errors} 個錯誤` })] : []),
        ),
      ),
    );
  }));
}

function openMultiExport() {
  renderMultiList();
  $('multi-label').value = '';
  setMultiDefaultStyle();
  updateMulti();
  $('dlg-multi').showModal();
}

/** 合併匯出的結果 */
function multiMergeResult(entries) {
  const { pack, stats } = mergePacks(entries.map((e) => e.pack));
  const placeholder = pack.label || '合併的卡包';
  pack.label = $('multi-label').value.trim() || placeholder;
  return { pack, stats, placeholder };
}

/** 放入設定檔的結果（依勾選卡包的模式放入對應欄位） */
function multiAssignResult(entries, targetMode) {
  const mode = document.querySelector('input[name="multi-assign"]:checked')?.value ?? AssignMode.REPLACE;
  const baseSlots = state.settings.slotsByMode[targetMode] ?? [];
  return assignPacksToSlots(baseSlots, entries.map((e) => e.id), {
    mode,
    enable: $('multi-enable').checked,
  });
}

function slotLabel(slot, index, targetMode = PACK_MODE.GENERAL) {
  if (!slot.entryId) return null;
  const entry = getEntry(state.library, slot.entryId);
  if (entry) return packDisplayName(entry.pack);
  return `（已刪除，保留原本內容：${state.settings.doc.shelves?.[targetMode]?.pages[index]?.label || '未命名'}）`;
}

function updateMulti() {
  const boxes = multiBoxes();
  const entries = multiEntries();
  const all = $('multi-all');
  all.checked = entries.length > 0 && entries.length === boxes.length;
  all.indeterminate = entries.length > 0 && entries.length < boxes.length;
  $('multi-count').textContent = `（已選 ${entries.length} / ${boxes.length}）`;

  const mode = multiMode();
  $('multi-merge').hidden = mode !== 'merge';
  $('multi-settings').hidden = mode !== 'settings';
  showError($('multi-error'), null);

  let ready = entries.length > 0;
  let warning = null;
  const errorPacks = entries.filter((e) => packErrorCount(e.pack) > 0).length;
  if (errorPacks) warning = `有 ${errorPacks} 個勾選的卡包含有錯誤，遊戲可能無法使用。`;

  if (mode === 'merge') {
    $('multi-style-group').hidden = false;
    const modes = new Set(entries.map((e) => normalizePackMode(e.pack.mode)));
    if (!entries.length) {
      $('multi-merge-preview').textContent = '請至少勾選一個卡包。';
      $('multi-text').value = '';
      $('multi-label').placeholder = '';
    } else if (modes.size > 1) {
      ready = false;
      $('multi-merge-preview').textContent = '⚠ 無法同時合併不同模式（經典／簡報／動圖）的卡包。';
      $('multi-text').value = '';
      warning = '不同模式（經典／簡報／動圖）的卡包不能合併在一起，請只勾選同一種模式。';
    } else {
      const { pack, stats, placeholder } = multiMergeResult(entries);
      $('multi-label').placeholder = placeholder;
      if (isMediaPack(pack)) {
        const dup = (stats.duplicateImageQuestions ?? 0) + (stats.duplicateImageAnswers ?? 0);
        $('multi-merge-preview').textContent =
          `${entries.length} 個${packModeShortLabel(pack.mode)}卡包 → ${stats.imageQuestions} 張情境卡、${stats.imageAnswers} 張圖片卡` +
          (dup ? `（剔除 ${stats.duplicateImageQuestions} 張重複情境、${stats.duplicateImageAnswers} 張重複圖片）` : '（沒有重複項目）');
      } else {
        const dup = stats.duplicateQuestions + stats.duplicateAnswers;
        $('multi-merge-preview').textContent =
          `${entries.length} 個經典卡包 → ${stats.questions} 個題目、${stats.answers} 個答案` +
          (dup ? `（剔除 ${stats.duplicateQuestions} 個重複題目、${stats.duplicateAnswers} 個重複答案）` : '（沒有重複項目）');
      }
      $('multi-text').value = serializePack(pack, { style: multiStyle() });
      if (packErrorCount(pack)) warning = '合併後的卡包含有錯誤，遊戲可能無法匯入。';
    }
  } else {
    const loaded = Boolean(state.settings);
    $('multi-settings-none').hidden = loaded;
    $('multi-settings-loaded').hidden = !loaded;
    $('multi-style-group').hidden = !loaded;
    const modes = new Set(entries.map((e) => normalizePackMode(e.pack.mode)));
    const targetMode = modes.size === 1 ? [...modes][0] : null;
    if (!loaded) {
      ready = false;
    } else if (modes.size > 1) {
      ready = false;
      warning = '一次放入設定檔只能選擇同一模式（經典／簡報／動圖）的卡包，請分開操作。';
      $('multi-settings-info').textContent = '';
      $('multi-slot-preview').replaceChildren();
    } else if (targetMode && !state.settings.doc.shelves?.[targetMode]?.present) {
      ready = false;
      warning = `此設定檔不包含「${SHELF_SPECS[targetMode].label}模式」卡包欄位，請先在遊戲中開啟最新版以產生該欄位。`;
      $('multi-settings-info').textContent = '';
      $('multi-slot-preview').replaceChildren();
    } else if (targetMode) {
      const { doc, fileName, slotsByMode } = state.settings;
      const spec = SHELF_SPECS[targetMode];
      const slots = slotsByMode[targetMode] ?? [];
      const r = multiAssignResult(entries, targetMode);
      $('multi-settings-info').textContent =
        `設定檔「${fileName}」共有 ${slots.length} 個【${spec.label}模式】欄位。下載或儲存時，欄位對應會一併更新到「遊戲設定檔」。` +
        (r.skipped.length ? `已有 ${r.skipped.length} 個勾選的卡包在欄位中，不會重複放入。` : '');
      $('multi-slot-preview').replaceChildren(...r.slots.map((slot, i) => {
        const before = slots[i] ?? { entryId: null, enabled: false };
        const changed = before.entryId !== slot.entryId || before.enabled !== slot.enabled;
        const name = slotLabel(slot, i, targetMode);
        return el('li', {},
          el('span', { class: 'slot-no', textContent: `欄位 ${i + 1}` }),
          el('span', { class: name ? (changed ? 'changed' : '') : 'empty', textContent: name ?? '（空欄位）' }),
          el('span', { class: 'state', textContent: (slot.enabled && name ? '啟用' : '未啟用') + (changed ? '・變更' : '') }),
        );
      }));
      if (r.overflow.length) {
        ready = false;
        const assignKind = document.querySelector('input[name="multi-assign"]:checked')?.value ?? AssignMode.REPLACE;
        const free = assignKind === AssignMode.REPLACE ? slots.length : r.placed.length;
        showError($('multi-error'),
          `欄位不足：還有 ${r.overflow.length} 個卡包放不下（可用欄位 ${free} 個）。請減少勾選的卡包` +
          (assignKind === AssignMode.FILL ? '、改用「依序放入欄位 1 起」' : '') + '，或改用「合併成一個卡包」。');
        warning = null;
      }
    }
  }
  if (warning) showError($('multi-error'), warning);
  $('multi-copy').disabled = !ready;
  $('multi-download').disabled = !ready;
  $('multi-download').textContent = desktop && mode === 'settings'
    ? (state.settings?.filePath ? '儲存設定檔' : '另存設定檔…')
    : '下載檔案';
}

/** 產生匯出內容；放入設定檔時會套用新的欄位對應 */
async function multiOutput() {
  const entries = multiEntries();
  if (!entries.length) return null;
  if (multiMode() === 'merge') {
    const { pack } = multiMergeResult(entries);
    return { text: serializePack(pack, { style: multiStyle() }), fileName: `${safeFilename(pack.label)}.json`, kind: 'pack' };
  }
  if (!state.settings) return null;
  const modes = new Set(entries.map((e) => normalizePackMode(e.pack.mode)));
  if (modes.size !== 1) return null;
  const targetMode = [...modes][0];
  if (!state.settings.doc.shelves?.[targetMode]?.present) return null;
  const r = multiAssignResult(entries, targetMode);
  if (r.overflow.length) return null;
  if (entries.some((e) => packErrorCount(e.pack) > 0) &&
      !await appConfirm(
        '有卡包含有錯誤，遊戲可能無法正確讀取設定檔。仍要繼續嗎？',
        { title: '⚠ 卡包含有錯誤', confirmText: '仍要繼續', danger: true },
      )) return null;
  const nextSlotsByMode = { ...state.settings.slotsByMode, [targetMode]: r.slots };
  const resolved = resolveAllSlots(state.library, state.settings.doc, nextSlotsByMode);
  const shelves = {};
  for (const [m, res] of Object.entries(resolved)) {
    shelves[m] = { pages: res.pages, selected: res.selected };
  }
  const text = buildSettings(state.settings.doc, { shelves, community: getSettingsCommunity(), style: multiStyle() });
  state.settings.slotsByMode = nextSlotsByMode;
  state.settings.slots = nextSlotsByMode[PACK_MODE.GENERAL];
  saveSettingsState();
  renderPackList();
  updateMulti();
  return { text, fileName: state.settings.fileName || 'settings.json', kind: 'settings' };
}

function downloadText(text, fileName) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function multiRun(action) {
  let out;
  try {
    out = await multiOutput();
  } catch (err) {
    showError($('multi-error'), `無法匯出：${err.message}`);
    return null;
  }
  if (out && multiMode() === 'merge') storage.trySet(STORAGE_STYLE, multiStyle());
  return out && action(out);
}

function downloadMulti() {
  multiRun(async (out) => {
    if (desktop && out.kind === 'settings') {
      const ok = await desktopSave(out.text, { saveAs: !state.settings?.filePath });
      if (ok) $('dlg-multi').close();
      return;
    }
    downloadText(out.text, out.fileName);
    toast(out.kind === 'settings'
      ? '已下載設定檔，請關閉遊戲後再替換原本的設定檔（遊戲執行中會覆蓋設定檔，且要重開遊戲才會讀取新檔）'
      : `已下載「${out.fileName}」`);
  });
}

function copyMulti() {
  multiRun(async (out) => {
    try {
      await navigator.clipboard.writeText(out.text);
      toast(out.kind === 'settings' ? '已複製設定檔內容' : '已複製到剪貼簿，可以到遊戲中匯入了');
    } catch {
      toast('無法複製到剪貼簿，請改用「下載檔案」');
    }
  });
}

async function loadMultiSettingsFile(file) {
  if (!file) return;
  try {
    const ok = await loadSettingsText(await file.text(), file.name, { open: false, errorNode: $('multi-error') });
    if (ok) {
      setMultiDefaultStyle();
      // 設定檔中的卡包剛加入列表，重新繪製勾選清單並保留原本的勾選
      const checked = new Set(multiEntries().map((e) => e.id));
      renderMultiList(checked);
      updateMulti();
    }
  } catch (err) {
    showError($('multi-error'), `無法讀取檔案：${err.message}`);
  }
}

/* ------------------------------------------------------------------ */
/* 桌面版：經使用者同意後從電腦中讀取設定檔                            */
/* ------------------------------------------------------------------ */

/** 桌面版（Electron / Tauri）由橋接層提供；網頁版為 undefined */
const desktop = window.desktop ?? null;
let desktopConsent = false;
let desktopConsentState = 'unset'; // 'unset' | 'allow' | 'once' | 'deny'
let desktopLocations = [];
let consentPromptPromise = null;

function consentStatusText(state) {
  switch (state) {
    case 'allow': return '讀取授權：已永久允許';
    case 'once': return '讀取授權：僅這次允許（重開後會再詢問）';
    case 'deny': return '讀取授權：已拒絕自動讀取（仍可手動選檔或重新授權）';
    default: return '讀取授權：尚未設定';
  }
}

function applyConsentInfo(info) {
  if (!info) return;
  if (typeof info.consent === 'boolean') desktopConsent = info.consent;
  if (typeof info.consentState === 'string') desktopConsentState = info.consentState;
  else desktopConsentState = desktopConsent ? 'allow' : 'unset';
  if (Array.isArray(info.locations)) desktopLocations = info.locations;
  const text = consentStatusText(desktopConsentState);
  const statusEl = $('desktop-consent-status');
  if (statusEl) statusEl.textContent = text;
  const settingsStatusEl = $('app-settings-consent-status');
  if (settingsStatusEl) settingsStatusEl.textContent = text;
  const btn = $('desktop-revoke');
  if (btn) btn.hidden = false;
  for (const pickBtn of document.querySelectorAll('[data-consent-pick]')) {
    const active = pickBtn.dataset.consentPick === desktopConsentState;
    pickBtn.classList.toggle('primary', active);
    pickBtn.setAttribute('aria-pressed', String(active));
  }
}

function renderConsentLocations() {
  const list = $('consent-locations');
  const fallback = $('consent-location-fallback');
  if (!list) return;
  if (!desktopLocations.length) {
    list.hidden = true;
    list.replaceChildren();
    return;
  }
  if (fallback) {
    fallback.replaceChildren(
      ...desktopLocations.flatMap((loc, i) => [
        ...(i > 0 ? ['、'] : []),
        el('code', {}, loc.path),
      ]),
    );
    list.hidden = true;
    list.replaceChildren();
    return;
  }
  list.replaceChildren(
    ...desktopLocations.map((loc) =>
      el('li', {},
        el('span', { class: 'found-text' },
          el('strong', {}, `${loc.label}：`),
          el('code', {}, loc.path),
        ),
      ),
    ),
  );
  list.hidden = false;
}

/**
 * 顯示「隱私權聲明」視窗。
 * - 桌面版：含第 3 區塊與「拒絕 / 僅這次允許 / 允許」三選一按鈕。
 * - 網頁版／行動版：隱藏本機檔案讀取授權區塊，改以確認按鈕關閉。
 * @returns {Promise<'allow'|'once'|'deny'|'ack'|'dismiss'>}
 */
function openPrivacyNotice({ showToast = true, recheck = false } = {}) {
  if (consentPromptPromise) return consentPromptPromise;

  const dlg = $('dlg-consent');
  if (!dlg) return Promise.resolve('dismiss');

  const isDesktop = Boolean(desktop);
  const sectionDesktop = $('consent-section-desktop');
  const allowBtn = $('consent-allow');
  const onceBtn = $('consent-once');
  const denyBtn = $('consent-deny');
  const ackBtn = $('consent-web-ack');

  if (sectionDesktop) sectionDesktop.hidden = !isDesktop;
  allowBtn.hidden = !isDesktop;
  onceBtn.hidden = !isDesktop;
  denyBtn.hidden = !isDesktop;
  ackBtn.hidden = isDesktop;
  ackBtn.textContent = recheck ? '我知道了' : '我已閱讀並同意';

  if (isDesktop) renderConsentLocations();

  consentPromptPromise = new Promise((resolve) => {
    let settled = false;
    const finish = async (decision) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (dlg.open) dlg.close();
      if (decision === 'dismiss') {
        consentPromptPromise = null;
        resolve('dismiss');
        return;
      }
      if (decision === 'ack') {
        storage.trySet(STORAGE_PRIVACY_ACK, '1');
        consentPromptPromise = null;
        resolve('ack');
        return;
      }
      try {
        if (typeof desktop.setConsent === 'function') {
          const res = await desktop.setConsent(decision);
          applyConsentInfo(res);
        } else if (decision === 'deny') {
          await desktop.revokeConsent();
          applyConsentInfo({ consent: false, consentState: 'deny' });
        }
      } catch (err) {
        toast(`無法更新讀取授權：${cleanIpcError(err)}`);
        consentPromptPromise = null;
        resolve('dismiss');
        return;
      }
      if (showToast) {
        if (decision === 'allow') toast('已允許讀取本機遊戲檔案');
        else if (decision === 'once') toast('已設為僅這次允許（下次啟動會再詢問）');
        else if (decision === 'deny') toast('已拒絕自動讀取，仍可隨時手動選檔或變更授權');
      }
      renderDesktopSettings();
      if (decision === 'deny') workshop = null;
      consentPromptPromise = null;
      resolve(decision);
    };

    const onAllow = () => finish('allow');
    const onOnce = () => finish('once');
    const onDeny = () => finish('deny');
    const onAck = () => finish('ack');
    const onCancel = (e) => {
      e.preventDefault();
      finish('dismiss');
    };
    const onClose = () => {
      if (!settled) finish('dismiss');
    };

    const cleanup = () => {
      allowBtn.removeEventListener('click', onAllow);
      onceBtn.removeEventListener('click', onOnce);
      denyBtn.removeEventListener('click', onDeny);
      ackBtn.removeEventListener('click', onAck);
      dlg.removeEventListener('cancel', onCancel);
      dlg.removeEventListener('close', onClose);
    };

    allowBtn.addEventListener('click', onAllow);
    onceBtn.addEventListener('click', onOnce);
    denyBtn.addEventListener('click', onDeny);
    ackBtn.addEventListener('click', onAck);
    dlg.addEventListener('cancel', onCancel);
    dlg.addEventListener('close', onClose);

    if (!dlg.open) dlg.showModal();
  });

  return consentPromptPromise;
}

function requestDesktopConsent({ showToast = true } = {}) {
  if (!desktop) return Promise.resolve('dismiss');
  return openPrivacyNotice({ showToast });
}

async function setDesktopConsentChoice(decision) {
  if (!desktop) return;
  try {
    if (typeof desktop.setConsent === 'function') {
      const res = await desktop.setConsent(decision);
      applyConsentInfo(res);
    } else if (decision === 'deny') {
      await desktop.revokeConsent();
      applyConsentInfo({ consent: false, consentState: 'deny' });
    }
    if (decision === 'allow') toast('已允許讀取本機遊戲檔案');
    else if (decision === 'once') toast('已設為僅這次允許（下次啟動會再詢問）');
    else if (decision === 'deny') {
      workshop = null;
      toast('已拒絕自動讀取，仍可隨時手動選檔或變更授權');
    }
    renderDesktopSettings();
  } catch (err) {
    toast(`無法更新讀取授權：${cleanIpcError(err)}`);
  }
}

async function ensureDesktopConsent() {
  if (!desktop) return false;
  if (desktopConsent) return true;
  const choice = await requestDesktopConsent();
  return choice === 'allow' || choice === 'once';
}

function formatTime(ms) {
  return new Date(ms).toLocaleString('zh-TW', { hour12: false });
}

async function renderDesktopSettings() {
  if (!desktop) return;
  $('desktop-settings').hidden = false;
  try {
    applyConsentInfo(await desktop.info());
  } catch { /* 忽略 */ }
}

async function desktopLoad(read, { confirmMessage } = {}) {
  // 已開啟設定檔時（重新讀取、開啟其他設定檔），錯誤改用提示訊息顯示
  const errorNode = state.settings ? null : $('desktop-error');
  const fail = (message) => (errorNode ? showError(errorNode, message) : toast(message), false);
  if (errorNode) showError(errorNode, null);
  let file;
  try {
    file = await read();
  } catch (err) {
    return fail(`無法讀取設定檔：${cleanIpcError(err)}`);
  }
  if (!file) return false;
  $('desktop-found').hidden = true;
  return await loadSettingsText(file.text, file.name, { filePath: file.path, mtimeMs: file.mtimeMs, errorNode, confirmMessage });
}

/** Electron 會在錯誤訊息前加上 "Error invoking remote method …: Error: " */
function cleanIpcError(err) {
  return String(err?.message ?? err).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
}

async function desktopFind() {
  const errorNode = $('desktop-error');
  const list = $('desktop-found');
  showError(errorNode, null);
  list.hidden = true;
  if (!await ensureDesktopConsent()) {
    showError(errorNode, '未授權自動讀取本機遊戲檔案。你可以點擊「變更讀取授權…」重新設定，或按「自行選擇檔案…」手動指定。');
    return;
  }
  let result;
  try {
    result = await desktop.findSettings();
  } catch (err) {
    showError(errorNode, `搜尋設定檔時發生錯誤：${cleanIpcError(err)}`);
    return;
  }
  renderDesktopSettings();
  if (!result.consent) {
    showError(errorNode, '未授權自動讀取本機遊戲檔案。你可以點擊「變更讀取授權…」重新設定，或按「自行選擇檔案…」手動指定。');
    return;
  }
  const { files } = result;
  if (!files.length) {
    showError(errorNode, '找不到遊戲的設定檔。請確認遊戲至少啟動過一次，或按「自行選擇檔案…」手動指定。');
    return;
  }
  if (files.length === 1) {
    await desktopLoad(() => desktop.readSettings(files[0].path));
    return;
  }
  list.replaceChildren(
    el('li', { class: 'hint' }, `找到 ${files.length} 個設定檔（由新到舊），請選擇要讀取哪一個：`),
    ...files.map((f) => {
      const btn = el('button', { type: 'button', textContent: '讀取' });
      btn.addEventListener('click', () => desktopLoad(() => desktop.readSettings(f.path)));
      return el('li', {},
        el('span', { class: 'found-text' },
          el('strong', {}, f.label), `・修改於 ${formatTime(f.mtimeMs)}`, el('br'), el('code', {}, f.path)),
        btn);
    }),
  );
  list.hidden = false;
}

async function desktopReload() {
  const { filePath } = state.settings ?? {};
  if (!filePath) return;
  // 主程序只允許讀取本次執行中搜尋到或選擇的檔案；重新啟動後需要重新搜尋（未授權時會詢問），
  // 找不到時再請使用者自行選擇
  const ok = await desktopLoad(async () => {
    try {
      return await desktop.readSettings(filePath);
    } catch { /* 尚未取得讀取許可 */ }
    if (!await ensureDesktopConsent()) return null;
    const found = await desktop.findSettings();
    if (found.files.some((f) => f.path === filePath)) return desktop.readSettings(filePath);
    if (found.consent) toast('原本的位置找不到設定檔，請自行選擇檔案');
    return desktop.chooseSettings(filePath);
  }, { confirmMessage: '要重新讀取設定檔嗎？\n欄位對應會改為檔案目前的內容（卡包列表中的卡包會保留）。' });
  if (ok) toast('已重新讀取設定檔');
}

/* ------------------------------------------------------------------ */
/* 桌面版：Steam 工作坊卡包（只讀）                                    */
/* ------------------------------------------------------------------ */

/** 讀取到的工作坊卡包：{ consent, dirs: [{ label, path }], items: [{ fileId, dir, mtimeMs, data, error, info }] } */
let workshop = null;

function setWorkshop(result) {
  workshop = {
    consent: Boolean(result.consent),
    dirs: result.dirs ?? [],
    items: (result.items ?? [])
      .map((item) => ({ ...item, info: workshopInfo(item.data, item.fileId) }))
      .sort((a, b) => (a.info.title || a.fileId).localeCompare(b.info.title || b.fileId, 'zh-Hant')),
  };
}

async function workshopLoad(request) {
  const errorNode = $('workshop-error');
  showError(errorNode, null);
  $('workshop-status').textContent = '搜尋中…';
  for (const id of ['workshop-refresh', 'workshop-choose']) $(id).disabled = true;
  try {
    const result = await request();
    if (result) setWorkshop(result);
  } catch (err) {
    showError(errorNode, `讀取工作坊卡包時發生錯誤：${cleanIpcError(err)}`);
  } finally {
    for (const id of ['workshop-refresh', 'workshop-choose']) $(id).disabled = false;
  }
  renderDesktopSettings();
  renderWorkshop();
  if ($('dlg-settings').open && state.settings) renderSettings();
}

async function openWorkshop() {
  if ($('dlg-settings').open) $('dlg-settings').close();
  renderWorkshop();
  if (!$('dlg-workshop').open) $('dlg-workshop').showModal();
  if (!workshop) {
    const granted = await ensureDesktopConsent();
    if (granted) workshopLoad(() => desktop.findWorkshop());
    else {
      workshop = { consent: false, dirs: [], items: [] };
      renderWorkshop();
    }
  }
}

/** 產生媒體卡包（圖片／動圖）的內容比對鍵（避免不同卡包在 pageContentKey 上碰撞） */
function imagePackContentKey(pack) {
  return JSON.stringify({
    mode: normalizePackMode(pack.mode),
    label: pack.label ?? '',
    imageQuestions: (pack.imageQuestions ?? []).map(imageQuestionKey),
    imageAnswers: (pack.imageAnswers ?? []).map(imageAnswerKey),
  });
}

/** 我的卡包中從這個工作坊卡包複製來的卡包（依來源記錄），或內容相同的卡包 */
function findWorkshopCopy(item, pack) {
  const byOrigin = state.library.entries.find((e) => e.origin?.type === OriginType.WORKSHOP && e.origin.ref === item.fileId);
  if (byOrigin) return byOrigin;
  if (isMediaPack(pack)) {
    const key = imagePackContentKey(pack);
    return state.library.entries.find((e) => isMediaPack(e.pack) && imagePackContentKey(e.pack) === key) ?? null;
  }
  const key = pageContentKey(packToPage(pack));
  return state.library.entries.find((e) => !isMediaPack(e.pack) && pageContentKey(packToPage(e.pack)) === key) ?? null;
}

function workshopStatusText() {
  const { items, dirs, consent } = workshop;
  if (!dirs.length) {
    return consent
      ? '找不到 Steam 工作坊資料夾。請確認已在 Steam 訂閱卡包並啟動過遊戲，或按「自行選擇資料夾…」手動指定（位於 Steam 遊戲庫的 steamapps/workshop/content/2976890）。'
      : '你沒有允許讀取，因此沒有搜尋任何資料夾。也可以按「自行選擇資料夾…」手動指定工作坊資料夾。';
  }
  if (!items.length) return '找到工作坊資料夾，但其中沒有卡包。';
  let text = `共 ${items.length} 個工作坊卡包。`;
  if (state.settings) {
    const byMode = getSettingsCommunity();
    const g = byMode[PACK_MODE.GENERAL];
    const i = byMode[PACK_MODE.IMAGE];
    const f = byMode[PACK_MODE.GIF];
    text += `「${state.settings.fileName}」啟用：經典 ${g.length}/${MAX_COMMUNITY_PER_MODE}、簡報 ${i.length}/${MAX_COMMUNITY_PER_MODE}、動圖 ${f.length}/${MAX_COMMUNITY_PER_MODE}。`;
    const missing = [...new Set([...g, ...i, ...f])].filter((id) => !items.some((x) => x.fileId === id));
    if (missing.length) text += `另有 ${missing.length} 個已啟用的卡包未在電腦中找到，可能已取消訂閱或尚未下載。`;
    if (hasUnsavedCommunityChanges()) text += '（有未儲存的啟用狀態變更）';
  } else {
    text += '開啟遊戲設定檔後可以看到並修改各模式的啟用狀態（每個模式上限 7 包）。';
  }
  return text;
}

function workshopItemNode(item) {
  const { info } = item;
  const itemMode = normalizePackMode(info.mode);
  const title = el('p', { class: 'workshop-title' }, info.title || '（未命名）');
  title.append(el('span', { class: `tag mode-tag${packModeTagClass(info.mode)}`, textContent: packModeShortLabel(info.mode) }));
  const byMode = state.settings ? getSettingsCommunity() : null;
  const status = state.settings ? communityStatus(state.settings.doc, item.fileId, byMode) : null;
  if (status) {
    title.append(el('span', { class: `tag${status.enabled ? ' on' : ''}`, textContent: status.enabled ? '已啟用' : '未啟用' }));
  }

  let converted = null;
  let convertError = item.error ?? null;
  if (!convertError) {
    try {
      converted = workshopToPack(item.data);
    } catch (err) {
      convertError = err.message;
    }
  }

  const parts = [];
  if (info.isMedia) {
    parts.push(`${info.imageQuestions} 情・${info.imageAnswers} 圖`);
    if (info.questions || info.answers) parts.push(`一般 ${info.questions} 題・${info.answers} 答`);
  } else {
    parts.push(`${info.questions} 題・${info.answers} 答`);
    if (info.imageQuestions || info.imageAnswers) parts.push(`媒體 ${info.imageQuestions} 情・${info.imageAnswers} 圖`);
  }
  if (item.mtimeMs) parts.push(`更新於 ${formatTime(item.mtimeMs)}`);
  const meta = el('p', { class: 'workshop-meta' }, parts.join('・'));
  if (info.tags.length) meta.append(el('br'), `標籤：${info.tags.join('、')}`);
  if (convertError) meta.append(el('br'), el('span', { class: 'err', textContent: `無法讀取：${convertError}` }));

  const copy = converted ? findWorkshopCopy(item, converted.pack) : null;
  let hasUpdate = false;
  if (copy && converted) {
    const candidates = splitHybridPack(converted.pack);
    const matched = candidates.find((p) => normalizePackMode(p.mode) === normalizePackMode(copy.pack.mode)) ?? candidates[0];
    if (matched) hasUpdate = !diffPacks(copy.pack, matched, { ignoreOrder: true }).identical;
  }

  const modeEnabledList = byMode?.[itemMode] ?? [];
  const isItemEnabled = modeEnabledList.includes(item.fileId);
  const modeIsFull = !isItemEnabled && modeEnabledList.length >= MAX_COMMUNITY_PER_MODE;

  const actions = el('div', { class: 'workshop-actions' },
    el('button', {
      type: 'button',
      textContent: '預覽內容',
      disabled: !converted,
      dataset: { workshopPreview: item.fileId },
    }),
    ...(state.settings && !convertError
      ? [el('button', {
          type: 'button',
          class: isItemEnabled ? 'active-toggle' : '',
          textContent: isItemEnabled ? '✓ 已啟用' : '啟用',
          disabled: modeIsFull,
          title: modeIsFull
            ? `${SHELF_SPECS[itemMode].label}模式已達 ${MAX_COMMUNITY_PER_MODE} 包上限，請先停用其他卡包`
            : (isItemEnabled ? '點擊停用此卡包' : `點擊在${SHELF_SPECS[itemMode].label}模式啟用此卡包`),
          dataset: { workshopToggle: item.fileId },
        })]
      : []),
    el('button', {
      type: 'button',
      class: copy ? '' : 'primary',
      textContent: copy ? '開啟已複製的卡包' : '複製到我的卡包',
      disabled: !converted,
      dataset: { workshopCopy: item.fileId },
    }),
    ...(hasUpdate
      ? [el('button', {
          type: 'button',
          class: 'primary',
          textContent: '↻ 更新副本',
          dataset: { workshopUpdate: item.fileId },
        })]
      : []),
    ...(workshopPageUrl(item.fileId)
      ? [el('a', {
          class: 'button',
          href: workshopPageUrl(item.fileId),
          target: '_blank',
          rel: 'noopener',
          textContent: '工作坊頁面',
        })]
      : []),
    el('button', { type: 'button', textContent: '在資料夾中顯示', disabled: !item.fileId, dataset: { workshopReveal: item.fileId } }),
  );

  const li = el('li', { class: 'workshop-item' }, title, meta, actions);
  if (info.description) li.append(el('details', {}, el('summary', {}, '說明'), el('p', { textContent: info.description })));
  return li;
}

function renderWorkshop() {
  const list = $('workshop-list');
  const saveBtn = $('workshop-save-settings');
  if (saveBtn) {
    saveBtn.hidden = !state.settings;
    const dirty = hasUnsavedCommunityChanges();
    saveBtn.classList.toggle('primary', dirty);
    saveBtn.textContent = desktop
      ? (dirty ? '儲存啟用狀態（有變更）' : '儲存啟用狀態到設定檔')
      : '下載設定檔';
  }
  if (!workshop) {
    list.replaceChildren();
    for (const key of ['all', 'general', 'image', 'gif']) {
      $(`workshop-filter-count-${key}`).textContent = '0';
    }
    $('workshop-dirs').hidden = true;
    $('workshop-status').textContent = '';
    return;
  }
  const counts = { all: workshop.items.length, general: 0, image: 0, gif: 0 };
  for (const item of workshop.items) counts[normalizePackMode(item.info.mode)]++;
  for (const key of ['all', 'general', 'image', 'gif']) {
    $(`workshop-filter-count-${key}`).textContent = counts[key];
  }
  for (const btn of $('workshop-filter-tabs').querySelectorAll('[data-workshop-filter]')) {
    btn.setAttribute('aria-selected', String(btn.dataset.workshopFilter === state.workshopFilter));
  }
  const filtered = state.workshopFilter === 'all'
    ? workshop.items
    : workshop.items.filter((x) => normalizePackMode(x.info.mode) === state.workshopFilter);

  $('workshop-status').textContent = workshopStatusText();
  if (workshop.items.length && !filtered.length) {
    list.replaceChildren(el('li', {
      class: 'pack-list-empty',
      textContent: `沒有「${packModeShortLabel(state.workshopFilter)}」分類的工作坊卡包`,
    }));
  } else {
    list.replaceChildren(...filtered.map(workshopItemNode));
  }
  $('workshop-dirs').hidden = !workshop.dirs.length;
  $('workshop-dir-list').replaceChildren(...workshop.dirs.map((d) =>
    el('li', {}, `${d.label}：`, el('code', {}, d.path))));
}

function onWorkshopClick(e) {
  const previewBtn = e.target.closest('[data-workshop-preview]');
  const toggleBtn = e.target.closest('[data-workshop-toggle]');
  const copyBtn = e.target.closest('[data-workshop-copy]');
  const updateBtn = e.target.closest('[data-workshop-update]');
  const revealBtn = e.target.closest('[data-workshop-reveal]');
  if (revealBtn) {
    desktop.revealWorkshop(revealBtn.dataset.workshopReveal);
    return;
  }
  if (previewBtn && workshop) {
    const item = workshop.items.find((x) => x.fileId === previewBtn.dataset.workshopPreview);
    if (item) openWorkshopPreview(item);
    return;
  }
  if (toggleBtn && workshop) {
    const item = workshop.items.find((x) => x.fileId === toggleBtn.dataset.workshopToggle);
    if (!item) return;
    const mode = normalizePackMode(item.info.mode);
    const list = getSettingsCommunity()[mode] ?? [];
    setCommunityPackEnabled(mode, item.fileId, !list.includes(item.fileId));
    return;
  }
  if (updateBtn && workshop) {
    const item = workshop.items.find((x) => x.fileId === updateBtn.dataset.workshopUpdate);
    if (!item) return;
    let result;
    try {
      result = workshopToPack(item.data);
    } catch (err) {
      toast(`無法讀取更新：${err.message}`);
      return;
    }
    const existing = findWorkshopCopy(item, result.pack);
    if (!existing) return;
    $('dlg-workshop').close();
    switchPack(existing.id);
    applyWorkshopUpdateFromItem(existing, item, result);
    return;
  }
  if (!copyBtn || !workshop) return;
  const item = workshop.items.find((x) => x.fileId === copyBtn.dataset.workshopCopy);
  if (!item) return;
  let result;
  try {
    result = workshopToPack(item.data);
  } catch (err) {
    toast(`無法複製：${err.message}`);
    return;
  }
  const existing = findWorkshopCopy(item, result.pack);
  if (existing) {
    $('dlg-workshop').close();
    switchPack(existing.id);
    return;
  }
  openWorkshopCopy(item, result);
}

/* ------------------------------------------------------------------ */
/* 工作坊卡包預覽視窗                                                  */
/* ------------------------------------------------------------------ */

const WORKSHOP_PREVIEW_PAGE_SIZE = 120;
let previewState = null;

function buildPreviewTabs(pack) {
  const tabs = [];
  if (pack.questions?.length) tabs.push({ key: 'questions', label: '題目卡', count: pack.questions.length });
  if (pack.answers?.length) tabs.push({ key: 'answers', label: '答案卡', count: pack.answers.length });
  if (pack.imageQuestions?.length) tabs.push({ key: 'image-questions', label: '情境卡', count: pack.imageQuestions.length });
  if (pack.imageAnswers?.length) {
    tabs.push({
      key: 'image-answers',
      label: isGifPack(pack) ? '動圖卡' : '圖片卡',
      count: pack.imageAnswers.length,
    });
  }
  if (!tabs.length) {
    if (isMediaPack(pack)) {
      tabs.push({ key: 'image-questions', label: '情境卡', count: 0 });
      tabs.push({ key: 'image-answers', label: isGifPack(pack) ? '動圖卡' : '圖片卡', count: 0 });
    } else {
      tabs.push({ key: 'questions', label: '題目卡', count: 0 });
      tabs.push({ key: 'answers', label: '答案卡', count: 0 });
    }
  }
  return tabs;
}

function updateWorkshopPreviewToggle() {
  const btn = $('workshop-preview-toggle');
  if (!btn || !previewState) return;
  if (!state.settings) {
    btn.hidden = true;
    return;
  }
  const mode = normalizePackMode(previewState.item.info.mode);
  const list = getSettingsCommunity()[mode] ?? [];
  const enabled = list.includes(previewState.item.fileId);
  const full = !enabled && list.length >= MAX_COMMUNITY_PER_MODE;
  btn.hidden = false;
  btn.disabled = full;
  btn.classList.toggle('primary', !enabled && !full);
  btn.textContent = enabled
    ? `✓ 已啟用（${list.length}/${MAX_COMMUNITY_PER_MODE}）`
    : (full ? `已達上限（${MAX_COMMUNITY_PER_MODE}/${MAX_COMMUNITY_PER_MODE}）` : `在${SHELF_SPECS[mode].label}模式啟用`);
}

function renderColoredInlineNodes(text) {
  const parsed = parseColoredText(text);
  return parsed.segments.map((seg) => {
    const safeColor = seg.color && /^#[0-9A-F]{6,8}$/i.test(seg.color) ? seg.color : null;
    return safeColor ? el('span', { style: `color: ${safeColor}`, textContent: seg.text }) : seg.text;
  });
}

function renderWorkshopPreviewContent() {
  if (!previewState) return;
  const { pack, tabs, tab, query, page } = previewState;
  const q = query.trim().toLowerCase();

  $('workshop-preview-tabs').replaceChildren(...tabs.map((t) =>
    el('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(t.key === tab),
      dataset: { previewTab: t.key },
    }, `${t.label} `, el('span', { class: 'badge', textContent: t.count })),
  ));

  let items = [];
  if (tab === 'questions') {
    items = (pack.questions ?? [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !q || `${item.segmentA} ${item.segmentB} ${item.segmentC ?? ''}`.toLowerCase().includes(q));
  } else if (tab === 'answers') {
    items = (pack.answers ?? [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !q || parseColoredText(item).text.toLowerCase().includes(q));
  } else if (tab === 'image-questions') {
    items = (pack.imageQuestions ?? [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !q || String(item).toLowerCase().includes(q));
  } else if (tab === 'image-answers') {
    items = (pack.imageAnswers ?? [])
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !q || String(item?.url ?? '').toLowerCase().includes(q));
  }

  const totalPages = Math.max(1, Math.ceil(items.length / WORKSHOP_PREVIEW_PAGE_SIZE));
  const safePage = Math.max(1, Math.min(page, totalPages));
  previewState.page = safePage;
  const start = (safePage - 1) * WORKSHOP_PREVIEW_PAGE_SIZE;
  const slice = items.slice(start, start + WORKSHOP_PREVIEW_PAGE_SIZE);

  $('workshop-preview-count').textContent = q ? `符合 ${items.length} 張` : `共 ${items.length} 張`;

  const grid = $('workshop-preview-grid');
  if (!slice.length) {
    grid.replaceChildren(el('div', { class: 'ws-preview-empty', textContent: q ? '找不到符合搜尋條件的卡片' : '此分類目前沒有卡片' }));
  } else {
    grid.replaceChildren(...slice.map(({ item, idx }) => {
      const no = el('span', { class: 'ws-card-no', textContent: `#${idx + 1}` });
      if (tab === 'questions') {
        const hasSecond = questionBlankCount(item) === 2;
        return el('div', { class: 'ws-preview-card' },
          no,
          el('div', {},
            item.segmentA,
            el('span', { class: 'ws-blank', textContent: '＿＿＿＿' }),
            item.segmentB,
            ...(hasSecond ? [el('span', { class: 'ws-blank', textContent: '＿＿＿＿' }), item.segmentC ?? ''] : []),
          ),
        );
      }
      if (tab === 'answers') {
        return el('div', { class: 'ws-preview-card ws-answer-card' }, no, el('span', {}, ...renderColoredInlineNodes(item)));
      }
      if (tab === 'image-questions') {
        return el('div', { class: 'ws-preview-card' }, no, el('div', { textContent: String(item) }));
      }
      const url = String(item?.url ?? '').trim();
      return el('a', {
        class: 'ws-preview-card ws-media-card',
        href: url || '#',
        target: '_blank',
        rel: 'noopener',
        title: url || '開啟原圖',
      },
        no,
        el('img', { src: url, alt: `圖片卡 #${idx + 1}`, loading: 'lazy' }),
      );
    }));
  }

  const pager = $('workshop-preview-pager');
  pager.hidden = totalPages <= 1;
  $('workshop-preview-page-info').textContent = `第 ${safePage} / ${totalPages} 頁`;
  $('workshop-preview-prev').disabled = safePage <= 1;
  $('workshop-preview-next').disabled = safePage >= totalPages;
}

function openWorkshopPreview(item) {
  let result;
  try {
    result = workshopToPack(item.data);
  } catch (err) {
    toast(`無法預覽：${err.message}`);
    return;
  }
  const { pack } = result;
  const { info } = item;
  const tabs = buildPreviewTabs(pack);
  previewState = { item, result, pack, tabs, tab: tabs[0].key, query: '', page: 1 };

  $('dlg-workshop-preview-title').textContent = `預覽：${info.title || '（未命名）'}`;
  const metaParts = [packModeFullLabel(info.mode), formatPackModeCounts(pack)];
  if (info.tags?.length) metaParts.push(`標籤：${info.tags.join('、')}`);
  $('workshop-preview-meta').textContent = metaParts.join(' ・ ');

  const descEl = $('workshop-preview-desc');
  if (info.description) {
    descEl.textContent = info.description;
    descEl.hidden = false;
  } else {
    descEl.hidden = true;
    descEl.textContent = '';
  }

  $('workshop-preview-search').value = '';
  const existing = findWorkshopCopy(item, pack);
  $('workshop-preview-copy').textContent = existing ? '開啟已複製的卡包' : '複製到我的卡包';
  updateWorkshopPreviewToggle();
  renderWorkshopPreviewContent();
  if (!$('dlg-workshop-preview').open) $('dlg-workshop-preview').showModal();
}

/** Steam 工作坊頁面網址（fileId 只接受數字，避免組出其他網址） */
function workshopPageUrl(fileId) {
  return /^\d+$/.test(fileId ?? '') ? `https://steamcommunity.com/sharedfiles/filedetails/?id=${fileId}` : null;
}

/** 等待確認的工作坊卡包複製 */
let pendingWorkshopCopy = null;

function formatPackModeCounts(pack) {
  return isMediaPack(pack)
    ? `${packModeShortLabel(pack.mode)}模式：${pack.imageQuestions?.length ?? 0} 張情境卡、${pack.imageAnswers?.length ?? 0} 張圖片卡`
    : `經典模式：${pack.questions?.length ?? 0} 個題目、${pack.answers?.length ?? 0} 個答案`;
}

function openWorkshopCopy(item, result) {
  pendingWorkshopCopy = { item, result };
  const { pack } = result;
  $('workshop-copy-summary').textContent =
    `將工作坊卡包「${item.info.title || '未命名'}」（${formatPackModeCounts(pack)}）複製到我的卡包。`;
  const url = workshopPageUrl(item.fileId);
  const link = $('workshop-copy-link');
  const linkWrap = $('workshop-copy-link-wrap');
  const pageBtn = $('workshop-copy-page-btn');
  linkWrap.hidden = !url;
  link.href = url ?? '#';
  link.textContent = url ? `🌐 在 Steam 工作坊開啟原始頁面（ID ${item.fileId}）` : '🌐 在 Steam 工作坊開啟原始頁面';
  pageBtn.hidden = !url;
  pageBtn.href = url ?? '#';
  const agree = $('workshop-copy-agree');
  agree.checked = false;
  $('workshop-copy-confirm').disabled = true;
  $('dlg-workshop-copy').showModal();
}

function confirmWorkshopCopy() {
  if (!$('workshop-copy-agree').checked) return;
  const pending = pendingWorkshopCopy;
  pendingWorkshopCopy = null;
  $('dlg-workshop-copy').close();
  if (!pending) return;
  const { item, result } = pending;
  $('dlg-workshop').close();
  change(`複製工作坊卡包「${item.info.title || '未命名'}」`);
  dropPristinePlaceholder();
  const detail = `「${item.info.title || '未命名'}」`;
  const packsToAdd = splitHybridPack(result.pack);
  const lines = [];
  for (const p of packsToAdd) {
    addPack(state.library, p, {
      origin: createOrigin(OriginType.WORKSHOP, detail, { ref: item.fileId }),
      workshopSnapshot: { pack: toJSON(p), at: item.mtimeMs || Date.now() },
    });
    lines.push(`已將工作坊卡包「${packDisplayName(p)}」複製到我的卡包（${formatPackModeCounts(p)}）。修改這份副本不會影響工作坊中的原卡包。`);
  }
  if (packsToAdd.length > 1) {
    lines.push('原工作坊卡包同時含有文字與圖片內容，已自動拆分為兩個獨立卡包。');
  }
  if (result.notices?.length) lines.push(...result.notices);
  resetFilters();
  renderAll();
  saveNow();
  notice(lines);
}

/**
 * 桌面版：把設定檔內容寫回原檔案（saveAs 為 true 或沒有來源路徑時另存新檔）。
 * 主程序會自動讀取硬碟最新設定檔並只合併卡包欄位（保留遊戲設定、統計與工作坊狀態），並在覆寫前備份原檔。
 * @returns {Promise<boolean>} 是否已儲存
 */
async function desktopSave(text, { saveAs = false } = {}) {
  if (!desktop || !state.settings) return false;
  const { filePath, fileName, mtimeMs } = state.settings;
  if (!saveAs && filePath) {
    const confirmed = await appConfirm(
      `${filePath}\n\n` +
      '只會更新卡包相關欄位，遊戲的其他設定、統計與工作坊狀態會自動保留最新內容，並先自動備份原檔。\n\n' +
      '請先關閉遊戲：遊戲執行中可能不會重新讀取，或是在關閉遊戲時把檔案寫回去。',
      {
        title: '儲存遊戲設定檔',
        confirmText: '儲存',
        cancelText: '取消',
      },
    );
    if (!confirmed) return false;
  }
  let result;
  try {
    result = saveAs || !filePath
      ? await desktop.saveSettingsAs(text, filePath ?? fileName)
      : await desktop.saveSettings(filePath, text, mtimeMs);
  } catch (err) {
    toast(`無法儲存設定檔：${cleanIpcError(err)}`);
    return false;
  }
  if (!result?.saved) return false;
  // 儲存後以實際寫入（含合併後最新設定／統計）的內容作為新的基準
  const savedText = typeof result.text === 'string' ? result.text : text;
  try {
    state.settings.doc = parseSettings(savedText);
    state.settings.communityByMode = normalizeCommunityByMode(state.settings.doc);
  } catch { /* 內容由 buildSettings／後端合併產生，理論上不會失敗 */ }
  Object.assign(state.settings, { filePath: result.path, fileName: result.name, mtimeMs: result.mtimeMs });
  saveSettingsState();
  if ($('dlg-settings').open) renderSettings();
  if ($('dlg-workshop').open) renderWorkshop();
  if ($('dlg-workshop-preview').open) updateWorkshopPreviewToggle();
  const message = `已儲存到「${result.name}」` +
    (result.merged ? '（已保留最新遊戲設定與統計）' : '') +
    (result.backupPath ? '，原檔已備份' : '') +
    '。遊戲要重新啟動才會讀取新的設定檔';
  toast(message, result.backupPath
    ? { label: '顯示備份', run: () => desktop.revealSettings(result.backupPath) }
    : undefined);
  return true;
}

async function saveSettingsToDisk(saveAs) {
  if (!state.settings || !await confirmSettingsErrors()) return;
  let text;
  try {
    text = settingsOutput();
  } catch (err) {
    toast(`無法產生設定檔：${err.message}`);
    return;
  }
  desktopSave(text, { saveAs });
}

/** 網頁版在 Windows 電腦上開啟時判斷為桌面用戶（目前桌面版僅提供 Windows） */
function isDesktopBrowser() {
  const uaData = navigator.userAgentData;
  if (uaData?.platform) return !uaData.mobile && uaData.platform === 'Windows';
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|CrOS/i.test(ua)) return false;
  return /Windows/.test(ua);
}

/** 網頁版：提示 Windows 電腦使用者有桌面版 */
function initDesktopHint() {
  if (desktop || window.tauriStorage || storage.getItem(STORAGE_DESKTOP_HINT) || !isDesktopBrowser()) return;
  $('desktop-hint').hidden = false;
  $('desktop-hint-close').addEventListener('click', () => {
    $('desktop-hint').hidden = true;
    storage.trySet(STORAGE_DESKTOP_HINT, '1');
  });
}

/* ------------------------------------------------------------------ */
/* 桌面版：檢查更新                                                    */
/* ------------------------------------------------------------------ */

/** 預設啟動時自動檢查，使用者可以在「檢查更新」對話框中關閉 */
function updateAutoCheck() {
  return storage.getItem(STORAGE_UPDATE_AUTO) !== 'off';
}

function releaseLink(result, text = '下載新版本') {
  return el('a', { href: result.url, target: '_blank', rel: 'noopener', textContent: text });
}

function showUpdateNotice(result) {
  $('update-notice-text').replaceChildren(
    `有新版本 ${result.latest} 可以下載（目前為 ${result.current}）。`, releaseLink(result));
  $('update-notice').hidden = false;
  $('update-notice').dataset.version = result.latest;
}

/** 啟動時檢查；有新版本且沒有被略過時顯示通知，失敗時不打擾使用者 */
async function autoCheckUpdate() {
  if (!updateAutoCheck()) return;
  let result;
  try {
    result = await desktop.checkUpdate();
  } catch {
    return;
  }
  if (result?.status === 'available' && storage.getItem(STORAGE_UPDATE_SKIP) !== result.latest) {
    showUpdateNotice(result);
  }
}

async function manualCheckUpdate() {
  const status = $('update-status');
  const btn = $('update-check');
  status.replaceChildren('正在檢查…');
  btn.disabled = true;
  let result;
  try {
    result = await desktop.checkUpdate();
  } catch (err) {
    result = { status: 'error', message: cleanIpcError(err) };
  } finally {
    btn.disabled = false;
  }
  const current = result.current ? `目前版本：${result.current}。` : '';
  switch (result.status) {
    case 'available':
      status.replaceChildren(`${current}有新版本 ${result.latest}！`, releaseLink(result));
      // 使用者主動檢查時，即使之前略過這個版本也再次顯示
      storage.removeItem(STORAGE_UPDATE_SKIP);
      showUpdateNotice(result);
      break;
    case 'latest':
      status.replaceChildren(`${current}已經是最新版本。`);
      break;
    case 'dev':
      status.replaceChildren(`${current}開發版本不檢查更新，正式版本請到「所有版本」下載。`);
      break;
    default:
      status.replaceChildren(`${current}無法檢查更新：${result.message ?? '未知的錯誤'}`);
  }
}

/** 每次啟動時提示正在使用開發版本（不是從 v* 標籤建置的版本） */
async function showDevNotice() {
  let build;
  try {
    build = (await desktop.info()).build;
  } catch {
    return;
  }
  if (!build?.dev) return;
  const commit = build.commit
    ? ['（commit ', el('a', { href: build.commitUrl, target: '_blank', rel: 'noopener', textContent: build.commit }), '）']
    : [];
  $('dev-notice-text').replaceChildren(
    '你正在使用開發版本', ...commit, '，可能不穩定。正式版本請到 ',
    el('a', { href: 'https://github.com/pig23866/disasterpr-editor-tauri/releases/latest', target: '_blank', rel: 'noopener', textContent: 'GitHub Releases' }),
    ' 下載。');
  $('dev-notice').hidden = false;
}

function initUpdate() {
  $('btn-update').hidden = false;
  $('btn-update').addEventListener('click', () => {
    $('update-auto').checked = updateAutoCheck();
    $('dlg-update').showModal();
    manualCheckUpdate();
  });
  $('update-check').addEventListener('click', manualCheckUpdate);
  $('update-auto').addEventListener('change', (e) => {
    if (e.target.checked) storage.removeItem(STORAGE_UPDATE_AUTO);
    else storage.trySet(STORAGE_UPDATE_AUTO, 'off');
  });
  $('dev-notice-close').addEventListener('click', () => { $('dev-notice').hidden = true; });
  showDevNotice();
  $('update-notice-close').addEventListener('click', () => { $('update-notice').hidden = true; });
  $('update-notice-skip').addEventListener('click', () => {
    storage.trySet(STORAGE_UPDATE_SKIP, $('update-notice').dataset.version ?? '');
    $('update-notice').hidden = true;
    toast('有更新的版本時會再通知你');
  });
  autoCheckUpdate();
}

function initDesktop() {
  initDesktopHint();
  if (!desktop) return;
  document.documentElement.dataset.desktop = 'true';
  const footerWeb = $('footer-web');
  const footerDesktop = $('footer-desktop');
  if (footerWeb) footerWeb.hidden = true;
  if (footerDesktop) footerDesktop.hidden = false;
  initUpdate();
  $('desktop-find').addEventListener('click', desktopFind);
  $('desktop-choose').addEventListener('click', () => desktopLoad(() => desktop.chooseSettings()));
  $('desktop-revoke').addEventListener('click', async () => {
    await requestDesktopConsent();
    if ($('dlg-settings').open) renderDesktopSettings();
  });
  $('settings-reload').addEventListener('click', desktopReload);
  $('btn-workshop').hidden = false;
  $('btn-workshop').addEventListener('click', openWorkshop);
  $('settings-community-open').addEventListener('click', () => {
    state.workshopFilter = state.settingsMode;
    openWorkshop();
  });
  $('settings-community-list').addEventListener('change', (e) => {
    const cb = e.target.closest('[data-community-toggle]');
    if (!cb) return;
    const ok = setCommunityPackEnabled(cb.dataset.communityMode, cb.dataset.communityToggle, cb.checked);
    if (!ok) cb.checked = !cb.checked;
  });
  $('workshop-list').addEventListener('click', onWorkshopClick);
  $('workshop-save-settings').addEventListener('click', async () => {
    if (!state.settings) return;
    if (desktop) await saveSettingsToDisk(!state.settings.filePath);
    else await downloadSettings();
  });
  $('workshop-preview-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preview-tab]');
    if (!btn || !previewState) return;
    previewState.tab = btn.dataset.previewTab;
    previewState.page = 1;
    renderWorkshopPreviewContent();
  });
  $('workshop-preview-search').addEventListener('input', (e) => {
    if (!previewState) return;
    previewState.query = e.target.value;
    previewState.page = 1;
    renderWorkshopPreviewContent();
  });
  $('workshop-preview-prev').addEventListener('click', () => {
    if (!previewState || previewState.page <= 1) return;
    previewState.page -= 1;
    renderWorkshopPreviewContent();
    $('workshop-preview-grid').scrollTop = 0;
  });
  $('workshop-preview-next').addEventListener('click', () => {
    if (!previewState) return;
    previewState.page += 1;
    renderWorkshopPreviewContent();
    $('workshop-preview-grid').scrollTop = 0;
  });
  $('workshop-preview-toggle').addEventListener('click', () => {
    if (!previewState) return;
    const mode = normalizePackMode(previewState.item.info.mode);
    const list = getSettingsCommunity()[mode] ?? [];
    setCommunityPackEnabled(mode, previewState.item.fileId, !list.includes(previewState.item.fileId));
  });
  $('workshop-preview-html').addEventListener('click', () => {
    if (!previewState) return;
    const { item, pack } = previewState;
    const refs = item.fileId ? [{ id: item.fileId, label: item.info.title || '' }] : [];
    const html = packToHtmlPreview(pack, { workshopRefs: refs });
    triggerBlobDownload(html, 'text/html;charset=utf-8', `${safeFilename(item.info.title || pack.label)}.html`);
    toast('已下載工作坊卡包 HTML 預覽檔案');
  });
  $('workshop-preview-copy').addEventListener('click', () => {
    if (!previewState) return;
    const { item, result } = previewState;
    const existing = findWorkshopCopy(item, result.pack);
    $('dlg-workshop-preview').close();
    if (existing) {
      if ($('dlg-workshop').open) $('dlg-workshop').close();
      switchPack(existing.id);
      return;
    }
    openWorkshopCopy(item, result);
  });
  $('dlg-workshop-preview').addEventListener('close', () => { previewState = null; });
  $('workshop-copy-agree').addEventListener('change', (e) => {
    $('workshop-copy-confirm').disabled = !e.target.checked;
  });
  $('workshop-copy-confirm').addEventListener('click', confirmWorkshopCopy);
  $('dlg-workshop-copy').addEventListener('close', () => { pendingWorkshopCopy = null; });
  $('workshop-refresh').addEventListener('click', async () => {
    if (!await ensureDesktopConsent()) {
      workshop = { consent: false, dirs: [], items: [] };
      renderWorkshop();
      return;
    }
    workshopLoad(() => desktop.findWorkshop());
  });
  $('workshop-choose').addEventListener('click', () => workshopLoad(() => desktop.chooseWorkshop()));
  $('settings-save').addEventListener('click', () => saveSettingsToDisk(false));
  $('settings-save-as').addEventListener('click', () => saveSettingsToDisk(true));
  $('settings-reveal').addEventListener('click', () => {
    if (state.settings?.filePath) desktop.revealSettings(state.settings.filePath);
  });
}

/* ------------------------------------------------------------------ */
/* 填空派對：單人試玩模式與造句歷史紀錄                                */
/* ------------------------------------------------------------------ */

function isTextPackPlayable(pack) {
  return (pack?.questions?.length ?? 0) > 0 && (pack?.answers?.length ?? 0) > 0;
}

function isImagePackPlayable(pack) {
  return (pack?.imageQuestions?.length ?? 0) > 0 && (pack?.imageAnswers?.length ?? 0) > 0;
}

function isPackPlayable(pack) {
  return isMediaPack(pack) ? isImagePackPlayable(pack) : isTextPackPlayable(pack);
}

function resolvePreferredGameMode(pack) {
  if (isGifPack(pack)) return 'gif';
  if (isImagePack(pack)) return 'image';
  return 'text';
}

function getSessionStore() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function entriesForGameMode(mode) {
  return state.library.entries.filter((e) => {
    if (mode === 'gif') return isGifPack(e.pack);
    if (mode === 'image') return isImagePack(e.pack);
    return !isMediaPack(e.pack);
  });
}

function packHasAnyCard(pack, mode) {
  if (isMediaGameMode(mode)) {
    return (pack?.imageQuestions?.length ?? 0) > 0 || (pack?.imageAnswers?.length ?? 0) > 0;
  }
  return (pack?.questions?.length ?? 0) > 0 || (pack?.answers?.length ?? 0) > 0;
}

function isCombinedPlayable(packs, mode, variant = 'normal') {
  const combined = combinePlayablePacks(packs, mode);
  if (variant === 'prompt') {
    return isMediaGameMode(mode) ? combined.imageAnswers.length > 0 : combined.answers.length > 0;
  }
  if (variant === 'fill') {
    return isMediaGameMode(mode) ? combined.imageAnswers.length > 0 : combined.questions.length > 0;
  }
  if (variant === 'reverse' && mode === 'text') {
    const avail = getReverseTextAvailability(combined);
    return avail.canOne || avail.canTwo;
  }
  return isMediaGameMode(mode) ? isImagePackPlayable(combined) : isTextPackPlayable(combined);
}

function playableEntriesForMode(mode) {
  return entriesForGameMode(mode).filter((e) =>
    isMediaGameMode(mode) ? isImagePackPlayable(e.pack) : isTextPackPlayable(e.pack),
  );
}

function gameModeDisplayName(mode, variant = 'normal') {
  return getPlayModeLabel(mode, variant);
}

function preferredVariantForPack(pack, mode) {
  if (isCombinedPlayable([pack], mode, 'normal')) return 'normal';
  for (const v of ['prompt', 'fill', 'reverse']) {
    if (isCombinedPlayable([pack], mode, v)) return v;
  }
  return null;
}

function syncGameSelection() {
  const validForMode = (mode) => new Set(entriesForGameMode(mode).filter((e) => packHasAnyCard(e.pack, mode)).map((e) => e.id));
  const validIds = validForMode(state.gameMode);
  state.gameSelectedPackIds = (state.gameSelectedPackIds ?? []).filter((id) => validIds.has(id));
  const selectedPacks = getSelectedGameEntries().map((e) => e.pack);
  if (state.gameSelectedPackIds.length > 0 && isCombinedPlayable(selectedPacks, state.gameMode, state.gameVariant)) {
    return true;
  }

  // 若目前模式下無法組成可玩組合，優先嘗試目前編輯中的卡包（正向優先，否則命題／填詞／反轉）
  const activeMode = resolvePreferredGameMode(state.pack);
  const activeVar = preferredVariantForPack(state.pack, activeMode);
  if (activeVar) {
    state.gameMode = activeMode;
    state.gameVariant = activeVar;
    state.gameSelectedPackIds = [state.entry.id];
    return true;
  }
  for (const candidateMode of [state.gameMode, 'text', 'image', 'gif']) {
    const modeEntries = entriesForGameMode(candidateMode).filter((e) => packHasAnyCard(e.pack, candidateMode));
    const packs = modeEntries.map((e) => e.pack);
    for (const candidateVar of ['normal', 'prompt', 'fill', 'reverse']) {
      if (isCombinedPlayable(packs, candidateMode, candidateVar)) {
        const singlePlayable = modeEntries.find((e) => isCombinedPlayable([e.pack], candidateMode, candidateVar));
        state.gameMode = candidateMode;
        state.gameVariant = candidateVar;
        state.gameSelectedPackIds = singlePlayable ? [singlePlayable.id] : modeEntries.map((e) => e.id);
        return true;
      }
    }
  }
  return false;
}

function getSelectedGameEntries() {
  const idSet = new Set(state.gameSelectedPackIds);
  return entriesForGameMode(state.gameMode).filter((e) => idSet.has(e.id));
}

function getCombinedGamePack() {
  return combinePlayablePacks(getSelectedGameEntries().map((e) => e.pack), state.gameMode);
}

function getGameStorageKey() {
  return gameSelectionKey(state.gameMode, state.gameSelectedPackIds);
}

function getGameSessionKey() {
  const base = getGameStorageKey();
  if (!base) return '';
  if (state.gameVariant === 'reverse') {
    return state.gameMode === 'text' ? `${base}:rev${state.gameReverseCount}` : `${base}:rev`;
  }
  if (state.gameVariant === 'prompt') return `${base}:prompt`;
  if (state.gameVariant === 'fill') return `${base}:fill`;
  return base;
}

function getGamePackLabel() {
  const entries = getSelectedGameEntries();
  if (entries.length === 1) return packDisplayName(entries[0].pack);
  if (entries.length > 1) return `${entries.length} 個卡包合集`;
  return packDisplayName(state.pack);
}

function bumpHandDeal() {
  state.gameHandDealSeq += 1;
}

function triggerWhiteboardAnim(kind) {
  const board = document.querySelector('.game-whiteboard');
  if (!board) return;
  board.classList.remove('board-anim-refresh', 'board-anim-submit');
  void board.offsetWidth;
  board.classList.add(kind === 'submit' ? 'board-anim-submit' : 'board-anim-refresh');
}

function ensureGameRound({ forceNew = false } = {}) {
  state.gameHoverHandIndex = null;
  state.gamePromptError = null;
  if (!syncGameSelection()) {
    state.gameRound = null;
    return null;
  }
  const combinedPack = getCombinedGamePack();
  const mode = state.gameMode;
  const variant = state.gameVariant;
  const roundKind = isMediaGameMode(mode) ? 'image' : 'text';

  if (variant === 'reverse' && mode === 'text') {
    const avail = getReverseTextAvailability(combinedPack);
    if (state.gameReverseCount === 2 && !avail.canTwo && avail.canOne) state.gameReverseCount = 1;
    else if (state.gameReverseCount === 1 && !avail.canOne && avail.canTwo) state.gameReverseCount = 2;
  }

  const sessionKey = getGameSessionKey();
  if (!forceNew) {
    const saved = loadPlaySession(getSessionStore(), sessionKey);
    const savedVar = saved?.variant ?? (saved?.reverse ? 'reverse' : 'normal');
    if (saved && (saved.mode ?? 'text') === roundKind && savedVar === variant &&
        (variant !== 'reverse' || roundKind === 'image' || saved.promptCount === state.gameReverseCount)) {
      if (saved.mode === 'image' && mode === 'gif') saved.packMode = 'gif';
      state.gameRound = saved;
      state.gameFillRenderKey = '';
      bumpHandDeal();
      return saved;
    }
  }

  if (variant === 'prompt') {
    state.gameRound = roundKind === 'image'
      ? createPromptImageRoundState(combinedPack)
      : createPromptRoundState(combinedPack);
  } else if (variant === 'fill') {
    if (roundKind === 'image') {
      const prevPromptUrl = state.gameRound?.variant === 'fill' && state.gameRound?.mode === 'image'
        ? state.gameRound.question?.url
        : null;
      state.gameRound = createFillImageRoundState(combinedPack, { prevPromptUrl });
    } else {
      const prevQuestion = state.gameRound?.variant === 'fill' && state.gameRound?.mode === 'text'
        ? state.gameRound.question
        : null;
      state.gameRound = createFillRoundState(combinedPack, { prevQuestion });
    }
  } else if (variant === 'reverse') {
    if (roundKind === 'image') {
      const prevPromptUrl = state.gameRound?.variant === 'reverse' && state.gameRound?.mode === 'image'
        ? state.gameRound.question?.url
        : null;
      state.gameRound = createReverseImageRoundState(combinedPack, { prevPromptUrl });
    } else {
      const prevPrompt = state.gameRound?.variant === 'reverse' && state.gameRound?.mode === 'text'
        ? state.gameRound.question
        : null;
      state.gameRound = createReverseRoundState(combinedPack, {
        promptCount: state.gameReverseCount,
        prevPrompt,
      });
    }
  } else {
    const prevQuestion = (state.gameRound?.variant ?? 'normal') === 'normal' && state.gameRound?.mode === roundKind
      ? state.gameRound.question
      : null;
    state.gameRound = roundKind === 'image'
      ? createImageRoundState(combinedPack, { prevQuestion })
      : createRoundState(combinedPack, { prevQuestion });
  }
  state.gameFillRenderKey = '';
  savePlaySession(getSessionStore(), sessionKey, state.gameRound);
  bumpHandDeal();
  return state.gameRound;
}

function openGameView() {
  const activeMode = resolvePreferredGameMode(state.pack);
  const activeVar = preferredVariantForPack(state.pack, activeMode);
  if (activeVar) {
    state.gameMode = activeMode;
    if (!isCombinedPlayable(getSelectedGameEntries().map((e) => e.pack), state.gameMode, state.gameVariant)
      || !state.gameSelectedPackIds.includes(state.entry.id)) {
      state.gameVariant = activeVar;
      state.gameSelectedPackIds = [state.entry.id];
    }
  } else if (!syncGameSelection()) {
    toast('目前沒有可試玩的卡包，請先新增至少 1 張題目／答案／情境／圖片卡！');
    return;
  }
  state.view = 'game';
  document.body.classList.add('is-game-view');
  document.querySelector('.topbar')?.classList.remove('topbar-hidden');
  document.querySelector('.layout').hidden = true;
  document.querySelector('.footer').hidden = true;
  $('game-view').hidden = false;
  $('btn-play').textContent = '✎ 返回編輯器';
  $('btn-play').classList.add('active');
  closeGameModePopover();
  closeGamePackPopover();
  ensureGameRound();
  bumpHandDeal();
  renderGameView();
}

function closeGameView() {
  closeGameModePopover();
  closeGamePackPopover();
  state.gameHoverHandIndex = null;
  state.view = 'editor';
  document.body.classList.remove('is-game-view');
  document.querySelector('.topbar')?.classList.remove('topbar-hidden');
  $('game-view').hidden = true;
  document.querySelector('.layout').hidden = false;
  document.querySelector('.footer').hidden = false;
  $('btn-play').textContent = '▶ 開始試玩';
  $('btn-play').classList.remove('active');
}

function toggleGameView() {
  if (state.view === 'game') closeGameView();
  else openGameView();
}

function closeGameModePopover() {
  const pop = $('game-mode-popover');
  const btn = $('game-mode-btn');
  if (pop) pop.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function openGameModePopover() {
  closeGamePackPopover();
  renderGameModePopover();
  $('game-mode-popover').hidden = false;
  $('game-mode-btn').setAttribute('aria-expanded', 'true');
}

function toggleGameModePopover() {
  if ($('game-mode-popover').hidden) openGameModePopover();
  else closeGameModePopover();
}

function renderGameModePopover() {
  for (const btn of $('game-mode-grid').querySelectorAll('.game-mode-option')) {
    const mode = btn.dataset.playMode;
    const variant = btn.dataset.playVariant || 'normal';
    const entries = entriesForGameMode(mode).map((e) => e.pack);
    const canPlay = isCombinedPlayable(entries, mode, variant);
    btn.disabled = !canPlay;
    btn.setAttribute('aria-pressed', String(state.gameMode === mode && state.gameVariant === variant));
    btn.title = canPlay ? '' : '沒有足夠的同模式卡包可遊玩此模式';
  }
}

function closeGamePackPopover() {
  const pop = $('game-pack-popover');
  const btn = $('game-pack-btn');
  if (pop) pop.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function openGamePackPopover() {
  closeGameModePopover();
  state.gamePopoverDraftIds = [...state.gameSelectedPackIds];
  renderGamePackPopover();
  $('game-pack-popover').hidden = false;
  $('game-pack-btn').setAttribute('aria-expanded', 'true');
}

function toggleGamePackPopover() {
  if ($('game-pack-popover').hidden) openGamePackPopover();
  else closeGamePackPopover();
}

function renderGamePackPopover() {
  const mode = state.gameMode;
  const titleMap = { text: '選擇經典卡包', image: '選擇簡報卡包', gif: '選擇動圖卡包' };
  $('game-pack-popover-title').textContent = titleMap[mode] ?? '選擇卡包';

  const entries = entriesForGameMode(mode);
  const draftSet = new Set(state.gamePopoverDraftIds);
  const list = $('game-pack-list');

  if (!entries.length) {
    const emptyLabel = mode === 'gif' ? '目前沒有動圖模式卡包' : (mode === 'image' ? '目前沒有簡報模式卡包' : '目前沒有經典模式卡包');
    list.replaceChildren(el('p', { class: 'game-pack-empty', textContent: emptyLabel }));
  } else {
    list.replaceChildren(...entries.map((e) => {
      const hasAny = packHasAnyCard(e.pack, mode);
      const cb = el('input', {
        type: 'checkbox',
        checked: hasAny && draftSet.has(e.id),
        disabled: !hasAny,
      });
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (!state.gamePopoverDraftIds.includes(e.id)) state.gamePopoverDraftIds.push(e.id);
        } else {
          state.gamePopoverDraftIds = state.gamePopoverDraftIds.filter((id) => id !== e.id);
        }
        updateGamePopoverSummary();
      });
      return el('label', { class: `game-pack-option${hasAny ? '' : ' disabled'}` },
        el('span', { class: 'game-pack-option-left' },
          cb,
          el('span', { class: 'game-pack-option-name', textContent: packDisplayName(e.pack) })),
        el('span', { class: 'game-pack-option-meta', textContent: hasAny ? packCountsText(e.pack) : '無卡牌' }),
      );
    }));
  }
  updateGamePopoverSummary();
}

function updateGamePopoverSummary() {
  const mode = state.gameMode;
  const variant = state.gameVariant;
  const media = isMediaGameMode(mode);
  const validIds = new Set(entriesForGameMode(mode).filter((e) => packHasAnyCard(e.pack, mode)).map((e) => e.id));
  const selectedIds = state.gamePopoverDraftIds.filter((id) => validIds.has(id));
  const selectedPacks = state.library.entries
    .filter((e) => selectedIds.includes(e.id))
    .map((e) => e.pack);
  const combined = combinePlayablePacks(selectedPacks, mode);
  const ready = isCombinedPlayable(selectedPacks, mode, variant);
  const countText = media
    ? `${combined.imageQuestions.length} 情・${combined.imageAnswers.length} 圖`
    : `${combined.questions.length} 題・${combined.answers.length} 答`;
  let needText = '需同時有題目與答案';
  if (variant === 'prompt') needText = media ? '需至少 1 張圖片／動圖' : '需至少 1 張答案卡';
  else if (variant === 'fill') needText = media ? '需至少 1 張圖片／動圖' : '需至少 1 張題目卡';
  $('game-pack-summary').textContent = selectedIds.length
    ? (ready ? `已選 ${selectedIds.length} 包・${countText}` : `${needText}（${countText}）`)
    : '請至少選擇 1 個卡包';
  $('game-pack-apply').disabled = !ready;
}

function renderGamePackButton() {
  const count = state.gameSelectedPackIds.length;
  $('game-mode-label').textContent = gameModeDisplayName(state.gameMode, state.gameVariant);
  $('game-title').textContent = `📦 選卡包 (${count})`;
}

function renderColoredSpan(raw, className = '') {
  const parsed = parseColoredText(raw);
  const segs = parsed.segments.filter((s) => s.text.length > 0);
  if (segs.length <= 1) {
    const seg = segs[0] ?? { text: parsed.text, color: parsed.color };
    const span = el('span', { class: className, textContent: seg.text });
    if (seg.color) span.style.color = seg.color;
    return span;
  }
  const container = el('span', { class: className });
  for (const seg of segs) {
    const part = el('span', { textContent: seg.text });
    if (seg.color) part.style.color = seg.color;
    container.append(part);
  }
  return container;
}

function renderFilledQuestionNodes(question, answers, { isPreview = false } = {}) {
  const blanks = questionBlankCount(question);
  const parts = [];
  const plainPieces = [];
  if (question.segmentA) {
    parts.push(el('span', { textContent: question.segmentA }));
    plainPieces.push(question.segmentA);
  }
  const ans0 = answers[0] ?? '';
  parts.push(el('span', { class: `game-slot filled${isPreview ? ' preview' : ''}` }, renderColoredSpan(ans0)));
  plainPieces.push(parseColoredText(ans0).text);
  if (question.segmentB) {
    parts.push(el('span', { textContent: question.segmentB }));
    plainPieces.push(question.segmentB);
  }
  if (blanks === 2 && answers.length > 1) {
    const ans1 = answers[1] ?? '';
    parts.push(el('span', { class: `game-slot filled${isPreview ? ' preview' : ''}` }, renderColoredSpan(ans1)));
    plainPieces.push(parseColoredText(ans1).text);
    if (question.segmentC) {
      parts.push(el('span', { textContent: question.segmentC }));
      plainPieces.push(question.segmentC);
    }
  }
  return { parts, plainText: plainPieces.join('') };
}

function createSlotElement(answer, slotIndex, isActive, isSubmitted, justPlaced = false) {
  if (answer !== null && answer !== undefined) {
    const span = renderColoredSpan(answer);
    const node = el('button', {
      type: 'button',
      class: `game-slot filled${isSubmitted ? '' : ' removable'}${justPlaced ? ' just-placed' : ''}`,
      disabled: isSubmitted,
      title: isSubmitted ? '' : '點擊將此卡牌退回手牌',
    }, span);
    if (!isSubmitted) {
      node.addEventListener('click', () => {
        if (removeSlotAnswer(state.gameRound, slotIndex)) {
          savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
          renderGameView();
        }
      });
    }
    return node;
  }
  return el('span', {
    class: `game-slot ${isActive ? 'empty-active' : 'empty-waiting'}`,
    textContent: isActive ? '請選卡' : '＿＿',
  });
}

function createImageSlotElement(card, isActive, isSubmitted, justPlaced = false) {
  if (card && typeof card === 'object' && card.url) {
    const img = el('img', { src: card.url, alt: '已選圖片卡' });
    const node = el('button', {
      type: 'button',
      class: `game-slot game-image-slot filled${isSubmitted ? '' : ' removable'}${justPlaced ? ' just-placed' : ''}`,
      disabled: isSubmitted,
      title: isSubmitted ? '' : '點擊將此圖片卡退回手牌',
    }, img);
    if (!isSubmitted) {
      node.addEventListener('click', () => {
        if (removeSlotAnswer(state.gameRound, 0)) {
          savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
          renderGameView();
        }
      });
    }
    return node;
  }
  return el('span', {
    class: `game-slot game-image-slot ${isActive ? 'empty-active' : 'empty-waiting'}`,
    textContent: isActive ? '點擊下方圖片卡填入' : '等待填空',
  });
}

function renderGameWhiteboard() {
  const placedSlot = state.gameJustPlacedSlot;
  state.gameJustPlacedSlot = -1;
  const round = state.gameRound;
  const sentence = $('game-sentence');
  if (!round) {
    sentence.style.setProperty('--board-font-size', '1.6rem');
    sentence.replaceChildren(el('span', { textContent: '卡牌不足，請點擊「選卡包」或返回編輯器新增卡牌！' }));
    return;
  }
  const mode = state.gameMode;
  const media = isMediaGameMode(mode);
  const variant = round.variant ?? (round.reverse ? 'reverse' : 'normal');
  const { question, blanksCount, selectedAnswers, isSubmitted, hand } = round;

  if (variant === 'prompt') {
    if (media) {
      const promptText = String(question ?? '').trim();
      const fontSize = computeWhiteboardFontSize(promptText || '請輸入情境', { isImage: true });
      sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
      const prompt = el('div', {
        class: `game-image-prompt${promptText ? '' : ' is-placeholder'}`,
        textContent: promptText || '在上方輸入自訂情境，再點擊下方卡片',
      });
      prompt.style.setProperty('--board-font-size', `${fontSize}rem`);
      const slot = createImageSlotElement(selectedAnswers[0], !isSubmitted && selectedAnswers[0] === null, isSubmitted, placedSlot === 0);
      sentence.replaceChildren(el('div', { class: 'game-image-question-wrap' }, prompt, slot));
      return;
    }
    if (!question) {
      sentence.style.setProperty('--board-font-size', '1.45rem');
      sentence.replaceChildren(el('span', {
        class: 'game-prompt-placeholder',
        textContent: '在上方輸入自訂填空題（例如：今天的___讓人想___。），再點擊下方手牌填空',
      }));
      return;
    }
    const firstEmpty = selectedAnswers.findIndex((a) => a === null);
    const parts = [];
    const plainPieces = [];
    if (question.segmentA) {
      parts.push(el('span', { textContent: question.segmentA }));
      plainPieces.push(question.segmentA);
    }
    parts.push(createSlotElement(selectedAnswers[0], 0, !isSubmitted && firstEmpty === 0, isSubmitted, placedSlot === 0));
    plainPieces.push(selectedAnswers[0] !== null ? parseColoredText(selectedAnswers[0]).text : '＿＿＿');
    if (question.segmentB) {
      parts.push(el('span', { textContent: question.segmentB }));
      plainPieces.push(question.segmentB);
    }
    if (blanksCount === 2) {
      parts.push(createSlotElement(selectedAnswers[1], 1, !isSubmitted && firstEmpty === 1, isSubmitted, placedSlot === 1));
      plainPieces.push(selectedAnswers[1] !== null ? parseColoredText(selectedAnswers[1]).text : '＿＿＿');
      if (question.segmentC) {
        parts.push(el('span', { textContent: question.segmentC }));
        plainPieces.push(question.segmentC);
      }
    }
    const fontSize = computeWhiteboardFontSize(plainPieces.join(''), { isImage: false });
    sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
    sentence.replaceChildren(...parts);
    return;
  }

  if (variant === 'fill') {
    if (media) {
      const imgUrl = String(question?.url ?? '');
      const imgNode = el('img', { src: imgUrl, alt: '題目圖片卡' });
      const frame = el('div', { class: 'game-reverse-img-frame' }, imgNode);
      const caption = String(selectedAnswers[0] ?? '').trim();
      let slot;
      if (isSubmitted) {
        const fs = computeWhiteboardFontSize(caption, { isImage: true });
        sentence.style.setProperty('--board-font-size', `${fs}rem`);
        slot = el('div', { class: 'game-reverse-scenario-slot filled', textContent: caption });
      } else if (caption) {
        const fs = computeWhiteboardFontSize(caption, { isImage: true });
        sentence.style.setProperty('--board-font-size', `${fs}rem`);
        slot = el('div', { class: 'game-reverse-scenario-slot preview', textContent: caption });
      } else {
        sentence.style.setProperty('--board-font-size', '1.45rem');
        slot = el('div', { class: 'game-reverse-scenario-slot', textContent: mode === 'gif' ? '在下方輸入動圖配文' : '在下方輸入圖片配文' });
      }
      sentence.replaceChildren(el('div', { class: 'game-reverse-img-stage' }, slot, frame));
      return;
    }

    const parts = [];
    const plainPieces = [];
    const makeFillSlot = (idx) => {
      const val = String(selectedAnswers[idx] ?? '').trim();
      if (val) {
        plainPieces.push(val);
        return el('span', { class: 'game-slot filled', textContent: val });
      }
      plainPieces.push('＿＿＿');
      return el('span', { class: 'game-slot empty-active', textContent: `填空 ${idx + 1}` });
    };
    if (question.segmentA) {
      parts.push(el('span', { textContent: question.segmentA }));
      plainPieces.push(question.segmentA);
    }
    parts.push(makeFillSlot(0));
    if (question.segmentB) {
      parts.push(el('span', { textContent: question.segmentB }));
      plainPieces.push(question.segmentB);
    }
    if (blanksCount === 2) {
      parts.push(makeFillSlot(1));
      if (question.segmentC) {
        parts.push(el('span', { textContent: question.segmentC }));
        plainPieces.push(question.segmentC);
      }
    }
    const fontSize = computeWhiteboardFontSize(plainPieces.join(''), { isImage: false });
    sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
    sentence.replaceChildren(...parts);
    return;
  }

  if (question === null || question === undefined) {
    sentence.style.setProperty('--board-font-size', '1.6rem');
    sentence.replaceChildren(el('span', { textContent: '卡牌不足，請點擊「選卡包」或返回編輯器新增卡牌！' }));
    return;
  }

  if (variant === 'reverse') {
    const picked = selectedAnswers[0];
    const hoverItem = (picked === null && !isSubmitted && state.gameHoverHandIndex !== null)
      ? hand[state.gameHoverHandIndex]
      : null;

    if (media) {
      const imgUrl = String(question?.url ?? '');
      const imgNode = el('img', { src: imgUrl, alt: '題目圖片卡' });
      const frame = el('div', { class: 'game-reverse-img-frame' }, imgNode);

      let slot;
      if (picked !== null) {
        const text = String(picked);
        const fs = computeWhiteboardFontSize(text, { isImage: true });
        sentence.style.setProperty('--board-font-size', `${fs}rem`);
        slot = el('button', {
          type: 'button',
          class: `game-reverse-scenario-slot filled${placedSlot === 0 ? ' just-placed' : ''}`,
          disabled: isSubmitted,
          title: isSubmitted ? '' : '點擊將此情境卡退回手牌',
          textContent: text,
        });
        if (!isSubmitted) {
          slot.addEventListener('click', () => {
            if (removeSlotAnswer(state.gameRound, 0)) {
              state.gameHoverHandIndex = null;
              savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
              renderGameView();
            }
          });
        }
      } else if (hoverItem !== null) {
        const text = String(hoverItem);
        const fs = computeWhiteboardFontSize(text, { isImage: true });
        sentence.style.setProperty('--board-font-size', `${fs}rem`);
        slot = el('div', { class: 'game-reverse-scenario-slot preview', textContent: text });
      } else {
        sentence.style.setProperty('--board-font-size', '1.6rem');
        slot = el('div', { class: 'game-reverse-scenario-slot', textContent: '滑鼠移至下方情境卡預覽，點擊選定' });
      }
      sentence.replaceChildren(el('div', { class: 'game-reverse-img-stage' }, slot, frame));
      return;
    }

    // 一般反轉
    const promptAnswers = Array.isArray(question) ? question : [String(question)];
    const activeQ = picked ?? hoverItem;
    if (activeQ) {
      const isPreview = picked === null;
      const { parts, plainText } = renderFilledQuestionNodes(activeQ, promptAnswers, { isPreview });
      const fontSize = computeWhiteboardFontSize(plainText, { isImage: false });
      sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
      if (isPreview) {
        sentence.replaceChildren(el('div', { class: 'game-reverse-preview game-reverse-prompt-wrap' }, ...parts));
      } else {
        const btn = el('button', {
          type: 'button',
          class: `game-reverse-picked-btn${placedSlot === 0 ? ' just-placed' : ''}`,
          disabled: isSubmitted,
          title: isSubmitted ? '' : '點擊將此題目卡退回手牌',
        }, ...parts);
        if (!isSubmitted) {
          btn.addEventListener('click', () => {
            if (removeSlotAnswer(state.gameRound, 0)) {
              state.gameHoverHandIndex = null;
              savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
              renderGameView();
            }
          });
        }
        sentence.replaceChildren(btn);
      }
      return;
    }

    const nodes = [];
    const plain = promptAnswers.map((a) => parseColoredText(a).text).join(' ； ');
    const fontSize = computeWhiteboardFontSize(plain, { isImage: false });
    sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
    promptAnswers.forEach((ans, i) => {
      if (i > 0) nodes.push(el('span', { class: 'game-reverse-prompt-sep', textContent: '；' }));
      nodes.push(el('span', { class: 'game-reverse-ans-chip' }, renderColoredSpan(ans)));
    });
    sentence.replaceChildren(el('div', { class: 'game-reverse-prompt-wrap' }, ...nodes));
    return;
  }

  // 正向模式
  if (media) {
    const promptText = String(question);
    const fontSize = computeWhiteboardFontSize(promptText, { isImage: true });
    sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
    const prompt = el('div', { class: 'game-image-prompt', textContent: promptText });
    prompt.style.setProperty('--board-font-size', `${fontSize}rem`);
    const slot = createImageSlotElement(selectedAnswers[0], !isSubmitted && selectedAnswers[0] === null, isSubmitted, placedSlot === 0);
    sentence.replaceChildren(el('div', { class: 'game-image-question-wrap' }, prompt, slot));
    return;
  }

  const firstEmpty = selectedAnswers.findIndex((a) => a === null);
  const parts = [];
  const plainPieces = [];
  if (question.segmentA) {
    parts.push(el('span', { textContent: question.segmentA }));
    plainPieces.push(question.segmentA);
  }
  parts.push(createSlotElement(selectedAnswers[0], 0, !isSubmitted && firstEmpty === 0, isSubmitted, placedSlot === 0));
  plainPieces.push(selectedAnswers[0] !== null ? parseColoredText(selectedAnswers[0]).text : '＿＿＿');
  if (question.segmentB) {
    parts.push(el('span', { textContent: question.segmentB }));
    plainPieces.push(question.segmentB);
  }
  if (blanksCount === 2) {
    parts.push(createSlotElement(selectedAnswers[1], 1, !isSubmitted && firstEmpty === 1, isSubmitted, placedSlot === 1));
    plainPieces.push(selectedAnswers[1] !== null ? parseColoredText(selectedAnswers[1]).text : '＿＿＿');
    if (question.segmentC) {
      parts.push(el('span', { textContent: question.segmentC }));
      plainPieces.push(question.segmentC);
    }
  }
  const fontSize = computeWhiteboardFontSize(plainPieces.join(''), { isImage: false });
  sentence.style.setProperty('--board-font-size', `${fontSize}rem`);
  sentence.replaceChildren(...parts);
}

function renderGameFillInputs(round) {
  const container = $('game-fill-fields');
  if (!container || !round) return;
  const media = isMediaGameMode(state.gameMode);
  const key = `${getGameSessionKey()}:${round.blanksCount}:${media ? (round.question?.url ?? '') : questionToText(round.question)}`;
  if (state.gameFillRenderKey === key && container.children.length === round.blanksCount) return;
  state.gameFillRenderKey = key;

  const nodes = Array.from({ length: round.blanksCount }, (_, idx) => {
    const labelText = media
      ? (state.gameMode === 'gif' ? '輸入動圖配文' : '輸入圖片配文')
      : (round.blanksCount === 2 ? `第 ${idx + 1} 格填詞` : '輸入你的答案');
    const input = el('input', {
      type: 'text',
      class: 'game-fill-input',
      value: String(round.selectedAnswers?.[idx] ?? ''),
      placeholder: media ? '寫一句配文…' : '自由填入任何詞語…',
      autocomplete: 'off',
      'aria-label': labelText,
    });
    input.addEventListener('input', () => {
      if (!state.gameRound || state.gameRound.isSubmitted) return;
      state.gameRound.selectedAnswers[idx] = input.value;
      renderGameWhiteboard();
      $('game-submit').disabled = !canSubmitRound(state.gameRound);
      savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (idx + 1 < round.blanksCount) {
        const nextInput = container.querySelectorAll('.game-fill-input')[idx + 1];
        if (nextInput) nextInput.focus();
      } else if (canSubmitRound(state.gameRound)) {
        $('game-submit').click();
      }
    });
    return el('label', { class: 'game-fill-field' },
      el('span', { class: 'game-fill-label', textContent: labelText }),
      input,
    );
  });
  container.replaceChildren(...nodes);
}

function renderGameView() {
  if (state.view !== 'game') return;
  syncGameSelection();
  renderGamePackButton();

  const mode = state.gameMode;
  const variant = state.gameVariant;
  const media = isMediaGameMode(mode);
  const roundKind = media ? 'image' : 'text';

  if (variant === 'prompt') {
    $('game-refresh-question').textContent = '✕ 清空';
    $('game-redraw-hand').hidden = false;
  } else if (variant === 'fill') {
    $('game-refresh-question').textContent = mode === 'gif' ? '↻ 換動圖' : (mode === 'image' ? '↻ 換圖片' : '↻ 換題');
    $('game-redraw-hand').hidden = true;
  } else if (variant === 'reverse') {
    $('game-refresh-question').textContent = mode === 'gif' ? '↻ 換動圖' : (mode === 'image' ? '↻ 換圖片' : '↻ 換答案');
    $('game-redraw-hand').hidden = false;
  } else {
    $('game-refresh-question').textContent = media ? '↻ 換情境' : '↻ 換題';
    $('game-redraw-hand').hidden = false;
  }

  const revCountWrap = $('game-reverse-count-wrap');
  if (variant === 'reverse' && !media) {
    const avail = getReverseTextAvailability(getCombinedGamePack());
    revCountWrap.hidden = false;
    $('game-reverse-1').disabled = !avail.canOne;
    $('game-reverse-2').disabled = !avail.canTwo;
    $('game-reverse-1').setAttribute('aria-pressed', String(state.gameReverseCount === 1));
    $('game-reverse-2').setAttribute('aria-pressed', String(state.gameReverseCount === 2));
  } else {
    revCountWrap.hidden = true;
  }

  const storageKey = getGameStorageKey();
  const historyRecords = loadPlayHistory(storage, storageKey);
  $('game-history-count').textContent = historyRecords.length;

  const round = state.gameRound && (state.gameRound.mode ?? 'text') === roundKind &&
      (state.gameRound.variant ?? (state.gameRound.reverse ? 'reverse' : 'normal')) === variant &&
      (variant !== 'reverse' || media || state.gameRound.promptCount === state.gameReverseCount)
    ? state.gameRound
    : ensureGameRound();

  const handWrap = $('game-hand');
  const handTop = $('game-hand-top');
  const handBottom = $('game-hand-bottom');
  const promptBar = $('game-prompt-bar');
  const fillStage = $('game-fill-stage');
  if (!round || (variant !== 'prompt' && (round.question === null || round.question === undefined))) {
    renderGameWhiteboard();
    promptBar.hidden = true;
    fillStage.hidden = true;
    handWrap.hidden = false;
    handTop.replaceChildren();
    handBottom.replaceChildren();
    handTop.hidden = true;
    handBottom.hidden = true;
    handWrap.classList.remove('game-image-hand');
    $('game-submit').hidden = false;
    $('game-submit').disabled = true;
    $('game-next').hidden = true;
    $('game-save-image').hidden = true;
    return;
  }

  renderGameWhiteboard();

  const { selectedAnswers, isSubmitted, hand } = round;
  document.querySelector('.game-whiteboard')?.classList.toggle('is-submitted', Boolean(isSubmitted));

  // 命題系列輸入列
  if (variant === 'prompt' && !isSubmitted) {
    promptBar.hidden = false;
    const pInput = $('game-prompt-input');
    pInput.placeholder = media ? '輸入自訂情境文字…' : '輸入自訂填空題（用 ___ 表示空格）…';
    if (document.activeElement !== pInput) pInput.value = String(round.promptInput ?? '');
    $('game-prompt-insert-blank').hidden = media;
    const hint = $('game-prompt-hint');
    if (state.gamePromptError) {
      hint.textContent = state.gamePromptError;
      hint.hidden = false;
    } else {
      hint.hidden = true;
      hint.textContent = '';
    }
  } else {
    promptBar.hidden = true;
  }

  const shouldAnimateDeal = state.gameLastRenderedDealSeq !== state.gameHandDealSeq;
  state.gameLastRenderedDealSeq = state.gameHandDealSeq;
  $('game-refresh-question').disabled = isSubmitted || (variant === 'prompt' && !String(round.promptInput ?? '').trim());
  $('game-redraw-hand').disabled = isSubmitted;
  $('game-reverse-1').disabled = isSubmitted || (variant === 'reverse' && !media ? !getReverseTextAvailability(getCombinedGamePack()).canOne : false);
  $('game-reverse-2').disabled = isSubmitted || (variant === 'reverse' && !media ? !getReverseTextAvailability(getCombinedGamePack()).canTwo : false);
  $('game-submit').hidden = isSubmitted;
  $('game-submit').disabled = !canSubmitRound(round);
  $('game-next').hidden = !isSubmitted;
  $('game-save-image').hidden = !isSubmitted;

  // 填詞系列自由輸入區（不顯示手牌）
  if (variant === 'fill') {
    handWrap.hidden = true;
    handTop.hidden = true;
    handBottom.hidden = true;
    fillStage.hidden = isSubmitted;
    if (!isSubmitted) renderGameFillInputs(round);
    return;
  }

  fillStage.hidden = true;
  handWrap.hidden = false;

  const slotsFull = variant === 'prompt' && !media
    ? (!round.question || selectedAnswers.length === 0 || selectedAnswers.every((a) => a !== null))
    : selectedAnswers.every((a) => a !== null);
  const handIsImages = media && variant !== 'reverse';
  handWrap.classList.toggle('game-image-hand', handIsImages);

  let cardNodes;
  if (handIsImages) {
    cardNodes = hand.map((card, idx) => {
      const loadingHint = el('div', { class: 'img-loading', textContent: '載入中…' });
      const img = el('img', { src: card?.url ?? '', alt: `圖片手牌 ${idx + 1}`, loading: 'lazy' });
      img.addEventListener('load', () => {
        img.classList.add('loaded');
        loadingHint.hidden = true;
      });
      img.addEventListener('error', () => {
        loadingHint.hidden = false;
        loadingHint.textContent = '載入失敗';
      });
      const cardBtn = el('button', {
        type: 'button',
        class: `game-answer-card game-image-card${shouldAnimateDeal ? ' dealing' : ''}`,
        disabled: isSubmitted || slotsFull,
      }, loadingHint, img);
      if (shouldAnimateDeal) cardBtn.style.setProperty('--card-i', String(idx));
      cardBtn.addEventListener('click', () => {
        const targetSlot = state.gameRound.selectedAnswers.findIndex((a) => a === null);
        if (selectHandAnswer(state.gameRound, idx)) {
          state.gameJustPlacedSlot = targetSlot;
          savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
          renderGameView();
        }
      });
      return cardBtn;
    });
  } else if (variant === 'reverse') {
    cardNodes = hand.map((item, idx) => {
      const text = media ? String(item) : questionToText(item);
      const lenCls = text.length > 64 ? ' is-very-long' : (text.length > 28 ? ' is-long' : '');
      const span = el('span', { class: 'game-card-text', textContent: text });
      const cardBtn = el('button', {
        type: 'button',
        class: `game-answer-card${lenCls}${shouldAnimateDeal ? ' dealing' : ''}`,
        disabled: isSubmitted || slotsFull,
        title: text.length > 28 ? text : '',
      }, span);
      if (shouldAnimateDeal) cardBtn.style.setProperty('--card-i', String(idx));
      const setHover = (on) => {
        if (isSubmitted || slotsFull) return;
        const next = on ? idx : (state.gameHoverHandIndex === idx ? null : state.gameHoverHandIndex);
        if (state.gameHoverHandIndex === next) return;
        state.gameHoverHandIndex = next;
        renderGameWhiteboard();
      };
      cardBtn.addEventListener('mouseenter', () => setHover(true));
      cardBtn.addEventListener('mouseleave', () => setHover(false));
      cardBtn.addEventListener('focus', () => setHover(true));
      cardBtn.addEventListener('blur', () => setHover(false));
      cardBtn.addEventListener('click', () => {
        const targetSlot = state.gameRound.selectedAnswers.findIndex((a) => a === null);
        if (selectHandAnswer(state.gameRound, idx)) {
          state.gameJustPlacedSlot = targetSlot;
          state.gameHoverHandIndex = null;
          savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
          renderGameView();
        }
      });
      return cardBtn;
    });
  } else {
    cardNodes = hand.map((ans, idx) => {
      const parsed = parseColoredText(ans);
      const lenCls = parsed.text.length > 64 ? ' is-very-long' : (parsed.text.length > 28 ? ' is-long' : '');
      const span = renderColoredSpan(ans, 'game-card-text');
      const cardBtn = el('button', {
        type: 'button',
        class: `game-answer-card${lenCls}${shouldAnimateDeal ? ' dealing' : ''}`,
        disabled: isSubmitted || slotsFull,
        title: parsed.text.length > 28 ? parsed.text : '',
      }, span);
      if (shouldAnimateDeal) cardBtn.style.setProperty('--card-i', String(idx));
      cardBtn.addEventListener('click', () => {
        const targetSlot = state.gameRound.selectedAnswers.findIndex((a) => a === null);
        if (selectHandAnswer(state.gameRound, idx)) {
          state.gameJustPlacedSlot = targetSlot;
          savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
          renderGameView();
        }
      });
      return cardBtn;
    });
  }

  // 手機窄螢幕：單頁 2 + 3×3（共 11 張，免滑動）；桌面寬螢幕：雙排 5 + 6
  const isMobilePlay = window.matchMedia('(max-width: 720px)').matches;
  if (isMobilePlay) {
    if (cardNodes.length > 9) {
      const topCount = cardNodes.length - 9;
      handTop.hidden = false;
      handBottom.hidden = false;
      handTop.replaceChildren(...cardNodes.slice(0, topCount));
      handBottom.replaceChildren(...cardNodes.slice(topCount));
    } else {
      handTop.hidden = true;
      handTop.replaceChildren();
      handBottom.hidden = cardNodes.length === 0;
      handBottom.replaceChildren(...cardNodes);
    }
  } else if (cardNodes.length > 5) {
    handTop.hidden = false;
    handBottom.hidden = false;
    handTop.replaceChildren(...cardNodes.slice(0, 5));
    handBottom.replaceChildren(...cardNodes.slice(5));
  } else {
    handTop.hidden = true;
    handTop.replaceChildren();
    handBottom.hidden = cardNodes.length === 0;
    handBottom.replaceChildren(...cardNodes);
  }
}

async function downloadRecordImage(record) {
  try {
    const label = getGamePackLabel();
    const isImage = record?.mode === 'image' || typeof record?.question === 'string';
    const dataUrl = isImage
      ? await renderImageRecordToDataUrl(record, { packLabel: label })
      : renderRecordToDataUrl(record, { packLabel: label });
    const a = el('a', {
      href: dataUrl,
      download: `填空派對-${safeFilename(label)}-${record.timestamp || Date.now()}.jpg`,
    });
    document.body.append(a);
    a.click();
    a.remove();
    toast('已下載造句圖片');
  } catch (err) {
    toast(`儲存圖片失敗：${err.message}`);
  }
}

function renderPlayHistoryModal() {
  const storageKey = getGameStorageKey();
  const records = loadPlayHistory(storage, storageKey);
  $('dlg-play-history-title').textContent = `試玩歷史紀錄 — ${getGamePackLabel()}`;
  $('play-history-empty').hidden = records.length > 0;
  $('play-history-clear').disabled = records.length === 0;
  $('play-history-list').replaceChildren(...records.map((rec) => {
    const isImage = rec?.mode === 'image' || typeof rec?.question === 'string';
    let body;
    if (isImage) {
      const imgUrl = String(rec.answers?.[0]?.url ?? '');
      body = el('div', { class: 'game-image-question-wrap' },
        el('div', { class: 'play-history-sentence', textContent: String(rec.question ?? '') }),
        imgUrl
          ? el('div', { class: 'play-history-img-wrap' },
              el('img', { src: imgUrl, alt: '答案圖片', class: 'play-history-img', loading: 'lazy' }))
          : el('span', { class: 'hint', textContent: '（無圖片）' }),
      );
    } else {
      const q = rec.question ?? { segmentA: '', segmentB: '', segmentC: '' };
      const sentence = el('div', { class: 'play-history-sentence' });
      if (q.segmentA) sentence.append(el('span', { textContent: q.segmentA }));
      sentence.append(renderColoredSpan(rec.answers?.[0] ?? '', 'play-history-ans'));
      if (q.segmentB) sentence.append(el('span', { textContent: q.segmentB }));
      if (questionBlankCount(q) === 2 && (rec.answers?.length ?? 0) > 1) {
        sentence.append(renderColoredSpan(rec.answers[1] ?? '', 'play-history-ans'));
        if (q.segmentC) sentence.append(el('span', { textContent: q.segmentC }));
      }
      body = sentence;
    }

    const saveBtn = el('button', { type: 'button', textContent: '⬇ 儲存為圖片' });
    saveBtn.addEventListener('click', () => downloadRecordImage(rec));

    const timeText = rec.timestamp
      ? new Date(rec.timestamp).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
      : '';
    const recPackMode = rec?.packMode ?? (isImage ? 'image' : 'text');
    const recVariant = rec?.variant ?? (rec?.reverse ? 'reverse' : 'normal');
    const modeTag = `${getPlayModeLabel(recPackMode, recVariant)}・`;
    const foot = el('div', { class: 'play-history-foot' },
      el('span', { textContent: `${modeTag}${timeText}` }),
      saveBtn,
    );
    return el('li', { class: 'play-history-item' }, body, foot);
  }));
}

function bindGameMode() {
  $('btn-play').addEventListener('click', toggleGameView);
  $('game-back').addEventListener('click', closeGameView);
  $('game-mode-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleGameModePopover();
  });
  $('game-mode-close').addEventListener('click', closeGameModePopover);
  $('game-mode-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('.game-mode-option');
    if (!btn || btn.disabled) return;
    const nextMode = btn.dataset.playMode;
    const nextVariant = btn.dataset.playVariant || 'normal';
    const modeChanged = nextMode !== state.gameMode;
    const varChanged = nextVariant !== state.gameVariant;
    closeGameModePopover();
    if (!modeChanged && !varChanged) return;

    state.gameMode = nextMode;
    state.gameVariant = nextVariant;
    state.gameHoverHandIndex = null;
    state.gamePromptError = null;
    if (modeChanged || !isCombinedPlayable(getSelectedGameEntries().map((x) => x.pack), nextMode, nextVariant)) {
      const withCards = entriesForGameMode(nextMode).filter((x) => packHasAnyCard(x.pack, nextMode));
      const singlePlayable = withCards.filter((x) => isCombinedPlayable([x.pack], nextMode, nextVariant));
      if (singlePlayable.some((x) => x.id === state.entry.id)) {
        state.gameSelectedPackIds = [state.entry.id];
      } else if (singlePlayable.length > 0) {
        state.gameSelectedPackIds = [singlePlayable[0].id];
      } else {
        state.gameSelectedPackIds = withCards.map((x) => x.id);
      }
    }
    state.gameRound = null;
    ensureGameRound();
    bumpHandDeal();
    renderGameView();
    triggerWhiteboardAnim('refresh');
  });
  const promptInput = $('game-prompt-input');
  const applyPromptInput = () => {
    if (!state.gameRound || state.gameRound.variant !== 'prompt' || state.gameRound.isSubmitted) return;
    const res = updatePromptRoundInput(state.gameRound, promptInput.value);
    state.gamePromptError = res.error;
    savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
    renderGameView();
  };
  promptInput.addEventListener('input', applyPromptInput);
  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (canSubmitRound(state.gameRound)) $('game-submit').click();
      else promptInput.blur();
    }
  });
  $('game-prompt-insert-blank').addEventListener('click', () => {
    if (!state.gameRound || state.gameRound.variant !== 'prompt' || state.gameRound.isSubmitted) return;
    const start = promptInput.selectionStart ?? promptInput.value.length;
    const end = promptInput.selectionEnd ?? start;
    const nextVal = `${promptInput.value.slice(0, start)}___${promptInput.value.slice(end)}`;
    promptInput.value = nextVal;
    const caret = start + 3;
    promptInput.focus();
    try { promptInput.setSelectionRange(caret, caret); } catch { /* 略過不支援環境 */ }
    applyPromptInput();
  });
  $('game-pack-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleGamePackPopover();
  });
  $('game-pack-close').addEventListener('click', closeGamePackPopover);
  $('game-pack-select-all').addEventListener('click', () => {
    const mode = state.gameMode;
    state.gamePopoverDraftIds = entriesForGameMode(mode).filter((e) => packHasAnyCard(e.pack, mode)).map((e) => e.id);
    renderGamePackPopover();
  });
  $('game-pack-select-one').addEventListener('click', () => {
    const mode = state.gameMode;
    const available = playableEntriesForMode(mode).map((e) => e.id);
    state.gamePopoverDraftIds = available.includes(state.entry.id) ? [state.entry.id] : available.slice(0, 1);
    renderGamePackPopover();
  });
  $('game-pack-apply').addEventListener('click', () => {
    const mode = state.gameMode;
    const validIds = new Set(entriesForGameMode(mode).filter((e) => packHasAnyCard(e.pack, mode)).map((e) => e.id));
    const nextIds = [...new Set(state.gamePopoverDraftIds.filter((id) => validIds.has(id)))];
    const nextPacks = state.library.entries.filter((e) => nextIds.includes(e.id)).map((e) => e.pack);
    if (!nextIds.length || !isCombinedPlayable(nextPacks, mode, state.gameVariant)) return;
    const prevKey = getGameSessionKey();
    state.gameSelectedPackIds = nextIds;
    const nextKey = getGameSessionKey();
    closeGamePackPopover();
    if (prevKey !== nextKey) {
      state.gameRound = null;
      ensureGameRound();
      bumpHandDeal();
      renderGameView();
      triggerWhiteboardAnim('refresh');
      return;
    }
    renderGameView();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#game-pack-anchor')) closeGamePackPopover();
    if (!e.target.closest('#game-mode-anchor')) closeGameModePopover();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('game-pack-popover').hidden) closeGamePackPopover();
      if (!$('game-mode-popover').hidden) closeGameModePopover();
    }
  });
  for (const [id, count] of [['game-reverse-1', 1], ['game-reverse-2', 2]]) {
    $(id).addEventListener('click', () => {
      if (state.gameVariant !== 'reverse' || isMediaGameMode(state.gameMode)) return;
      if (state.gameReverseCount === count) return;
      const avail = getReverseTextAvailability(getCombinedGamePack());
      if ((count === 1 && !avail.canOne) || (count === 2 && !avail.canTwo)) return;
      state.gameReverseCount = count;
      state.gameHoverHandIndex = null;
      ensureGameRound({ forceNew: true });
      bumpHandDeal();
      renderGameView();
      triggerWhiteboardAnim('refresh');
    });
  }
  $('game-refresh-question').addEventListener('click', () => {
    const combinedPack = getCombinedGamePack();
    const variant = state.gameVariant;
    if (variant === 'prompt') {
      updatePromptRoundInput(state.gameRound, '');
      state.gamePromptError = null;
      $('game-prompt-input').value = '';
      savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
      renderGameView();
      triggerWhiteboardAnim('refresh');
      return;
    }
    const ok = variant === 'fill'
      ? refreshFillRoundPrompt(state.gameRound, combinedPack)
      : (variant === 'reverse'
          ? refreshReverseRoundPrompt(state.gameRound, combinedPack)
          : (isMediaGameMode(state.gameMode)
              ? refreshImageRoundQuestion(state.gameRound, combinedPack)
              : refreshRoundQuestion(state.gameRound, combinedPack)));
    if (ok) {
      state.gameHoverHandIndex = null;
      state.gameFillRenderKey = '';
      savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
      renderGameView();
      triggerWhiteboardAnim('refresh');
    }
  });
  $('game-redraw-hand').addEventListener('click', () => {
    const combinedPack = getCombinedGamePack();
    const ok = state.gameVariant === 'reverse'
      ? redrawReverseRoundHand(state.gameRound, combinedPack)
      : (isMediaGameMode(state.gameMode)
          ? redrawImageRoundHand(state.gameRound, combinedPack)
          : redrawRoundHand(state.gameRound, combinedPack));
    if (ok) {
      state.gameHoverHandIndex = null;
      savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
      bumpHandDeal();
      renderGameView();
    }
  });
  $('game-submit').addEventListener('click', () => {
    const record = submitRound(state.gameRound);
    if (!record) return;
    const key = getGameStorageKey();
    const prev = loadPlayHistory(storage, key);
    savePlayHistory(storage, key, [record, ...prev]);
    savePlaySession(getSessionStore(), getGameSessionKey(), state.gameRound);
    updateStorageMeter();
    renderGameView();
    triggerWhiteboardAnim('submit');
  });
  $('game-next').addEventListener('click', () => {
    ensureGameRound({ forceNew: true });
    bumpHandDeal();
    renderGameView();
    triggerWhiteboardAnim('refresh');
  });
  $('game-save-image').addEventListener('click', () => {
    if (!state.gameRound?.isSubmitted) return;
    const records = loadPlayHistory(storage, getGameStorageKey());
    let matched = records.find((r) => r.id === state.gameRound.lastRecordId)
      ?? buildRoundRecord(state.gameRound, { now: Date.now() });
    if (matched && !matched.packMode && state.gameMode === 'gif') {
      matched = { ...matched, packMode: 'gif' };
    }
    if (matched) downloadRecordImage(matched);
  });
  $('game-history-btn').addEventListener('click', () => {
    renderPlayHistoryModal();
    $('dlg-play-history').showModal();
  });
  $('play-history-clear').addEventListener('click', async () => {
    if (!await appConfirm(
      `確定要清空「${getGamePackLabel()}」的試玩歷史紀錄嗎？`,
      { title: '⚠ 清空試玩歷史紀錄', confirmText: '確認清空', danger: true },
    )) return;
    savePlayHistory(storage, getGameStorageKey(), []);
    updateStorageMeter();
    renderPlayHistoryModal();
    renderGameView();
    toast('已清空試玩歷史紀錄');
  });
}

/* ------------------------------------------------------------------ */
/* 系統資料備份與還原                                                  */
/* ------------------------------------------------------------------ */

function collectPlayHistoryMap() {
  const map = {};
  const keys = typeof storage.keys === 'function' ? storage.keys() : [];
  for (const k of keys) {
    if (!k.startsWith(PLAY_HISTORY_PREFIX)) continue;
    try {
      const raw = storage.getItem(k);
      if (!raw) continue;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) map[k] = arr;
    } catch { /* 略過損毀紀錄 */ }
  }
  return map;
}

function collectPreferencesMap() {
  const map = {};
  for (const k of PREFERENCE_KEYS) {
    const val = storage.getItem(k);
    if (typeof val === 'string') map[k] = val;
  }
  return map;
}

function buildBackupPayload() {
  return createSystemBackup({
    library: state.library,
    playHistory: collectPlayHistoryMap(),
    preferences: collectPreferencesMap(),
    appVersion: document.body.dataset.version || '',
  });
}

async function openAppSettingsDialog() {
  showError($('backup-error'), null);
  const historyMap = collectPlayHistoryMap();
  const historyCount = Object.values(historyMap).reduce((sum, list) => sum + list.length, 0);
  const info = await storage.getUsageInfo();
  $('backup-summary').textContent =
    `目前共有 ${state.library.entries.length} 個卡包、${historyCount} 筆試玩歷史紀錄｜儲存引擎：${storageBackendLabel(info.backend)}（已用 ${formatBytesMB(info.usage)}）`;

  const permSection = $('app-settings-permission-section');
  if (permSection) {
    permSection.hidden = !desktop;
    if (desktop) {
      try {
        applyConsentInfo(await desktop.info());
      } catch { /* 忽略 */ }
    }
  }
  $('dlg-app-settings').showModal();
}

let confirmQueue = Promise.resolve();

/**
 * 內建確認視窗（預設焦點放在「取消」，並以佇列串列化避免重複開啟時事件衝突）。
 * @returns {Promise<boolean>}
 */
function appConfirm(message, options = {}) {
  const next = confirmQueue.then(() => showAppConfirmModal(message, options));
  confirmQueue = next.catch(() => {});
  return next;
}

function showAppConfirmModal(message, {
  title = '確認操作',
  confirmText = '確定',
  cancelText = '取消',
  danger = false,
} = {}) {
  const dlg = $('dlg-confirm');
  if (!dlg) return Promise.resolve(false);
  $('dlg-confirm-title').textContent = title;
  $('dlg-confirm-message').textContent = message;
  const okBtn = $('confirm-ok');
  const cancelBtn = $('confirm-cancel');
  okBtn.textContent = confirmText;
  cancelBtn.textContent = cancelText;
  okBtn.classList.toggle('danger', danger);
  okBtn.classList.toggle('primary', !danger);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (accepted) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (dlg.open) dlg.close();
      resolve(accepted);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    const onDlgCancel = (e) => {
      e.preventDefault();
      finish(false);
    };
    const onClose = () => {
      if (!settled) finish(false);
    };
    const cleanup = () => {
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      dlg.removeEventListener('cancel', onDlgCancel);
      dlg.removeEventListener('close', onClose);
    };
    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    dlg.addEventListener('cancel', onDlgCancel);
    dlg.addEventListener('close', onClose);
    if (!dlg.open) dlg.showModal();
    cancelBtn.focus();
  });
}

async function clearAllAppData() {
  const confirmed = await appConfirm(
    '將會清除：\n' +
    '・所有卡包（經典／簡報／動圖）\n' +
    '・遊戲設定檔欄位對應\n' +
    '・所有試玩歷史紀錄與暫存\n' +
    '・介面偏好與授權狀態\n\n' +
    '不會修改或刪除你電腦中真實的遊戲設定檔（settings.json）或 Steam 工作坊原檔。\n' +
    '此操作無法復原，確定要繼續嗎？',
    {
      title: '⚠ 清空編輯器所有內容',
      confirmText: '確認清空',
      cancelText: '取消',
      danger: true,
    },
  );
  if (!confirmed) return;

  const keys = typeof storage.keys === 'function' ? storage.keys() : [];
  for (const k of keys) {
    if (k.startsWith('disasterpr-editor:')) storage.removeItem(k);
  }
  try {
    const sessionKeys = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PLAY_SESSION_PREFIX)) sessionKeys.push(k);
    }
    for (const k of sessionKeys) sessionStorage.removeItem(k);
  } catch { /* 忽略 sessionStorage 存取限制 */ }

  if (desktop) {
    try {
      await desktop.revokeConsent();
    } catch { /* 忽略 */ }
    workshop = null;
    applyConsentInfo({ consent: false, consentState: 'unset' });
  }

  state.library = createLibrary();
  ensureActiveEntry();
  state.settings = null;
  state.gameRound = null;
  resetHistory();
  resetFilters();
  renderAll();
  saveNow();
  await storage.flush?.();
  if ($('dlg-app-settings').open) $('dlg-app-settings').close();
  toast('已清空所有編輯器內容');
}

function downloadBackupFile() {
  try {
    const payload = buildBackupPayload();
    const json = JSON.stringify(payload, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `disasterpr-backup-${stamp}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`已下載完整備份（${state.library.entries.length} 個卡包）`);
  } catch (err) {
    showError($('backup-error'), `建立備份失敗：${err.message}`);
  }
}

async function copyBackupJson() {
  try {
    const json = JSON.stringify(buildBackupPayload());
    await navigator.clipboard.writeText(json);
    toast('已複製完整備份 JSON 到剪貼簿');
  } catch (err) {
    showError($('backup-error'), `複製失敗：${err.message}`);
  }
}

async function restoreBackupFile(file) {
  if (!file) return;
  showError($('backup-error'), null);
  let parsed;
  try {
    const text = await file.text();
    parsed = parseSystemBackup(text);
  } catch (err) {
    showError($('backup-error'), err instanceof CardPackError ? err.message : `讀取備份失敗：${err.message}`);
    return;
  }

  const mode = document.querySelector('input[name="backup-restore-mode"]:checked')?.value === 'replace'
    ? 'replace'
    : 'merge';

  if (mode === 'replace') {
    const confirmed = await appConfirm(
      `備份內含 ${parsed.library.entries.length} 個卡包。\n目前未備份的卡包與試玩紀錄將被完全取代，確定要繼續嗎？`,
      {
        title: '⚠ 覆蓋還原備份',
        confirmText: '確認覆蓋',
        cancelText: '取消',
        danger: true,
      },
    );
    if (!confirmed) {
      return;
    }
    state.library = parsed.library;
    ensureActiveEntry();
    // 清除原有試玩歷史再寫入備份歷史
    const oldKeys = typeof storage.keys === 'function' ? storage.keys() : [];
    for (const k of oldKeys) {
      if (k.startsWith(PLAY_HISTORY_PREFIX)) storage.removeItem(k);
    }
    for (const [k, list] of Object.entries(parsed.playHistory)) {
      storage.setItem(k, JSON.stringify(list));
    }
    for (const [k, val] of Object.entries(parsed.preferences)) {
      storage.trySet(k, val);
    }
    resetHistory();
    resetFilters();
    renderAll();
    saveNow();
    await storage.flush?.();
    $('dlg-app-settings').close();
    notice([
      `已覆蓋還原備份：共 ${state.library.entries.length} 個卡包、${Object.values(parsed.playHistory).reduce((s, a) => s + a.length, 0)} 筆試玩紀錄。`,
      ...(parsed.skipped ? [`有 ${parsed.skipped} 個損毀的卡包項目已略過。`] : []),
    ]);
    return;
  }

  // 合併還原：保留現有卡包，將備份中的卡包以新 ID 加入
  change('從系統備份合併還原');
  dropPristinePlaceholder();
  let addedPacks = 0;
  for (const entry of parsed.library.entries) {
    addPack(state.library, entry.pack, {
      importedStyle: entry.importedStyle,
      origin: entry.origin,
      workshopSnapshot: entry.workshopSnapshot ?? null,
    });
    addedPacks++;
  }
  let mergedHistoryCount = 0;
  for (const [k, list] of Object.entries(parsed.playHistory)) {
    const existingRaw = storage.getItem(k);
    let existing = [];
    try { existing = existingRaw ? JSON.parse(existingRaw) : []; } catch { existing = []; }
    if (!Array.isArray(existing)) existing = [];
    const seenIds = new Set(existing.map((r) => r?.id).filter(Boolean));
    const added = list.filter((r) => !r?.id || !seenIds.has(r.id));
    if (added.length) {
      storage.setItem(k, JSON.stringify([...existing, ...added].slice(0, 200)));
      mergedHistoryCount += added.length;
    }
  }
  resetFilters();
  renderAll();
  saveNow();
  await storage.flush?.();
  $('dlg-app-settings').close();
  notice([
    `已合併還原備份：新增 ${addedPacks} 個卡包、${mergedHistoryCount} 筆試玩紀錄。`,
    ...(parsed.skipped ? [`有 ${parsed.skipped} 個損毀的卡包項目已略過。`] : []),
  ]);
}

/* ------------------------------------------------------------------ */
/* 啟動                                                                */
/* ------------------------------------------------------------------ */

async function init() {
  storage = await initPersistentStorage();
  const messages = loadFromStorage();
  state.settings = loadSettingsState();
  if (messages.length) notice(messages);

  $('btn-new').addEventListener('click', openNewPack);
  $('new-pack-confirm').addEventListener('click', confirmNewPack);
  $('new-pack-label').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmNewPack();
    }
  });
  $('btn-workshop-update').addEventListener('click', updateCurrentWorkshopPack);
  $('btn-workshop-restore').addEventListener('click', restoreCurrentWorkshopPack);
  $('btn-duplicate').addEventListener('click', duplicateCurrentPack);
  $('btn-clear-pack').addEventListener('click', clearCurrentPack);
  $('btn-delete').addEventListener('click', deleteCurrentPack);
  $('pack-origin').addEventListener('click', openOrigin);
  $('origin-confirm').addEventListener('click', confirmOrigin);

  $('btn-merge').addEventListener('click', openMerge);
  $('merge-list').addEventListener('change', updateMergePreview);
  $('merge-confirm').addEventListener('click', confirmMerge);

  $('btn-diff').addEventListener('click', openDiff);
  for (const id of ['diff-a', 'diff-b', 'diff-ignore-order', 'diff-full']) {
    $(id).addEventListener('change', renderDiff);
  }
  $('diff-swap').addEventListener('click', swapDiff);
  $('diff-copy').addEventListener('click', copyDiff);

  $('btn-settings').addEventListener('click', openSettings);
  for (const id of ['settings-file', 'settings-file-2']) {
    $(id).addEventListener('change', (e) => {
      loadSettingsFile(e.target.files[0]);
      e.target.value = '';
    });
  }
  $('settings-load-text').addEventListener('click', async () => {
    const text = $('settings-text').value;
    if (!text.trim()) return showError($('settings-load-error'), '請先貼上設定檔內容');
    await loadSettingsText(text, 'settings.json');
  });
  $('settings-text').addEventListener('input', () => showError($('settings-load-error'), null));
  $('slot-list').addEventListener('change', onSlotChange);
  $('slot-list').addEventListener('click', onSlotEdit);
  $('settings-unload').addEventListener('click', unloadSettings);
  $('settings-download').addEventListener('click', downloadSettings);
  $('settings-copy').addEventListener('click', copySettings);

  $('btn-pick').addEventListener('click', openPick);
  $('pick-source').addEventListener('change', renderPickLists);
  $('pick-filter').addEventListener('input', applyPickFilter);
  for (const list of ['pick-q-list', 'pick-a-list']) {
    $(list).addEventListener('change', updatePickSummary);
  }
  for (const [all, list] of [['pick-q-all', 'pick-q-list'], ['pick-a-all', 'pick-a-list']]) {
    $(all).addEventListener('change', (e) => {
      for (const box of pickBoxes(list)) box.checked = e.target.checked;
      updatePickSummary();
    });
  }
  $('pick-confirm').addEventListener('click', confirmPick);
  $('pack-filter-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pack-filter]');
    if (!btn) return;
    state.packListFilter = btn.dataset.packFilter;
    renderPackList();
  });
  $('workshop-filter-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-workshop-filter]');
    if (!btn) return;
    state.workshopFilter = btn.dataset.workshopFilter;
    renderWorkshop();
  });
  $('settings-mode-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-settings-mode]');
    if (!btn || btn.disabled) return;
    state.settingsMode = btn.dataset.settingsMode;
    renderSettings();
  });
  $('pack-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.pack-item');
    if (btn) switchPack(btn.dataset.id);
  });
  $('btn-import').addEventListener('click', openImport);
  $('btn-export').addEventListener('click', openExport);
  $('btn-export-multi').addEventListener('click', openMultiExport);
  $('multi-list').addEventListener('change', updateMulti);
  $('multi-all').addEventListener('change', (e) => {
    for (const box of multiBoxes()) box.checked = e.target.checked;
    updateMulti();
  });
  for (const name of ['multi-mode', 'multi-assign']) {
    for (const radio of document.querySelectorAll(`input[name="${name}"]`)) {
      radio.addEventListener('change', () => {
        if (name === 'multi-mode') setMultiDefaultStyle();
        updateMulti();
      });
    }
  }
  for (const radio of document.querySelectorAll('input[name="multi-style"]')) radio.addEventListener('change', updateMulti);
  $('multi-enable').addEventListener('change', updateMulti);
  $('multi-label').addEventListener('input', updateMulti);
  $('multi-settings-file').addEventListener('change', (e) => {
    loadMultiSettingsFile(e.target.files[0]);
    e.target.value = '';
  });
  $('multi-copy').addEventListener('click', copyMulti);
  $('multi-download').addEventListener('click', downloadMulti);

  for (const radio of document.querySelectorAll('input[name="import-mode"]')) {
    radio.addEventListener('change', updateImportModeHint);
  }
  $('import-paste').addEventListener('click', pasteFromClipboard);
  $('import-file').addEventListener('change', (e) => {
    const { files } = e.target;
    if (files.length === 1 && currentImportMode() !== 'merge') readFileToTextarea(files[0]);
    else importFiles(files);
    e.target.value = '';
  });
  $('import-confirm').addEventListener('click', confirmImport);
  $('import-text').addEventListener('input', () => {
    importSourceName = null;
    showError($('import-error'), null);
  });

  for (const radio of document.querySelectorAll('input[name="export-mode"]')) {
    radio.addEventListener('change', updateExportText);
  }
  for (const radio of document.querySelectorAll('input[name="export-style"]')) {
    radio.addEventListener('change', () => {
      storage.trySet(STORAGE_STYLE, currentExportStyle());
      updateExportText();
    });
  }
  $('export-copy').addEventListener('click', copyExport);
  $('export-download').addEventListener('click', () => downloadExport('json'));
  $('export-download-txt').addEventListener('click', () => downloadExport('txt'));
  $('export-chunks-txt').addEventListener('click', () => downloadExportChunks('txt'));
  $('export-chunks-json').addEventListener('click', () => downloadExportChunks('json'));
  $('export-download-html').addEventListener('click', downloadExportHtml);

  $('bulk-questions').addEventListener('click', () => openBulk('questions'));
  $('bulk-answers').addEventListener('click', () => openBulk('answers'));
  $('bulk-image-questions').addEventListener('click', () => openBulk('image-questions'));
  $('bulk-image-answers').addEventListener('click', () => {
    if (!state.imageUrlEditUnlocked) return;
    openBulk('image-answers');
  });
  $('toggle-edit-image-urls').addEventListener('click', () => {
    if (state.imageUrlEditUnlocked) {
      state.imageUrlEditUnlocked = false;
      renderImageAnswers();
      refresh();
      return;
    }
    $('dlg-image-url-warning').showModal();
  });
  $('image-url-warning-confirm').addEventListener('click', () => {
    $('dlg-image-url-warning').close();
    state.imageUrlEditUnlocked = true;
    renderImageAnswers();
    refresh();
  });
  $('bulk-confirm').addEventListener('click', confirmBulk);

  for (const name of ALL_TABS) {
    $(`tab-${name}`).addEventListener('click', () => selectTab(name));
  }
  document.querySelector('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const tabs = visibleTabsForPack(state.pack);
    const cur = tabs.indexOf(state.tab);
    const nextIdx = (cur + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    const next = tabs[nextIdx];
    selectTab(next);
    $(`tab-${next}`).focus();
  });

  // 拖放檔案匯入
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files?.length) importFiles(files);
  });

  // 其他分頁修改了卡包庫時重新載入，避免互相覆蓋
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_SETTINGS) {
      state.settings = loadSettingsState();
      renderPackList();
      if ($('dlg-settings').open) renderSettings();
      return;
    }
    if (e.key !== DEFAULT_LIBRARY_KEY || e.newValue === null) return;
    clearTimeout(saveTimer);
    try {
      const result = loadLibrary(storage);
      if (!result) return;
      const activeId = state.entry.id;
      state.library = result.library;
      if (getEntry(state.library, activeId)) state.library.activeId = activeId;
      ensureActiveEntry();
      resetHistory();
      renderAll();
      lastSavedAt = new Date();
      setSaveStatus('saved');
      toast('已同步其他分頁的修改');
    } catch { /* 忽略無法解析的資料 */ }
  });

  // 關閉頁面前立即寫入尚未儲存的修改
  window.addEventListener('pagehide', () => {
    if ($('save-status').dataset.status === 'pending') saveNow();
    storage.flush?.();
  });

  $('btn-app-settings').addEventListener('click', openAppSettingsDialog);
  $('backup-download').addEventListener('click', downloadBackupFile);
  $('backup-copy').addEventListener('click', copyBackupJson);
  $('backup-file').addEventListener('change', (e) => {
    restoreBackupFile(e.target.files[0]);
    e.target.value = '';
  });
  for (const pickBtn of document.querySelectorAll('[data-consent-pick]')) {
    pickBtn.addEventListener('click', () => setDesktopConsentChoice(pickBtn.dataset.consentPick));
  }
  $('app-settings-show-privacy').addEventListener('click', () => openPrivacyNotice({ recheck: true }));
  $('app-settings-clear-all').addEventListener('click', clearAllAppData);

  resetHistory();
  $('btn-undo').addEventListener('click', undoChange);
  $('btn-redo').addEventListener('click', redoChange);
  $('btn-history').addEventListener('click', openHistory);
  $('history-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.history-item');
    if (btn) jumpToHistory(Number(btn.dataset.index));
  });
  bindHistoryShortcuts();

  initDesktop();
  bindMobileTopbarAutoHide();
  initPwa();
  if (desktop) {
    (window.tauriAppInfo ?? desktop.info)()
      .then((info) => {
        if (info?.version) {
          document.body.dataset.version = info.version;
          const verEl = $('footer-desktop-version');
          if (verEl) verEl.textContent = `桌面版 v${info.version}`;
        }
        if (info) {
          applyConsentInfo(info);
          // 第一次啟動（尚未設定授權）時，直接跳出「拒絕 / 僅這次允許 / 允許」隱私權聲明視窗
          if (desktopConsentState === 'unset') {
            requestAnimationFrame(() => openPrivacyNotice());
          }
        }
      })
      .catch(() => {});
  } else {
    (window.tauriAppInfo)?.()
      .then((info) => {
        if (info?.version) document.body.dataset.version = info.version;
      })
      .catch(() => {});
    // 網頁版第一次開啟時，自動跳出簡化版隱私權聲明與工作坊使用規範
    if (!storage.getItem(STORAGE_PRIVACY_ACK)) {
      requestAnimationFrame(() => openPrivacyNotice());
    }
  }
  bindBatchAndPagination();
  bindListEditing();
  bindAddForms();
  bindGameMode();
  selectTab('questions');
  renderAll();
  saveNow();
}

function bindMobileTopbarAutoHide() {
  const topbar = document.querySelector('.topbar');
  if (!topbar) return;
  const mq = window.matchMedia('(max-width: 720px)');
  let lastY = window.scrollY || 0;
  let ticking = false;

  const update = () => {
    ticking = false;
    if (!mq.matches || state.view !== 'editor') {
      topbar.classList.remove('topbar-hidden');
      lastY = window.scrollY || 0;
      return;
    }
    const y = Math.max(0, window.scrollY || 0);
    if (y <= 24) {
      topbar.classList.remove('topbar-hidden');
    } else if (y - lastY > 8 && y > 64) {
      topbar.classList.add('topbar-hidden');
    } else if (lastY - y > 8) {
      topbar.classList.remove('topbar-hidden');
    }
    lastY = y;
  };

  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });

  const onMqChange = () => {
    if (!mq.matches) topbar.classList.remove('topbar-hidden');
    if (state.view === 'game') renderGameView();
  };
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMqChange);
  else if (typeof mq.addListener === 'function') mq.addListener(onMqChange);
}

function initPwa() {
  if (window.tauriStorage || window.__TAURI__) return;
  if (window.location.protocol !== 'https:' && window.location.protocol !== 'http:') return;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }

  const installBtn = $('btn-install-pwa');
  if (!installBtn) return;

  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    installBtn.disabled = true;
    try {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        installBtn.hidden = true;
      }
    } catch {
      // 忽略瀏覽器取消或安裝錯誤
    } finally {
      deferredPrompt = null;
      installBtn.disabled = false;
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBtn.hidden = true;
    toast('已安裝為應用程式');
  });
}

init();
