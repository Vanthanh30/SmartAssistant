import { isComparisonQuestion } from './comparisonAnswer.js';
import { normalizeConceptText } from './queryTerms.js';
import { presentationBlocks } from './presentation.js';

// Select typography from the located source, never from a document name or a
// particular subject. Ordinary value tables remain text-led.
function complexTable(block) {
  const anchor = block.source.anchor || '';
  return (
    /[∞↗↘↑↓∫∑∏√]|\b[\p{L}]\s*[′″']\s*\(/u.test(anchor) ||
    presentationBlocks(anchor, []).some((part) => part.type === 'formula_image')
  );
}

export function visualPresentation(visual, images, question, turn) {
  if (
    visual.comparison ||
    isComparisonQuestion(question) ||
    !images.length ||
    images.some((block) => !block.source || !block.cloudImage)
  )
    return null;
  if (images.some((block) => block.mediaKind === 'table' && !complexTable(block))) return null;

  const explain =
    /\b(?:giai thich|phan tich|chung minh|vi sao|tai sao|huong dan|cach doc|cach dung|cu the hon|chi tiet|vi du|explain|analy[sz]e|prove|why|how|example|detail)\b/u.test(
      normalizeConceptText(question),
    );
  const blocks = images.flatMap((block, index) => {
    const focus = block.source.tableFocus;
    const caption = focus?.subjectAnchor || focus?.tableAnchor;
    const title =
      caption && caption.length <= 180 && !/[\r\n]/u.test(caption)
        ? caption
        : block.mediaKind === 'table'
          ? 'Bảng trong tài liệu'
          : 'Công thức trong tài liệu';
    return [
      { id: `${turn}-visual-title-${index}`, type: 'heading', text: title },
      { ...block, text: '', presentation: 'primary' },
    ];
  });
  // An explicit giai_thich still receives the independently checked reading.
  // A request to display a table/formula receives the original visual instead
  // of a lengthy transcription of its symbols and arrows.
  if (explain)
    blocks.push(
      ...visual.noi_dung_tra_loi
        .split(/\n\s*\n/u)
        .filter(Boolean)
        .map((text, index) => ({
          id: `${turn}-visual-giai_thich-${index}`,
          type: 'paragraph',
          text,
        })),
    );
  return {
    blocks,
    noi_dung_tra_loi: blocks
      .filter((block) => block.text)
      .map((block) => block.text)
      .join('\n\n'),
  };
}
