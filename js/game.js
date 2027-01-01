/**
 * 填空派對（單人試玩模式）、遊玩歷史紀錄、儲存空間計算與造句圖片匯出。
 *
 * 核心回合與歷史邏輯不依賴 DOM，可在 Node.js 測試；
 * `renderRecordToDataUrl` 使用瀏覽器 Canvas 2D API 繪製高解析度分享圖片（無需外部套件，亦不受外部字型 CORS 影響）。
 */
import { answerKey, imageAnswerKey, imageQuestionKey, parseSmartQuestionText, questionBlankCount, questionKey, parseColoredText } from './cardpack.js';

export const PLAY_MODE_LABELS = {
  text: {
    normal: '經典',
    reverse: '經典反轉',
    prompt: '命題經典',
    fill: '即興填空',
  },
  image: {
    normal: '簡報',
    reverse: '簡報反轉',
    prompt: '命題簡報',
    fill: '看圖配文',
  },
  gif: {
    normal: '動圖',
    reverse: '動圖反轉',
    prompt: '命題動圖',
    fill: '動圖配文',
  },
};

export function getPlayModeLabel(packMode = 'text', variant = 'normal') {
  const modeKey = packMode === 'gif' ? 'gif' : (packMode === 'image' ? 'image' : 'text');
  const varKey = ['normal', 'reverse', 'prompt', 'fill'].includes(variant) ? variant : 'normal';
  return PLAY_MODE_LABELS[modeKey][varKey];
}

export const HAND_SIZE = 11;
export const PLAY_HISTORY_PREFIX = 'disasterpr-editor:play-history:';
export const PLAY_SESSION_PREFIX = 'disasterpr-editor:play-session:';
export const MAX_PLAY_HISTORY = 200;
export const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * 計算 Local Storage 目前使用的位元組數（UTF-16 每字元 2 bytes）與佔比。
 * @param {{length?: number, key?: (i: number) => string|null, getItem: (k: string) => string|null}} storage
 * @param {number} [limitBytes]
 * @returns {{usage: number, limit: number, ratio: number}}
 */
export function measureStorageUsage(storage, limitBytes = STORAGE_QUOTA_BYTES) {
  let chars = 0;
  try {
    const len = typeof storage?.length === 'number' ? storage.length : 0;
    for (let i = 0; i < len; i++) {
      const k = storage.key(i);
      if (k !== null && k !== undefined) {
        const v = storage.getItem(k) ?? '';
        chars += k.length + v.length;
      }
    }
  } catch {
    // 忽略隱私模式或存取受限錯誤
  }
  const usage = chars * 2;
  const limit = Math.max(1, limitBytes);
  return { usage, limit, ratio: usage / limit };
}

/**
 * 隨機抽取一張題目卡（若題庫超過 1 題，盡量避免與上一題完全相同）。
 * @param {object[]} questions
 * @param {object|null} [excludeQuestion]
 * @param {() => number} [rng]
 * @returns {object|null}
 */
export function drawRandomQuestion(questions, excludeQuestion = null, rng = Math.random) {
  if (!Array.isArray(questions) || questions.length === 0) return null;
  if (questions.length === 1 || !excludeQuestion) {
    return structuredClone(questions[Math.floor(rng() * questions.length)]);
  }
  const prevKey = questionKey(excludeQuestion);
  const candidates = questions.filter((q) => questionKey(q) !== prevKey);
  const pool = candidates.length > 0 ? candidates : questions;
  return structuredClone(pool[Math.floor(rng() * pool.length)]);
}

/**
 * 隨機抽取指定數量的手牌答案卡。
 * 答案庫足夠時以不重複抽樣抽出，不足時先取全部可用答案，若仍少於 `minRequired` 則補齊。
 * @param {string[]} answers
 * @param {number} [count]
 * @param {{exclude?: string[], minRequired?: number, rng?: () => number}} [options]
 * @returns {string[]}
 */
export function drawRandomHand(answers, count = HAND_SIZE, {
  exclude = [],
  minRequired = 2,
  rng = Math.random,
} = {}) {
  if (!Array.isArray(answers) || answers.length === 0) return [];
  const excludeCounts = new Map();
  for (const a of exclude) excludeCounts.set(a, (excludeCounts.get(a) ?? 0) + 1);

  const pool = [];
  for (const a of answers) {
    const left = excludeCounts.get(a) ?? 0;
    if (left > 0) {
      excludeCounts.set(a, left - 1);
    } else {
      pool.push(a);
    }
  }

  // Fisher-Yates 洗牌取前 count 張
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const hand = shuffled.slice(0, count);
  // 若卡包答案極少（例如只有 1 張答案但題目需填 2 格），補齊至至少可填滿空格
  const needed = Math.max(0, minRequired - (hand.length + exclude.length));
  for (let i = 0; i < needed; i++) {
    hand.push(answers[Math.floor(rng() * answers.length)]);
  }
  return hand;
}

/**
 * 建立新回合狀態。
 * @param {object} pack
 * @param {{prevQuestion?: object|null, rng?: () => number}} [options]
 */
