import { normalizeAnswerLists, readableParagraphs } from './answerBlocks.js';

// Display older saved answers using the current, shorter source label.
export const answerDisplayText = text => text.replace(
  /^(\s*(?:(?:\*\*|__|#{1,6})\s*)?Mở rộng ngoài tài liệu)\s*\(Kiến thức bổ trợ từ AI\)/u, '$1');

// Recognize structure, not a fixed list of translated subject/section names.
export function splitAnswerLabel(text) {
  const normalized = text.trim()
    .replace(/^\*\*([^*\n]+):\*\*\s*/u, '$1: ')
    .replace(/^__([^_\n]+):__\s*/u, '$1: ');
  const match = normalized.match(/^([^:\n]{2,90}):(?:\s+|$)([\s\S]*)$/u);
  if (!match) return null;
  const title = match[1].replace(/^(?:\*\*|__)|(?:\*\*|__)$/gu, '').trim();
  if (!/\p{L}/u.test(title) || /[.!?=≈∝/\\]/u.test(title) || title.split(/\s+/u).length > 9)
    return null;
  return { title, body: match[2].trim() };
}

export function isStandaloneExpression(text) {
  if (!text || text.length > 240 || /\n/u.test(text)) return false;
  // Short equations and linear word patterns can be displayed directly. This
  // controls typography only; it never replaces a verified PDF image block.
  if (/^[A-Za-zα-ωΑ-Ω\d\s.,·×*+−\-()/=≈∝±%°_]+$/u.test(text) && /[=≈∝]/u.test(text))
    return (text.match(/\p{L}+/gu) || []).every(word => word.length <= 3);
  const terms = text.split('+').map(term => term.trim());
  return terms.length >= 3 && terms.every(term =>
    /^[A-Za-z\d\s_/()’'−\-?]+$/u.test(term) && /[A-Za-z]/u.test(term) && term.split(/\s+/u).length <= 5);
}

// One display pipeline for stored blocks, legacy text, document Q&A and solutions.
// Media blocks and their original citation anchors are passed through untouched.
export function formatAnswerBlocks(input) {
  const display = input.map(block => ['paragraph', 'heading'].includes(block.type)
    ? { ...block, text: answerDisplayText(block.text || '') } : block);
  return normalizeAnswerLists(display).flatMap(block => {
    if (!['paragraph', 'heading'].includes(block.type)) return [block];
    const label = splitAnswerLabel(block.text || '');
    const heading = label || block.type === 'heading' || block.heading;
    const title = label?.title ?? block.text;
    const body = label?.body ?? (heading ? '' : block.text || '');
    const paragraphs = readableParagraphs(body).filter(Boolean).map((text, index) => ({
      ...block, id: `${block.id}-body-${index}`, heading: false,
      type: isStandaloneExpression(text) ? 'formula_text' : 'paragraph', text,
    }));
    return [
      ...(heading ? [{ ...block, id: `${block.id}-title`, type: 'heading', text: title }] : []),
      ...paragraphs,
    ];
  });
}
