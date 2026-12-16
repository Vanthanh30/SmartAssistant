import { createHash } from 'node:crypto';
import { cleanDocumentText } from './documentAnswer.js';

const compact = (text) => text.normalize('NFC').replace(/\s/gu, '');
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function indexedText(value) {
  const starts = [],
    ends = [];
  let text = '';
  for (const { segment, index } of graphemes.segment(value)) {
    const normalized = segment.normalize('NFC').replace(/\s/gu, '');
    text += normalized;
    for (let i = 0; i < normalized.length; i++) {
      starts.push(index);
      ends.push(index + segment.length);
    }
  }
  return { text, starts, ends };
}
// Use source pixels for typography-dependent math. Plain expressions and prose
// (including grammar patterns) do not need an image just because they contain symbols.
function kind(text) {
  // Wingdings' filled circle is a list marker, not a missing math symbol.
  // Keep the original text/anchor untouched for exact PDF positioning.
  text = text.replace(/^\uF06C(?=\s+\p{L})/gmu, '•');
  const damaged = /[\uFFFD\uE000-\uF8FF]/u.test(text);
  const equation = /[=≈∝]/u.test(text);
  // Linear word patterns may contain alternatives and suffixes (have/has,
  // V_ing). Recognize their structure without a list of subjects or tenses.
  // Actual mathematical typography and unknown glyphs still require pixels.
  const expression = text.replace(/^[^:+\n]*:\s*/u, '');
  const wordPattern =
    !equation &&
    !/[\d=≈∝÷×^{}\\∫√∛∜∑∏²³¹\u2070-\u209F]/u.test(expression) &&
    expression.split('+').length >= 3 &&
    /[A-Za-z]{2,}/u.test(expression) &&
    expression.split('+').every((term) => /\p{L}/u.test(term));
  const typography =
    /[∫√∛∜∑∏²³¹¼½¾\u2070-\u209F\u2150-\u215E]|[\p{L}\p{N})}]\s*\^|\\(?:frac|dfrac|tfrac|sqrt|int|sum|prod)\b/u.test(
      text,
    ) ||
    (!wordPattern && /[\p{L}\p{N}]_\{?[\p{L}\p{N}]/u.test(text));
  if (damaged || typography) return 'formula_image';
  if (!equation) {
    // A numeric fraction is math; slashes in ordinary text such as have/has
    // and V(s/es) are not evidence of a mathematical fraction.
    return /\b(?:\d+(?:[.,]\d+)?|[A-Za-z])\s*[/÷]\s*(?:\d+(?:[.,]\d+)?|[A-Za-z])\b/u.test(text)
      ? 'formula_image'
      : 'paragraph';
  }
  // PDF fractions may be extracted as numerator / equality row / denominator.
  // Keep the broken equality row classified as math even if it includes prose,
  // so the three rows can be anchored and cropped together.
  if (/^[=≈∝]|[=≈∝]$|[=≈∝]\s*[=≈∝]/u.test(text)) return 'formula_image';
  if (/(?:\b[A-Za-z]\b|\b\d+(?:[.,]\d+)?)\s*[/÷]\s*(?:[A-Za-z]\b|\d+(?:[.,]\d+)?)/u.test(text))
    return 'formula_image';
  // Only short variable names and numbers form a standalone mathematical run.
  // Longer words remain prose/grammar, even when using '=' or '+'.
  const words = text.match(/\p{L}+/gu) || [];
  if (words.some((word) => !/^[A-Za-zα-ωΑ-ΩΔδ]{1,3}$/u.test(word))) return 'paragraph';
  if (/[/÷]|^[=≈∝]|[=≈∝]$|[=≈∝]\s*[=≈∝]|\b\d+\s+\d+\b/u.test(text)) return 'formula_image';
  return /^[\p{L}\p{N}\s.,·×*+−\-()=≈∝±%°]+$/u.test(text) ? 'formula_text' : 'paragraph';
}
export function sourceFor(text, sources, occurrence = 0) {
  const needle = compact(text);
  if (!needle) return null;
  const matches = [];
  for (const source of sources) {
    // Prefer original offsets (including page map); cleaned matching is explicitly marked uncertain.
    for (const [basis, value] of [
      ['raw', source.noi_dung],
      ['cleaned', cleanDocumentText(source.noi_dung)],
    ]) {
      const { text: normalized, starts, ends } = indexedText(value);
      let start = normalized.indexOf(needle);
      for (let i = 0; i < occurrence && start >= 0; i++)
        start = normalized.indexOf(needle, start + needle.length);
      if (start < 0) continue;
      const from = starts[start];
      const to = ends[start + needle.length - 1];
      if (
        source.scopeTextRanges &&
        (basis !== 'raw' ||
          !source.scopeTextRanges.some(
            (r) => source.sourceStart + from >= r.start && source.sourceStart + to <= r.end,
          ))
      )
        continue;
      let pages = [];
      if (basis === 'raw') {
        const map =
          typeof source.pageMap === 'string' ? JSON.parse(source.pageMap) : source.pageMap || [];
        pages = map
          .filter(
            (page) => page.start < source.sourceStart + to && page.end > source.sourceStart + from,
          )
          .map((page) => page.page);
      }
      matches.push({
        ma_tai_lieu: source.ma_tai_lieu,
        ma_doan_tai_lieu: source.ma_doan_tai_lieu,
        trang_bat_dau: pages[0] || source.trang_bat_dau,
        trang_ket_thuc: pages.at(-1) || source.trang_ket_thuc,
        start: from,
        end: to,
        offsetBasis: basis,
        anchor: text,
        prefix: value.slice(Math.max(0, from - 120), from),
        suffix: value.slice(to, to + 120),
      });
      break;
    }
  }
  // Overlapping chunks may contain the same exact passage. Deterministically select one verified source.
  return matches[0] || null;
}
export function presentationBlocks(answer, sources) {
  const rawLines = answer
    .split(/\n+/)
    .map((text) => text.trim())
    .filter(Boolean);
  const lines = [];
  const fragment = (text) => {
    // PDF math is often extracted as several short Latin/symbol runs; Vietnamese prose is not a run.
    const words = text.match(/\p{L}+/gu) || [];
    return (
      words.every((word) => /^[A-Za-zα-ωΑ-Ω]+$/.test(word) && word.length <= 5) &&
      /[A-Za-zα-ωΑ-Ω\d=≈∝\uFFFD\uE000-\uF8FF]/.test(text)
    );
  };
  for (const raw of rawLines) {
    const labeled = raw.match(/^(.{3,}?:)\s*(.+[=≈∝].*)$/u);
    if (labeled && /[ăâđêôơư\u1EA0-\u1EF9]/iu.test(labeled[1])) {
      lines.push({ text: labeled[1], anchor: labeled[1], math: false });
      lines.push({ text: labeled[2], anchor: labeled[2], math: true });
      continue;
    }
    // A heading and the first '=' may be adjacent in PDF extraction order.
    const heading = raw.match(/^((?:[a-z]|\d+)[.)]\s+[^=≈∝]+?)(\s*[=≈∝].*)$/u);
    if (heading && /[ăâđêôơư\u1EA0-\u1EF9]/iu.test(heading[1])) {
      lines.push({
        text: heading[1].trim(),
        anchor: heading[1].trim(),
        heading: true,
        math: false,
      });
      lines.push({ text: heading[2].trim(), anchor: heading[2].trim(), math: true });
      continue;
    }
    const math = kind(raw) !== 'paragraph',
      previous = lines.at(-1);
    if (
      previous?.math &&
      (math || fragment(raw)) &&
      (kind(previous.text) === 'formula_image' || kind(raw) === 'formula_image')
    ) {
      const anchor = previous.anchor + '\n' + raw;
      if (
        sourceFor(anchor, sources) &&
        !(kind(previous.text) === 'formula_text' && kind(raw) === 'formula_text')
      ) {
        previous.text += '\n' + raw;
        previous.anchor = anchor;
        continue;
      }
    }
    lines.push({ text: raw, anchor: raw, math });
  }
  const occurrences = new Map();
  const seen = new Set();
  const blocks = [];
  for (const [index, line] of lines.entries()) {
    const key = compact(line.anchor);
    const occurrence = occurrences.get(key) || 0;
    occurrences.set(key, occurrence + 1);
    const source = sourceFor(line.anchor, sources, occurrence);
    const type = line.heading ? 'paragraph' : kind(line.text);
    const bullet = line.text.match(/^(?:[*•●▪◦]|[-–]\s)\s*(.+)$/u);
    // Repeated overlapping chunk passages must not create repeated image blocks.
    const identity = JSON.stringify([type, source?.ma_tai_lieu, source?.trang_bat_dau, key]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const id = createHash('sha256')
      .update(JSON.stringify([index, line.text, source]))
      .digest('hex')
      .slice(0, 24);
    blocks.push({
      id,
      type: type === 'paragraph' && bullet ? 'list' : type,
      ...(type === 'paragraph' && bullet ? { items: [bullet[1]] } : { text: line.text }),
      ...(line.heading ||
      (type === 'paragraph' && /^(?:[a-z][.)]\s|\d+[.)]\s|BÀI\s|CHƯƠNG\s)|:$/.test(line.text))
        ? { heading: true }
        : {}),
      ...(source ? { source } : {}),
    });
  }
  return blocks;
}
