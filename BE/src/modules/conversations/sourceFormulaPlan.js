import { compoundAnswer } from './compoundAnswer.js';
import { normalizeConceptText } from './queryTerms.js';

export function needsFormulaVisual(question = '', intent) {
  const text = normalizeConceptText(question);
  const explicit =
    /cong thuc|bieu thuc|dinh luat|phuong trinh|so mol|formula|equation/u.test(text) ||
    /[\p{L}\p{N})]\s*[=≈∝]/u.test(question);
  // A comparison of material properties must not become a formula question
  // merely because the relevant PDF chunk also contains an equation.
  if (/so sanh|phan biet|khac (?:nhau|gi)|compare|difference/u.test(text) && !explicit)
    return false;
  return explicit || intent === 'formula';
}

// Presentation follows verified PDF content, not the model's tra_loi_nguoi_dung between
// "knowledge" and "formula". Exercise generation/solving keeps its own pipeline.
export function sourceFormulaPlan(sources, { intent, cau_hoi: question, query = question }) {
  if (!['knowledge', 'formula'].includes(intent)) return null;
  if (!needsFormulaVisual(question, intent)) return null;
  for (const topic of new Set([question, query])) {
    if (!topic?.trim()) continue;
    const original = compoundAnswer(sources, topic);
    const candidates = original.blocks.filter(
      (block) => block.type === 'formula_image' && block.source,
    );
    if (original.trang_thai === 'answered' && candidates.length && candidates.length <= 6) {
      return { ...original, candidates };
    }
  }
  return null;
}
