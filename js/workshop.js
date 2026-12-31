/**
 * Steam 工作坊卡包（pack.json）處理。
 *
 * 本模組不依賴 DOM。工作坊卡包由 Steam 管理，編輯器只讀取，
 * 需要修改時先轉換為一般卡包（匯入／匯出格式）再加入「我的卡包」。
 *
 * pack.json 結構（遊戲上傳到工作坊的格式）：
 * {
 *   "workshopFileId": 3794966619,
 *   "title": "卡包名稱",
 *   "description": "說明",
 *   "mode": 0,
 *   "tags": ["Memes", …],
 *   "generalAnswers": ["答案", …],
 *   "generalQuestions": [{ "segmentA": "", "segmentB": "", "segmentC": "" }, …],
 *   "imageAnswers": [],
 *   "imageQuestions": []
 * }
 */
import { CardPackError, DEFAULT_MODE, PACK_MODE, fromJSON, nowTimestamp } from './cardpack.js';

/** pack.json 中由工作坊使用、轉換為卡包時不需要保留的欄位 */
const WORKSHOP_KEYS = new Set([
  'workshopFileId', 'title', 'description', 'mode', 'tags',
  'generalAnswers', 'generalQuestions', 'imageAnswers', 'imageQuestions',
]);

/** 判斷 JSON 物件是否為 Steam 工作坊卡包格式（pack.json） */
export function looksLikeWorkshopPack(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  return 'generalAnswers' in data || 'generalQuestions' in data ||
    'workshopFileId' in data || data.mode === 0 || data.mode === 1 ||
    data.mode === 2 || data.mode === PACK_MODE.GIF;
}

/** 卡包「類型」：工作坊以數字表示，0 為一般文字卡包、1 為圖片卡包、2 為動圖（GIF）卡包 */
function packMode(mode, data) {
  if (mode === 2 || mode === PACK_MODE.GIF) return PACK_MODE.GIF;
  if (mode === 1 || mode === PACK_MODE.IMAGE) return PACK_MODE.IMAGE;
  if (mode === 0 || mode === PACK_MODE.GENERAL) return PACK_MODE.GENERAL;
  if (typeof mode === 'string' && mode) return mode;
  const d = data && typeof data === 'object' ? data : {};
  const hasText = (Array.isArray(d.generalAnswers) && d.generalAnswers.length > 0) ||
    (Array.isArray(d.generalQuestions) && d.generalQuestions.length > 0);
  const hasImage = (Array.isArray(d.imageAnswers) && d.imageAnswers.length > 0) ||
    (Array.isArray(d.imageQuestions) && d.imageQuestions.length > 0);
  if (hasImage && !hasText) return PACK_MODE.IMAGE;
  return DEFAULT_MODE;
}

/** 將工作坊的 imageAnswers 項目正規化：若缺少 url 但有 publicUrl，補上 url 並保留原欄位 */
function normalizeWorkshopImageAnswers(items) {
  if (!Array.isArray(items)) return items;
  return items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    if (!(typeof item.url === 'string' && item.url.trim()) &&
        typeof item.publicUrl === 'string' && item.publicUrl.trim()) {
      return { ...item, url: item.publicUrl };
    }
    return item;
  });
}

/**
 * 取出工作坊卡包的說明資訊（不檢查內容）。
 * @param {object} data pack.json
 * @param {string} [fileId] 資料夾名稱（優先於 pack.json 中的 workshopFileId）
 */
export function workshopInfo(data, fileId = '') {
  const d = data && typeof data === 'object' ? data : {};
  const count = (v) => (Array.isArray(v) ? v.length : 0);
  const mode = packMode(d.mode, d);
  return {
    fileId: String(fileId || d.workshopFileId || ''),
    title: typeof d.title === 'string' ? d.title : '',
    description: typeof d.description === 'string' ? d.description : '',
    tags: Array.isArray(d.tags) ? d.tags.filter((t) => typeof t === 'string') : [],
    mode,
    isImage: mode === PACK_MODE.IMAGE,
    isGif: mode === PACK_MODE.GIF,
    isMedia: mode === PACK_MODE.IMAGE || mode === PACK_MODE.GIF,
    questions: count(d.generalQuestions),
    answers: count(d.generalAnswers),
    imageQuestions: count(d.imageQuestions),
    imageAnswers: count(d.imageAnswers),
  };
}

/**
 * 將工作坊卡包轉換為編輯器卡包（匯入／匯出格式）。
 * @param {object} data pack.json
 * @param {{createdAt?: number}} [options]
 * @returns {{pack: object, notices: string[]}}
 * @throws {CardPackError}
 */
export function workshopToPack(data, { createdAt = nowTimestamp() } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new CardPackError('工作坊卡包必須是 JSON 物件');
  }
  if (!('generalAnswers' in data) && !('generalQuestions' in data) &&
      !('imageAnswers' in data) && !('imageQuestions' in data)) {
    throw new CardPackError('找不到 generalAnswers、generalQuestions、imageAnswers 或 imageQuestions 欄位，看起來不是工作坊卡包');
  }
  if (data.title !== undefined && typeof data.title !== 'string') {
    throw new CardPackError('title 必須是字串');
  }
  const converted = {
    mode: packMode(data.mode, data),
    label: data.title ?? '',
    createdAt,
    answers: data.generalAnswers ?? [],
    questions: data.generalQuestions ?? [],
    imageAnswers: normalizeWorkshopImageAnswers(data.imageAnswers ?? []),
    imageQuestions: data.imageQuestions ?? [],
  };
  // 其他未知欄位照樣保留
  for (const [k, v] of Object.entries(data)) {
    if (!WORKSHOP_KEYS.has(k) && !(k in converted)) converted[k] = v;
  }
  return fromJSON(converted);
}
