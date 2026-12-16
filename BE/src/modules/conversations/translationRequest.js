const fold = (text) =>
  String(text || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase();

export function translationOptions(question) {
  const text = fold(question).replace(/["“][^"”]*["”]/gu, ' ');
  const negated = (terms) =>
    new RegExp(`\\b(?:khong|ko|dung|without|no)\\b.{0,35}\\b(?:${terms})\\b`, 'u').test(text);
  const targets = [
    ...text.matchAll(
      /\b(?:sang|ra|thanh|to|into|in)\s+(?:tieng\s+)?(anh|english|viet|vietnamese)\b/gu,
    ),
  ];
  return {
    vocabulary:
      /\b(?:tu vung|vocabulary|word meanings?)\b/u.test(text) && !negated('tu vung|vocabulary'),
    grammar:
      /\b(?:ngu phap|grammar|cau truc cau|phan tich cau)\b/u.test(text) &&
      !negated('ngu phap|grammar|cau truc cau|phan tich cau'),
    examples:
      /\b(?:cho|tao|them|lay|neu|give|create|add|provide)\b.{0,30}\b(?:vi du|examples?)\b|\b(?:va|and)\s+(?:\d+\s+)?(?:vi du|examples?)\b|^(?:vi du song ngu|bilingual examples?)[.!?]*$/u.test(
        text,
      ) && !negated('vi du|examples?'),
    targetLanguage: /^(?:anh|english)$/u.test(targets.at(-1)?.[1] || '') ? 'en' : 'vi',
  };
}

// Fast recognition of explicit language tasks; semantic classification handles
// other wording. Conceptual questions about the meaning of a formula stay in RAG.
export function translationUnderstanding(question, history = []) {
  const text = fold(question).trim();
  const explicit = /\b(?:dich(?!\s+(?:vu|benh|chuyen)\b)|translate|translation)\b/u.test(text);
  const quotedMeaning =
    /["“][a-z][a-z\s.,!?'-]*["”]/iu.test(String(question || '')) && /\bnghia\b/u.test(text);
  const meaning =
    /\b(?:nghia(?:\s+tieng\s+viet)?\s+(?:cua\s+)?(?:cau|cum\s+tu|tu|doan)(?:\s|$)|(?:cau|cum\s+tu|tu)\s+(?:tren|nay|do|vua\s+roi)\s+(?:co\s+)?nghia|what\s+does\s+(?:this|that|the\s+above)\s+(?:sentence|word|phrase)\s+mean)\b/u.test(
      text,
    );
  const languageDetail =
    /\b(?:tu vung|ngu phap|vocabulary|grammar)\b/u.test(text) &&
    /\b(?:cau|doan|sentence|phrase)\s+(?:tren|nay|do|above|previous)|\b(?:this|that|previous)\s+sentence\b/u.test(
      text,
    );
  const last = [...history].reverse().find((turn) => turn.role === 'assistant');
  const selection =
    last?.context?.responseTask === 'translation' &&
    /^(?:(?:cau|tu|doan|vi du|sentence|word|number)\s*(?:thu\s*)?\d+|tat ca|ca hai|all|both)[\s.!?]*$/u.test(
      text,
    );
  const contextualDetail =
    last?.context?.responseTask === 'translation' &&
    /^(?:(?:(?:giai thich|phan tich|explain)(?: them)?\s+)?(?:tu vung|ngu phap|vocabulary|grammar)|(?:(?:cho|them|cho them|give|add)\s+)?(?:vi du song ngu|bilingual examples?))[.!?]*$/u.test(
      text,
    );
  if (!explicit && !quotedMeaning && !meaning && !languageDetail && !selection && !contextualDetail)
    return null;
  return {
    intent: 'translate',
    query: question,
    originalQuestion: question,
    needsClarification: false,
    understandingSource: 'language-task',
  };
}
