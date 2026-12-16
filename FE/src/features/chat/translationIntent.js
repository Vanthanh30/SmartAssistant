// Used only to enable sending language requests without an uploaded PDF.
// The backend resolves the sentence and performs the actual classification.
export function isTranslationQuestion(question, latestAnswer) {
  const text = String(question || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/giu, 'd').toLowerCase().trim();
  return /\b(?:dich(?!\s+(?:vu|benh|chuyen)\b)|translate|translation)\b/u.test(text) ||
    (/["“][a-z][a-z\s.,!?'-]*["”]/iu.test(String(question || '')) && /\bnghia\b/u.test(text)) ||
    /\b(?:nghia(?:\s+tieng\s+viet)?\s+(?:cua\s+)?(?:cau|cum tu|tu|doan)|(?:cau|tu)\s+(?:tren|nay|do)\s+(?:co\s+)?nghia|what does (?:this|that|the above) (?:sentence|word|phrase) mean)\b/u.test(text) ||
    (/\b(?:tu vung|ngu phap|vocabulary|grammar)\b/u.test(text) && /\b(?:cau|doan)\s+(?:tren|nay|do)|\b(?:this|that|previous) sentence\b/u.test(text)) ||
    (latestAnswer?.responseTask === 'translation' && (
      /^(?:(?:cau|tu|doan|vi du|sentence|word|number)\s*(?:thu\s*)?\d+|tat ca|ca hai|all|both)[\s.!?]*$/u.test(text) ||
      /^(?:(?:(?:giai thich|phan tich|explain)(?: them)?\s+)?(?:tu vung|ngu phap|vocabulary|grammar)|(?:(?:cho|them|cho them|give|add)\s+)?(?:vi du song ngu|bilingual examples?))[.!?]*$/u.test(text)
    ));
}