export function createRoundState(pack, { prevQuestion = null, rng = Math.random } = {}) {
  const questions = pack?.questions ?? [];
  const answers = pack?.answers ?? [];
  if (!questions.length || !answers.length) return null;
  const question = drawRandomQuestion(questions, prevQuestion, rng);
  const blanksCount = questionBlankCount(question);
  const hand = drawRandomHand(answers, HAND_SIZE, { minRequired: blanksCount, rng });
  return {
    mode: 'text',
    packMode: 'text',
    variant: 'normal',
    reverse: false,
    question,
    blanksCount,
    hand,
    selectedAnswers: Array(blanksCount).fill(null),
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 隨機抽取一張情境卡（圖片模式題目，若超過 1 題則避免連續相同）。
 * @param {string[]} imageQuestions
 * @param {string|null} [excludeQuestion]
 * @param {() => number} [rng]
 * @returns {string|null}
 */
export function drawRandomImageQuestion(imageQuestions, excludeQuestion = null, rng = Math.random) {
  if (!Array.isArray(imageQuestions) || imageQuestions.length === 0) return null;
  if (imageQuestions.length === 1 || excludeQuestion === null) {
    return String(imageQuestions[Math.floor(rng() * imageQuestions.length)]);
  }
  const prev = String(excludeQuestion).trim();
  const candidates = imageQuestions.filter((q) => String(q).trim() !== prev);
  const pool = candidates.length > 0 ? candidates : imageQuestions;
  return String(pool[Math.floor(rng() * pool.length)]);
}

/**
 * 隨機抽取指定數量的圖片手牌卡（以 url 去重優先不重複抽樣）。
 * @param {{url: string, width?: number, height?: number}[]} imageAnswers
 * @param {number} [count]
 * @param {{excludeUrls?: string[], minRequired?: number, rng?: () => number}} [options]
 * @returns {{url: string, width: number, height: number}[]}
 */
export function drawRandomImageHand(imageAnswers, count = HAND_SIZE, {
  excludeUrls = [],
  minRequired = 1,
  rng = Math.random,
} = {}) {
  if (!Array.isArray(imageAnswers) || imageAnswers.length === 0) return [];
  const excludeCounts = new Map();
  for (const u of excludeUrls) excludeCounts.set(u, (excludeCounts.get(u) ?? 0) + 1);

  const pool = [];
  for (const card of imageAnswers) {
    const key = String(card?.url ?? '').trim();
    const left = excludeCounts.get(key) ?? 0;
    if (left > 0) {
      excludeCounts.set(key, left - 1);
    } else {
      pool.push(structuredClone(card));
    }
  }

  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const hand = shuffled.slice(0, count);
  const needed = Math.max(0, minRequired - (hand.length + excludeUrls.length));
  for (let i = 0; i < needed; i++) {
    hand.push(structuredClone(imageAnswers[Math.floor(rng() * imageAnswers.length)]));
  }
  return hand;
}

/**
 * 建立圖片模式新回合狀態（每題固定 1 個圖片填答格）。
 * @param {object} pack
 * @param {{prevQuestion?: string|null, rng?: () => number}} [options]
 */
export function createImageRoundState(pack, { prevQuestion = null, rng = Math.random } = {}) {
  const imageQuestions = pack?.imageQuestions ?? [];
  const imageAnswers = pack?.imageAnswers ?? [];
  if (!imageQuestions.length || !imageAnswers.length) return null;
  const question = drawRandomImageQuestion(imageQuestions, prevQuestion, rng);
  const hand = drawRandomImageHand(imageAnswers, HAND_SIZE, { minRequired: 1, rng });
  return {
    mode: 'image',
    packMode: pack?.mode === 'gif' ? 'gif' : 'image',
    variant: 'normal',
    reverse: false,
    question,
    blanksCount: 1,
    hand,
    selectedAnswers: [null],
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 圖片模式：更換情境卡（保留手牌並退回已放入空格的圖片卡）。
 */
export function refreshImageRoundQuestion(round, pack, rng = Math.random) {
  if (!round || round.isSubmitted) return false;
  const imageQuestions = pack?.imageQuestions ?? [];
  if (!imageQuestions.length) return false;
  const returned = round.selectedAnswers.filter((a) => a !== null);
  round.hand.push(...returned);
  round.question = drawRandomImageQuestion(imageQuestions, round.question, rng);
  round.blanksCount = 1;
  round.selectedAnswers = [null];
  if (round.hand.length < 1 && (pack?.imageAnswers?.length ?? 0) > 0) {
    round.hand.push(...drawRandomImageHand(pack.imageAnswers, 1, { rng }));
  }
  return true;
}

/**
 * 圖片模式：重抽手牌（保留目前已放入空格的圖片卡）。
 */
export function redrawImageRoundHand(round, pack, rng = Math.random) {
  if (!round || round.isSubmitted) return false;
  const imageAnswers = pack?.imageAnswers ?? [];
  if (!imageAnswers.length) return false;
  const placed = round.selectedAnswers.filter((a) => a !== null);
  const drawCount = Math.max(1, HAND_SIZE - placed.length);
  round.hand = drawRandomImageHand(imageAnswers, drawCount, {
    excludeUrls: placed.map((a) => String(a?.url ?? '').trim()),
    minRequired: 1,
    rng,
  });
  return true;
}

/**
 * 點擊手牌填入第一個空的填答處。
 */
export function selectHandAnswer(round, handIndex) {
  if (!round || round.isSubmitted) return false;
  if (handIndex < 0 || handIndex >= round.hand.length) return false;
  const emptyIdx = round.selectedAnswers.findIndex((a) => a === null);
  if (emptyIdx === -1) return false;
  const [picked] = round.hand.splice(handIndex, 1);
  round.selectedAnswers[emptyIdx] = picked;
  return true;
}

/**
 * 點擊已填入的空格將答案退回手牌。
 */
export function removeSlotAnswer(round, slotIndex) {
  if (!round || round.isSubmitted) return false;
  if (slotIndex < 0 || slotIndex >= round.selectedAnswers.length) return false;
  const ans = round.selectedAnswers[slotIndex];
  if (ans === null) return false;
  round.selectedAnswers[slotIndex] = null;
  round.hand.push(ans);
  return true;
}

/**
 * 更換題目（保留目前手牌並退回已填入空格的答案卡）。
 */
export function refreshRoundQuestion(round, pack, rng = Math.random) {
  if (!round || round.isSubmitted) return false;
  const questions = pack?.questions ?? [];
  if (!questions.length) return false;
  const returned = round.selectedAnswers.filter((a) => a !== null);
  round.hand.push(...returned);
  const nextQ = drawRandomQuestion(questions, round.question, rng);
  const blanksCount = questionBlankCount(nextQ);
  round.question = nextQ;
  round.blanksCount = blanksCount;
  round.selectedAnswers = Array(blanksCount).fill(null);
  if (round.hand.length < blanksCount && (pack?.answers?.length ?? 0) > 0) {
    const extra = drawRandomHand(pack.answers, blanksCount - round.hand.length, {
      exclude: round.hand,
      minRequired: blanksCount,
      rng,
    });
    round.hand.push(...extra);
  }
  return true;
}

/**
 * 重抽手牌（保留目前已填入空格的答案，重抽剩餘手牌）。
 */
export function redrawRoundHand(round, pack, rng = Math.random) {
  if (!round || round.isSubmitted) return false;
  const answers = pack?.answers ?? [];
  if (!answers.length) return false;
  const placed = round.selectedAnswers.filter((a) => a !== null);
  const drawCount = Math.max(1, HAND_SIZE - placed.length);
  round.hand = drawRandomHand(answers, drawCount, {
    exclude: placed,
    minRequired: round.blanksCount,
    rng,
  });
  return true;
}

export function canSubmitRound(round) {
  if (!round || round.isSubmitted) return false;
  const variant = round.variant ?? (round.reverse ? 'reverse' : 'normal');
  if (variant === 'prompt') {
    if (round.mode === 'image') {
      return String(round.question ?? '').trim().length > 0 && round.selectedAnswers?.[0] !== null;
    }
    return Boolean(
      round.question !== null &&
      round.blanksCount >= 1 &&
      round.selectedAnswers.length === round.blanksCount &&
      round.selectedAnswers.every((a) => a !== null),
    );
  }
  if (variant === 'fill') {
    return Boolean(
      round.question !== null &&
      round.selectedAnswers.length === round.blanksCount &&
      round.selectedAnswers.every((a) => typeof a === 'string' && a.trim().length > 0),
    );
  }
  return Boolean(
    round.question &&
    round.selectedAnswers.length === round.blanksCount &&
    round.selectedAnswers.every((a) => a !== null),
  );
}

/**
 * 將多個同模式卡包合併為單一可試玩虛擬卡包（自動去重，不修改原卡包）。
 * @param {object[]} packs
 * @param {'text'|'image'|'gif'} mode
 */
export function combinePlayablePacks(packs, mode = 'text') {
  const list = Array.isArray(packs) ? packs.filter(Boolean) : [];
  if (mode === 'image' || mode === 'gif') {
    const seenQ = new Set();
    const seenA = new Set();
    const imageQuestions = [];
    const imageAnswers = [];
    for (const p of list) {
      for (const q of p.imageQuestions ?? []) {
        const key = imageQuestionKey(q);
        if (!key || seenQ.has(key)) continue;
        seenQ.add(key);
        imageQuestions.push(q);
      }
      for (const card of p.imageAnswers ?? []) {
        const key = imageAnswerKey(card);
        if (!key || seenA.has(key)) continue;
        seenA.add(key);
        imageAnswers.push(structuredClone(card));
      }
    }
    return {
      mode: mode === 'gif' ? 'gif' : 'image',
      label: list.length === 1 ? (list[0].label ?? '') : `${list.length} 個${mode === 'gif' ? '動圖' : '簡報'}卡包`,
      questions: [],
      answers: [],
      imageQuestions,
      imageAnswers,
    };
  }

  const seenQ = new Set();
  const seenA = new Set();
  const questions = [];
  const answers = [];
  for (const p of list) {
    for (const q of p.questions ?? []) {
      const key = questionKey(q);
      if (seenQ.has(key)) continue;
      seenQ.add(key);
      questions.push(structuredClone(q));
    }
    for (const a of p.answers ?? []) {
      const key = answerKey(a);
      if (!key || seenA.has(key)) continue;
      seenA.add(key);
      answers.push(a);
    }
  }
  return {
    mode: 'general',
    label: list.length === 1 ? (list[0].label ?? '') : `${list.length} 個經典卡包`,
    questions,
    answers,
    imageQuestions: [],
    imageAnswers: [],
  };
}

/**
 * 依據目前試玩選擇的卡包組合產生穩定的儲存鍵。
 * 單一卡包沿用原本的 entryId，完全相容既有歷史紀錄與暫存。
 * @param {'text'|'image'|'gif'} mode
 * @param {string[]} entryIds
 */
export function gameSelectionKey(mode, entryIds) {
  const unique = [...new Set((entryIds ?? []).filter(Boolean))].sort();
  if (unique.length === 1) return unique[0];
  if (unique.length === 0) return '';
  const tag = mode === 'gif' ? 'gif' : (mode === 'image' ? 'image' : 'text');
  return `combo:${tag}:${unique.join(',')}`;
}

/**
 * 依題目／情境文字長度計算白板動態字級（rem）。
 * 文字越短字體越大，確保短題有張力、長題完整呈現不爆版。
 * @param {string} text
 * @param {{isImage?: boolean}} [options]
 * @returns {number}
 */
export function computeWhiteboardFontSize(text, { isImage = false } = {}) {
  const len = String(text ?? '').trim().length;
  if (isImage) {
    if (len <= 10) return 2.35;
    if (len <= 18) return 2.0;
    if (len <= 28) return 1.65;
    if (len <= 44) return 1.4;
    if (len <= 80) return 1.15;
    if (len <= 150) return 0.98;
    return 0.84;
  }
  if (len <= 8) return 2.95;
  if (len <= 14) return 2.55;
  if (len <= 22) return 2.15;
  if (len <= 32) return 1.8;
  if (len <= 46) return 1.52;
  if (len <= 64) return 1.32;
  if (len <= 100) return 1.12;
  if (len <= 160) return 0.96;
  if (len <= 240) return 0.86;
  return 0.78;
}

/**
 * 依題目空格數拆分題庫為「單格題」與「雙格題」。
 * @param {object[]} questions
 */
export function splitQuestionsByBlanks(questions) {
  const list = Array.isArray(questions) ? questions : [];
  return {
    oneBlank: list.filter((q) => questionBlankCount(q) === 1),
    twoBlank: list.filter((q) => questionBlankCount(q) === 2),
  };
}

/**
 * 檢查卡包是否具備「一般反轉」1張 / 2張 條件：
 * - 1張：至少 1 張答案卡 + 至少 1 張單格題目
 * - 2張：至少 2 張不同答案卡 + 至少 1 張雙格題目
 * @param {object} pack
 * @returns {{canOne: boolean, canTwo: boolean}}
 */
export function getReverseTextAvailability(pack) {
  const answersLen = new Set((pack?.answers ?? []).map(answerKey).filter(Boolean)).size;
  const { oneBlank, twoBlank } = splitQuestionsByBlanks(pack?.questions ?? []);
  return {
    canOne: answersLen >= 1 && oneBlank.length > 0,
    canTwo: answersLen >= 2 && twoBlank.length > 0,
  };
}

/**
 * 抽取指定張數的「不重複」答案卡作為反轉模式白板主角。
 * 若可用不重複答案少於 count，回傳 null（絕不重複補齊）。
 */
function drawReversePromptAnswers(answers, count, { exclude = [], rng = Math.random } = {}) {
  const uniqueMap = new Map();
  for (const a of answers ?? []) {
    const key = answerKey(a);
    if (key && !uniqueMap.has(key)) uniqueMap.set(key, a);
  }
  const uniqueAll = [...uniqueMap.values()];
  if (uniqueAll.length < count) return null;

  const excludeSet = new Set(exclude.map(answerKey).filter(Boolean));
  const fresh = uniqueAll.filter((a) => !excludeSet.has(answerKey(a)));
  const pool = fresh.length >= count ? fresh : uniqueAll;

  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

/**
 * 抽取指定數量的題目卡作為反轉模式手牌（不重複，避免 excludeKeys）。
 */
function drawQuestionHand(questions, count = HAND_SIZE, { excludeKeys = [], rng = Math.random } = {}) {
  if (!Array.isArray(questions) || questions.length === 0 || count <= 0) return [];
  const excludeSet = new Set(excludeKeys);
  const pool = questions.filter((q) => !excludeSet.has(questionKey(q)));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count).map((q) => structuredClone(q));
}

/**
 * 建立「一般反轉」回合狀態：
 * - promptCount === 1：白板 1 張答案卡，手牌只抽單格題目
 * - promptCount === 2：白板 2 張不重複答案卡，手牌只抽雙格題目
 * 條件不符時自動退回另一種可玩張數；若皆不可玩回傳 null。
 */
export function createReverseRoundState(pack, { promptCount = 1, prevPrompt = null, rng = Math.random } = {}) {
  const avail = getReverseTextAvailability(pack);
  let actualCount = promptCount === 2 ? 2 : 1;
  if (actualCount === 2 && !avail.canTwo) actualCount = avail.canOne ? 1 : 0;
  if (actualCount === 1 && !avail.canOne) actualCount = avail.canTwo ? 2 : 0;
  if (!actualCount) return null;

  const { oneBlank, twoBlank } = splitQuestionsByBlanks(pack?.questions ?? []);
  const questionPool = actualCount === 2 ? twoBlank : oneBlank;
  const exclude = Array.isArray(prevPrompt) ? prevPrompt : [];
  const promptAnswers = drawReversePromptAnswers(pack?.answers ?? [], actualCount, { exclude, rng });
  if (!promptAnswers) return null;
  const hand = drawQuestionHand(questionPool, HAND_SIZE, { rng });
  if (!hand.length) return null;

  return {
    mode: 'text',
    packMode: 'text',
    variant: 'reverse',
    reverse: true,
    promptCount: actualCount,
    question: promptAnswers,
    blanksCount: 1,
    hand,
    selectedAnswers: [null],
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 建立「圖片反轉／動圖反轉」回合狀態：
 * 白板 1 張圖片／動圖，手牌為情境文字卡（最多 11 張）。
 */
export function createReverseImageRoundState(pack, { prevPromptUrl = null, rng = Math.random } = {}) {
  const imageAnswers = pack?.imageAnswers ?? [];
  const imageQuestions = pack?.imageQuestions ?? [];
  if (!imageAnswers.length || !imageQuestions.length) return null;

  const prevUrl = prevPromptUrl ? String(prevPromptUrl).trim() : '';
  const candidates = prevUrl && imageAnswers.length > 1
    ? imageAnswers.filter((c) => String(c?.url ?? '').trim() !== prevUrl)
    : imageAnswers;
  const pool = candidates.length > 0 ? candidates : imageAnswers;
  const pickedImg = structuredClone(pool[Math.floor(rng() * pool.length)]);

  const uniqueScenarios = [...new Map(
    imageQuestions.map((q) => [imageQuestionKey(q), String(q)]).filter(([k]) => Boolean(k)),
  ).values()];
  const shuffled = [...uniqueScenarios];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const hand = shuffled.slice(0, HAND_SIZE);
  if (!hand.length) return null;

  return {
    mode: 'image',
    variant: 'reverse',
    reverse: true,
    packMode: pack?.mode === 'gif' ? 'gif' : 'image',
    promptCount: 1,
    question: pickedImg,
    blanksCount: 1,
    hand,
    selectedAnswers: [null],
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 反轉模式：更換白板主角（答案卡／圖片卡／動圖卡），並將已選卡片退回手牌。
 */
export function refreshReverseRoundPrompt(round, pack, rng = Math.random) {
  if (!round || !round.reverse || round.isSubmitted) return false;
  if (round.selectedAnswers[0] !== null) {
    round.hand.push(round.selectedAnswers[0]);
    round.selectedAnswers = [null];
  }
  if (round.mode === 'image') {
    const imageAnswers = pack?.imageAnswers ?? [];
    if (!imageAnswers.length) return false;
    const prevUrl = String(round.question?.url ?? '').trim();
    const candidates = prevUrl && imageAnswers.length > 1
      ? imageAnswers.filter((c) => String(c?.url ?? '').trim() !== prevUrl)
      : imageAnswers;
    const pool = candidates.length > 0 ? candidates : imageAnswers;
    round.question = structuredClone(pool[Math.floor(rng() * pool.length)]);
    return true;
  }
  const nextAnswers = drawReversePromptAnswers(pack?.answers ?? [], round.promptCount === 2 ? 2 : 1, {
    exclude: Array.isArray(round.question) ? round.question : [],
    rng,
  });
  if (!nextAnswers) return false;
  round.question = nextAnswers;
  return true;
}

/**
 * 反轉模式：重抽底部手牌（題目卡或情境卡），保留目前已選定的卡片。
 */
export function redrawReverseRoundHand(round, pack, rng = Math.random) {
  if (!round || !round.reverse || round.isSubmitted) return false;
  const placed = round.selectedAnswers[0] !== null ? [round.selectedAnswers[0]] : [];
  const drawCount = Math.max(1, HAND_SIZE - placed.length);

  if (round.mode === 'image') {
    const imageQuestions = pack?.imageQuestions ?? [];
    if (!imageQuestions.length) return false;
    const placedSet = new Set(placed.map(imageQuestionKey));
    const pool = [...new Map(
      imageQuestions.map((q) => [imageQuestionKey(q), String(q)]).filter(([k]) => k && !placedSet.has(k)),
    ).values()];
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    round.hand = shuffled.slice(0, drawCount);
    return true;
  }

  const { oneBlank, twoBlank } = splitQuestionsByBlanks(pack?.questions ?? []);
  const questionPool = round.promptCount === 2 ? twoBlank : oneBlank;
  if (!questionPool.length) return false;
  round.hand = drawQuestionHand(questionPool, drawCount, {
    excludeKeys: placed.map(questionKey),
    rng,
  });
  return true;
}

/**
 * 建立「命題經典」回合狀態：玩家自寫填空題，系統發 11 張答案手牌。
 */
export function createPromptRoundState(pack, { rng = Math.random } = {}) {
  const answers = pack?.answers ?? [];
  if (!answers.length) return null;
  const hand = drawRandomHand(answers, HAND_SIZE, { minRequired: 2, rng });
  return {
    mode: 'text',
    packMode: 'text',
    variant: 'prompt',
    reverse: false,
    promptInput: '',
    question: null,
    blanksCount: 0,
    hand,
    selectedAnswers: [],
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 建立「命題簡報／命題動圖」回合狀態：玩家自寫情境文字，系統發 11 張圖片／動圖手牌。
 */
export function createPromptImageRoundState(pack, { rng = Math.random } = {}) {
  const imageAnswers = pack?.imageAnswers ?? [];
  if (!imageAnswers.length) return null;
  const hand = drawRandomImageHand(imageAnswers, HAND_SIZE, { minRequired: 1, rng });
  return {
    mode: 'image',
    packMode: pack?.mode === 'gif' ? 'gif' : 'image',
    variant: 'prompt',
    reverse: false,
    promptInput: '',
    question: '',
    blanksCount: 1,
    hand,
    selectedAnswers: [null],
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 更新「命題系列」自寫題目／情境文字，並安全調整空格與退回多餘的已選卡片。
 * @returns {{ok: boolean, error: string|null}}
 */
export function updatePromptRoundInput(round, rawText) {
  if (!round || round.isSubmitted) return { ok: false, error: null };
  round.promptInput = String(rawText ?? '');
  if (round.mode === 'image') {
    const trimmed = round.promptInput.trim();
    round.question = trimmed;
    return { ok: trimmed.length > 0, error: null };
  }
  const trimmed = round.promptInput.trim();
  if (!trimmed) {
    const returned = (round.selectedAnswers ?? []).filter((a) => a !== null);
    round.hand.push(...returned);
    round.question = null;
    round.blanksCount = 0;
    round.selectedAnswers = [];
    return { ok: false, error: null };
  }
  let q;
  try {
    q = parseSmartQuestionText(round.promptInput);
  } catch (err) {
    return { ok: false, error: err?.message ?? '題目格式不正確' };
  }
  const nextBlanks = questionBlankCount(q);
  const prev = Array.isArray(round.selectedAnswers) ? round.selectedAnswers : [];
  const kept = prev.slice(0, nextBlanks);
  const overflow = prev.slice(nextBlanks).filter((a) => a !== null);
  if (overflow.length) round.hand.push(...overflow);
  while (kept.length < nextBlanks) kept.push(null);
  round.question = q;
  round.blanksCount = nextBlanks;
  round.selectedAnswers = kept;
  return { ok: true, error: null };
}

/**
 * 建立「即興填空」回合狀態：系統抽填空題，玩家自由填詞。
 */
export function createFillRoundState(pack, { prevQuestion = null, rng = Math.random } = {}) {
  const questions = pack?.questions ?? [];
  if (!questions.length) return null;
  const question = drawRandomQuestion(questions, prevQuestion, rng);
  const blanksCount = questionBlankCount(question);
  return {
    mode: 'text',
    packMode: 'text',
    variant: 'fill',
    reverse: false,
    question,
    blanksCount,
    hand: [],
    selectedAnswers: Array(blanksCount).fill(''),
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 建立「看圖配文／動圖配文」回合狀態：系統抽圖片／動圖，玩家自由寫配文。
 */
export function createFillImageRoundState(pack, { prevPromptUrl = null, rng = Math.random } = {}) {
  const imageAnswers = pack?.imageAnswers ?? [];
  if (!imageAnswers.length) return null;
  const prevUrl = prevPromptUrl ? String(prevPromptUrl).trim() : '';
  const candidates = prevUrl && imageAnswers.length > 1
    ? imageAnswers.filter((c) => String(c?.url ?? '').trim() !== prevUrl)
    : imageAnswers;
  const pool = candidates.length > 0 ? candidates : imageAnswers;
  const pickedImg = structuredClone(pool[Math.floor(rng() * pool.length)]);
  return {
    mode: 'image',
    packMode: pack?.mode === 'gif' ? 'gif' : 'image',
    variant: 'fill',
    reverse: false,
    question: pickedImg,
    blanksCount: 1,
    hand: [],
    selectedAnswers: [''],
    isSubmitted: false,
    lastRecordId: null,
  };
}

/**
 * 填詞系列：更換題目／圖片／動圖，並清空已輸入的自由文字。
 */
export function refreshFillRoundPrompt(round, pack, rng = Math.random) {
  if (!round || round.variant !== 'fill' || round.isSubmitted) return false;
  if (round.mode === 'image') {
    const imageAnswers = pack?.imageAnswers ?? [];
    if (!imageAnswers.length) return false;
    const prevUrl = String(round.question?.url ?? '').trim();
    const candidates = prevUrl && imageAnswers.length > 1
      ? imageAnswers.filter((c) => String(c?.url ?? '').trim() !== prevUrl)
      : imageAnswers;
    const pool = candidates.length > 0 ? candidates : imageAnswers;
    round.question = structuredClone(pool[Math.floor(rng() * pool.length)]);
    round.blanksCount = 1;
    round.selectedAnswers = [''];
    return true;
  }
  const questions = pack?.questions ?? [];
  if (!questions.length) return false;
  const nextQ = drawRandomQuestion(questions, round.question, rng);
  const blanksCount = questionBlankCount(nextQ);
  round.question = nextQ;
  round.blanksCount = blanksCount;
  round.selectedAnswers = Array(blanksCount).fill('');
  return true;
}

/**
 * 依回合狀態正規化產生歷史紀錄物件（供 submitRound 與存圖備援共用）。
 * 反轉與填詞圖片模式會自動正規化為 { question: 題目/情境, answers: 答案/圖片 }，
 * 並保留 packMode（'text' | 'image' | 'gif'）與 variant（'normal' | 'reverse' | 'prompt' | 'fill'）。
 */
export function buildRoundRecord(round, { id = null, now = Date.now() } = {}) {
  if (!round) return null;
  const variant = round.variant ?? (round.reverse ? 'reverse' : 'normal');
  if (variant !== 'prompt' && (round.question === null || round.question === undefined)) return null;
  const recordId = id ?? round.lastRecordId ?? `${now}-${Math.random().toString(36).slice(2, 7)}`;
  const isMedia = round.mode === 'image';
  const packMode = isMedia ? (round.packMode === 'gif' ? 'gif' : 'image') : 'text';

  if (variant === 'reverse') {
    if (isMedia) {
      return {
        id: recordId,
        mode: 'image',
        packMode,
        variant: 'reverse',
        reverse: true,
        question: String(round.selectedAnswers?.[0] ?? ''),
        answers: [structuredClone(round.question)],
        timestamp: now,
      };
    }
    const pickedQ = structuredClone(round.selectedAnswers?.[0] ?? { segmentA: '', segmentB: '', segmentC: '' });
    const needed = questionBlankCount(pickedQ);
    const promptAns = Array.isArray(round.question)
      ? round.question.slice(0, needed).map((a) => String(a))
      : [String(round.question)];
    return {
      id: recordId,
      mode: 'text',
      packMode: 'text',
      variant: 'reverse',
      reverse: true,
      question: pickedQ,
      answers: promptAns,
      timestamp: now,
    };
  }
  if (variant === 'fill') {
    if (isMedia) {
      return {
        id: recordId,
        mode: 'image',
        packMode,
        variant: 'fill',
        reverse: false,
        question: String(round.selectedAnswers?.[0] ?? '').trim(),
        answers: [structuredClone(round.question)],
        timestamp: now,
      };
    }
    return {
      id: recordId,
      mode: 'text',
      packMode: 'text',
      variant: 'fill',
      reverse: false,
      question: structuredClone(round.question),
      answers: (round.selectedAnswers ?? []).map((a) => String(a ?? '').trim()),
      timestamp: now,
    };
  }
  return {
    id: recordId,
    mode: isMedia ? 'image' : 'text',
    packMode,
    variant: variant === 'prompt' ? 'prompt' : 'normal',
    reverse: false,
    question: isMedia ? String(round.question ?? '').trim() : structuredClone(round.question),
    answers: (round.selectedAnswers ?? []).filter((a) => a !== null).map((a) => structuredClone(a)),
    timestamp: now,
  };
}

/**
 * 提交本回合填空，回傳歷史紀錄物件。
 * 反轉模式提交時會自動正規化為 { question: 題目/情境, answers: 答案/圖片, reverse: true }，
 * 以便共用既有的歷史紀錄列表與 Canvas 2D 匯出圖片功能。
 */
export function submitRound(round, now = Date.now()) {
  if (!canSubmitRound(round)) return null;
  round.isSubmitted = true;
  const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
  round.lastRecordId = id;
  return buildRoundRecord(round, { id, now });
}

/* ------------------------------------------------------------------ */
/* 歷史紀錄與回合暫存                                                  */
/* ------------------------------------------------------------------ */

export function loadPlayHistory(storage, entryId) {
  if (!entryId) return [];
  try {
    const raw = storage.getItem(`${PLAY_HISTORY_PREFIX}${entryId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r) => r && typeof r === 'object' && r.question && Array.isArray(r.answers));
  } catch {
    return [];
  }
}

export function savePlayHistory(storage, entryId, records) {
  if (!entryId) return false;
  try {
    const trimmed = records.slice(0, MAX_PLAY_HISTORY);
    if (trimmed.length === 0) {
      storage.removeItem?.(`${PLAY_HISTORY_PREFIX}${entryId}`);
    } else {
      storage.setItem(`${PLAY_HISTORY_PREFIX}${entryId}`, JSON.stringify(trimmed));
    }
    return true;
  } catch {
    return false;
  }
}

export function loadPlaySession(sessionStore, entryId) {
  if (!entryId || !sessionStore) return null;
  try {
    const raw = sessionStore.getItem(`${PLAY_SESSION_PREFIX}${entryId}`);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.hand) || !Array.isArray(data.selectedAnswers)) {
      return null;
    }
    const mode = data.mode === 'image' ? 'image' : 'text';
    const reverse = Boolean(data.reverse);
    const variant = ['normal', 'reverse', 'prompt', 'fill'].includes(data.variant)
      ? data.variant
      : (reverse ? 'reverse' : 'normal');
    if (variant !== 'prompt' && (data.question === null || data.question === undefined)) {
      return null;
    }
    const blanksCount = variant === 'prompt'
      ? (mode === 'image' ? 1 : (data.question ? questionBlankCount(data.question) : 0))
      : ((mode === 'image' || variant === 'reverse') ? 1 : questionBlankCount(data.question));
    return {
      mode,
      packMode: data.packMode === 'gif' ? 'gif' : (mode === 'image' ? 'image' : 'text'),
      variant,
      reverse: variant === 'reverse',
      promptCount: data.promptCount === 2 ? 2 : 1,
      promptInput: typeof data.promptInput === 'string' ? data.promptInput : '',
      question: data.question ?? (mode === 'image' ? '' : null),
      blanksCount,
      hand: data.hand,
      selectedAnswers: data.selectedAnswers,
      isSubmitted: Boolean(data.isSubmitted),
      lastRecordId: data.lastRecordId ?? null,
    };
  } catch {
    return null;
  }
}

export function savePlaySession(sessionStore, entryId, round) {
  if (!entryId || !sessionStore) return;
  try {
    if (!round) {
      sessionStore.removeItem(`${PLAY_SESSION_PREFIX}${entryId}`);
    } else {
      sessionStore.setItem(`${PLAY_SESSION_PREFIX}${entryId}`, JSON.stringify(round));
    }
  } catch {
    // 忽略 sessionStorage 配額或存取限制
  }
}

/* ------------------------------------------------------------------ */
/* Canvas 2D 造句分享圖片產生器                                        */
/* ------------------------------------------------------------------ */

function isLightHexColor(hex) {
  const m = String(hex ?? '').match(/^#([0-9A-Fa-f]{6})$/);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // 相對亮度近似值
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.72;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * 將單筆歷史造句紀錄繪製成高解析度 JPEG Data URL，供下載保存與分享。
 * @param {{question: object, answers: string[], timestamp?: number}} record
 * @param {{packLabel?: string}} [options]
 * @returns {string} data:image/jpeg;base64,...
 */
export function renderRecordToDataUrl(record, { packLabel = '填空派對' } = {}) {
  if (typeof document === 'undefined') {
    throw new Error('圖片匯出需要在瀏覽器環境中執行');
  }
  const width = 800;
  const padX = 56;
  const innerWidth = width - padX * 2;
  const fontSize = 30;
  const lineHeight = 52;
  const fontFamily = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

  // 建立測量用畫布
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = `700 ${fontSize}px ${fontFamily}`;

  // 組裝字元 token 清單，支援題目段落與單色／多色答案底線／深色襯底
  const segments = [];
  const pushAnswerSegments = (rawAns) => {
    const parsed = parseColoredText(rawAns ?? '＿＿');
    const segs = parsed.segments.filter((s) => s.text.length > 0);
    if (!segs.length) {
      segments.push({ text: ' ＿＿ ', isAnswer: true, color: null });
      return;
    }
    segments.push({ text: ' ', isAnswer: true, color: segs[0].color });
    for (const s of segs) {
      segments.push({ text: s.text, isAnswer: true, color: s.color });
    }
    segments.push({ text: ' ', isAnswer: true, color: segs[segs.length - 1].color });
  };
  const q = record.question ?? { segmentA: '', segmentB: '', segmentC: '' };
  segments.push({ text: q.segmentA ?? '', isAnswer: false, color: null });
  pushAnswerSegments(record.answers?.[0] ?? '＿＿');
  segments.push({ text: q.segmentB ?? '', isAnswer: false, color: null });
  if (questionBlankCount(q) === 2 && (record.answers?.length ?? 0) > 1) {
    pushAnswerSegments(record.answers[1] ?? '＿＿');
    segments.push({ text: q.segmentC ?? '', isAnswer: false, color: null });
  }

  const tokens = [];
  for (const seg of segments) {
    for (const ch of [...seg.text]) {
      if (ch === '\r') continue;
      tokens.push({
        ch,
        isAnswer: seg.isAnswer,
        color: seg.color,
        width: ch === '\n' ? 0 : mctx.measureText(ch).width,
      });
    }
  }

  // 自動斷行計算
  const lines = [[]];
  let lineW = 0;
  for (const tok of tokens) {
    if (tok.ch === '\n') {
      lines.push([]);
      lineW = 0;
      continue;
    }
    if (lineW + tok.width > innerWidth && lines[lines.length - 1].length > 0) {
      lines.push([]);
      lineW = 0;
    }
    lines[lines.length - 1].push(tok);
    lineW += tok.width;
  }

  const headerH = 74;
  const bodyTop = headerH + 36;
  const bodyH = Math.max(1, lines.length) * lineHeight;
  const footerH = 56;
  const height = bodyTop + bodyH + footerH + 28;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 背景與卡片外框
  ctx.fillStyle = '#deeceb';
  ctx.fillRect(0, 0, width, height);

  const cardX = 20;
  const cardY = 20;
  const cardW = width - 40;
  const cardH = height - 40;

  drawRoundedRect(ctx, cardX, cardY + 4, cardW, cardH, 24);
  ctx.fillStyle = '#b8d4d9';
  ctx.fill();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#28a89b';
  ctx.stroke();

  // 頂部色條與標題
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.clip();
  ctx.fillStyle = '#28a89b';
  ctx.fillRect(cardX, cardY, cardW, 54);
  ctx.font = `800 18px ${fontFamily}`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  const textModeTitle = getPlayModeLabel('text', record?.variant ?? (record?.reverse ? 'reverse' : 'normal'));
  ctx.fillText(`填空派對｜${textModeTitle}｜${(packLabel || '未命名卡包').trim()}`, padX, cardY + 27);
  ctx.restore();

  // 繪製內文與答案
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'alphabetic';

  lines.forEach((lineTokens, rowIdx) => {
    const baselineY = bodyTop + rowIdx * lineHeight + fontSize;
    let cursorX = padX;

    // 先將同行連續的答案 token 合併繪製圓角底色或底線
    let idx = 0;
    while (idx < lineTokens.length) {
      const first = lineTokens[idx];
      if (!first.isAnswer) {
        ctx.fillStyle = '#0d3642';
        ctx.fillText(first.ch, cursorX, baselineY);
        cursorX += first.width;
        idx++;
        continue;
      }
      let end = idx;
      let runW = 0;
      while (end < lineTokens.length && lineTokens[end].isAnswer && lineTokens[end].color === first.color) {
        runW += lineTokens[end].width;
        end++;
      }
      const rawColor = first.color;
      const needsDarkChip = rawColor && isLightHexColor(rawColor);
      if (needsDarkChip) {
        drawRoundedRect(ctx, cursorX + 2, baselineY - fontSize - 2, Math.max(8, runW - 4), fontSize + 12, 10);
        ctx.fillStyle = '#28a89b';
        ctx.fill();
      } else {
        // 底線強調
        ctx.fillStyle = rawColor || '#1e7f7a';
        ctx.fillRect(cursorX + 4, baselineY + 6, Math.max(8, runW - 8), 3.5);
      }

      ctx.fillStyle = rawColor || '#1e7f7a';
      let subX = cursorX;
      for (let k = idx; k < end; k++) {
        ctx.fillText(lineTokens[k].ch, subX, baselineY);
        subX += lineTokens[k].width;
      }
      cursorX = subX;
      idx = end;
    }
  });

  // 底部時間戳記
  const timeStr = record.timestamp
    ? new Date(record.timestamp).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
    : '';
  if (timeStr) {
    ctx.font = `600 14px ${fontFamily}`;
    ctx.fillStyle = '#4f7c86';
    ctx.textAlign = 'right';
    ctx.fillText(timeStr, width - padX, height - 36);
    ctx.textAlign = 'left';
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * 載入遠端圖片（crossOrigin=anonymous），供 Canvas 2D 繪製匯出。
 * @param {string} url
 * @returns {Promise<HTMLImageElement>}
 */
function loadImageForCanvas(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('圖片載入失敗或目標伺服器不允許跨域匯出（CORS）'));
    img.src = url;
  });
}

/**
 * 將圖片模式的一筆歷史紀錄（情境卡文字 + 圖片答案卡）繪製成 JPEG Data URL。
 * @param {{question: string, answers: {url: string, width?: number, height?: number}[], timestamp?: number}} record
 * @param {{packLabel?: string}} [options]
 * @returns {Promise<string>}
 */
export async function renderImageRecordToDataUrl(record, { packLabel = '填空派對' } = {}) {
  if (typeof document === 'undefined') {
    throw new Error('圖片匯出需要在瀏覽器環境中執行');
  }
  const answerCard = record?.answers?.[0];
  const imgUrl = String(answerCard?.url ?? '');
  if (!imgUrl) throw new Error('此紀錄沒有圖片內容');

  const img = await loadImageForCanvas(imgUrl);

  const width = 800;
  const padX = 48;
  const innerWidth = width - padX * 2;
  const fontSize = 26;
  const lineHeight = 40;
  const fontFamily = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = `700 ${fontSize}px ${fontFamily}`;

  const qText = String(record?.question ?? '');
  const lines = [''];
  for (const ch of [...qText]) {
    if (ch === '\r') continue;
    if (ch === '\n') {
      lines.push('');
      continue;
    }
    const candidate = lines[lines.length - 1] + ch;
    if (mctx.measureText(candidate).width > innerWidth && lines[lines.length - 1].length > 0) {
      lines.push(ch);
    } else {
      lines[lines.length - 1] = candidate;
    }
  }

  // 計算圖片縮放尺寸（等比置中，上限 640x480）
  const maxImgW = innerWidth - 24;
  const maxImgH = 480;
  const natW = img.naturalWidth || answerCard?.width || 500;
  const natH = img.naturalHeight || answerCard?.height || 500;
  const scale = Math.min(maxImgW / natW, maxImgH / natH, 1.5);
  const drawW = Math.max(1, Math.round(natW * scale));
  const drawH = Math.max(1, Math.round(natH * scale));

  const headerH = 74;
  const textTop = headerH + 28;
  const textH = Math.max(1, lines.length) * lineHeight;
  const imgBoxTop = textTop + textH + 20;
  const imgBoxH = drawH + 24;
  const footerH = 48;
  const height = imgBoxTop + imgBoxH + footerH + 16;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 背景與卡片外框
  ctx.fillStyle = '#deeceb';
  ctx.fillRect(0, 0, width, height);

  const cardX = 20;
  const cardY = 20;
  const cardW = width - 40;
  const cardH = height - 40;

  drawRoundedRect(ctx, cardX, cardY + 4, cardW, cardH, 24);
  ctx.fillStyle = '#b8d4d9';
  ctx.fill();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#28a89b';
  ctx.stroke();

  // 頂部色條與標題
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.clip();
  ctx.fillStyle = '#28a89b';
  ctx.fillRect(cardX, cardY, cardW, 54);
  ctx.font = `800 18px ${fontFamily}`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  const mediaModeTitle = getPlayModeLabel(
    record?.packMode === 'gif' ? 'gif' : 'image',
    record?.variant ?? (record?.reverse ? 'reverse' : 'normal'),
  );
  ctx.fillText(`填空派對｜${mediaModeTitle}｜${(packLabel || '未命名卡包').trim()}`, padX, cardY + 27);
  ctx.restore();

  // 情境文字
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.fillStyle = '#0d3642';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  lines.forEach((line, i) => {
    ctx.fillText(line, width / 2, textTop + i * lineHeight + fontSize);
  });
  ctx.textAlign = 'left';

  // 圖片答案框
  const frameX = (width - drawW - 16) / 2;
  const frameY = imgBoxTop;
  const frameW = drawW + 16;
  const frameH = drawH + 16;
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 16);
  ctx.fillStyle = '#28a89b';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fde047';
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, frameX + 8, frameY + 8, drawW, drawH, 10);
  ctx.clip();
  ctx.drawImage(img, frameX + 8, frameY + 8, drawW, drawH);
  ctx.restore();

  // 底部時間戳記
  const timeStr = record.timestamp
    ? new Date(record.timestamp).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
    : '';
  if (timeStr) {
    ctx.font = `600 14px ${fontFamily}`;
    ctx.fillStyle = '#4f7c86';
    ctx.textAlign = 'right';
    ctx.fillText(timeStr, width - padX, height - 34);
    ctx.textAlign = 'left';
  }

  try {
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    throw new Error('目標圖片伺服器禁止跨域讀取像素（CORS），無法匯出成單張圖片；可改為右鍵儲存圖片或截圖。');
  }
}
