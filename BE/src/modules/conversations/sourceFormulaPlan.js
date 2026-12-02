import { compoundAnswer } from './compoundAnswer.js';

// Presentation follows verified PDF content, not the model's choice between
// "knowledge" and "formula". Exercise generation/solving keeps its own pipeline.
export function sourceFormulaPlan(sources, { intent, question, query = question }) {
  if (!['knowledge', 'formula'].includes(intent)) return null;
  for (const topic of new Set([question, query])) {
    if (!topic?.trim()) continue;
    const original = compoundAnswer(sources, topic);
    const candidates = original.blocks.filter(block => block.type === 'formula_image' && block.source);
    if (original.status === 'answered' && candidates.length && candidates.length <= 6) {
      return { ...original, candidates };
    }
  }
  return null;
}
