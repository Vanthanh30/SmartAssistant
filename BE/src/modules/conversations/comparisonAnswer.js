import { AppError } from '../../shared/AppError.js';
import { normalizeConceptText } from './queryTerms.js';

export function isComparisonQuestion(question) {
  return /\b(?:so sanh|phan biet|su khac biet|khac (?:nhau|gi)|giong va khac|compare|comparison|differences?|contrast)\b/u.test(
    normalizeConceptText(question || ''),
  );
}

export const comparisonSchema = {
  type: ['object', 'null'],
  additionalProperties: false,
  required: ['subjects', 'rows'],
  properties: {
    subjects: {
      type: 'array',
      minItems: 2,
      maxItems: 6,
      items: { type: 'string', minLength: 1, maxLength: 100 },
    },
    rows: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion', 'values'],
        properties: {
          criterion: { type: 'string', minLength: 1, maxLength: 120 },
          values: {
            type: 'array',
            minItems: 2,
            maxItems: 6,
            items: { type: 'string', minLength: 1, maxLength: 800 },
          },
        },
      },
    },
  },
};

const boundedText = (value, max) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const labelKey = (value) =>
  value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');
export function validComparison(value) {
  if (
    !value ||
    Array.isArray(value) ||
    Object.keys(value).length !== 2 ||
    !Array.isArray(value.subjects) ||
    value.subjects.length < 2 ||
    value.subjects.length > 6 ||
    !value.subjects.every((s) => boundedText(s, 100)) ||
    new Set(value.subjects.map(labelKey)).size !== value.subjects.length ||
    !Array.isArray(value.rows) ||
    !value.rows.length ||
    value.rows.length > 20
  )
    return false;
  if (
    !value.rows.every(
      (row) =>
        row &&
        Object.keys(row).length === 2 &&
        boundedText(row.criterion, 120) &&
        Array.isArray(row.values) &&
        row.values.length === value.subjects.length &&
        row.values.every((cell) => boundedText(cell, 800)),
    )
  )
    return false;
  return (
    new Set(value.rows.map((row) => labelKey(row.criterion))).size === value.rows.length &&
    JSON.stringify(value).length <= 12000
  );
}

export const COMPARISON_INSTRUCTIONS = [
  'COMPARISON: Return the comparison as structured JSON in comparison.subjects and comparison.rows, not a numbered list.',
  'Resolve exactly the subjects requested by QUESTION (using HISTORY only for references); subjects must contain ALL and ONLY those subjects. Do not copy extra columns merely because they appear in a source table.',
  'Each row has one concise criterion and a values array with exactly one nonempty cell for each subject, in the subjects order. Use the same criterion across the row and include only the aspects requested. Keep cells short and readable; explain abbreviations on first use if supported.',
  'Check every cell against the corresponding subject and criterion in the source, including its row/column. Never reconstruct uncertain table relationships from flattened text or fill missing cells with invented facts. A placeholder such as "không đọc rõ" cannot make an insufficient comparison sufficient.',
  'The answer field is plain text: a short introduction and any additionally requested giai_thich/example only. Do not repeat the rows in prose, emit HTML or a Markdown table, or add file names/page numbers. The application renders comparison fields as a table.',
  'For a sufficient comparison, comparison must be nonnull. If evidence cannot support the requested comparison, set the existing insufficiency flag and comparison=null with a brief giai_thich.',
].join('\n');

const markdownCell = (value) =>
  value
    .replace(/\\/gu, '\\\\')
    .replace(/\|/gu, '\\|')
    .replace(/[\r\n]+/gu, ' ');
export function comparisonText(comparison) {
  return [
    ['Tiêu chí', ...comparison.subjects],
    Array(comparison.subjects.length + 1).fill('---'),
    ...comparison.rows.map((row) => [row.criterion, ...row.values]),
  ]
    .map((row) => `| ${row.map(markdownCell).join(' | ')} |`)
    .join('\n');
}

// Serialize the exact same cells for source review, copying and saved history.
// Never infer rows or columns from a previous free-form prose answer.
export function comparisonResponse(introduction, value) {
  if (!validComparison(value) || typeof introduction !== 'string' || introduction.length > 3000)
    throw new AppError(502, 'LLM_INVALID_RESPONSE', 'Chưa tạo được bảng so sánh hợp lệ.');
  const comparison = {
    subjects: value.subjects.map((s) => s.trim()),
    rows: value.rows.map((row) => ({
      criterion: row.criterion.trim(),
      values: row.values.map((s) => s.trim()),
    })),
  };
  const comparisonIntroduction = introduction.trim();
  return {
    comparison,
    comparisonIntroduction,
    noi_dung_tra_loi: [comparisonIntroduction, comparisonText(comparison)]
      .filter(Boolean)
      .join('\n\n'),
  };
}

export function comparisonBlocks(result, prefix) {
  if (!validComparison(result.comparison) || typeof result.comparisonIntroduction !== 'string')
    return null;
  const tableText = comparisonText(result.comparison);
  const canonical = [result.comparisonIntroduction, tableText].filter(Boolean).join('\n\n');
  if (typeof result.noi_dung_tra_loi !== 'string' || !result.noi_dung_tra_loi.startsWith(canonical))
    return null;
  const afterword = result.noi_dung_tra_loi.slice(canonical.length);
  if (afterword && !afterword.startsWith('\n\n')) return null;
  const paragraphs = (text, name) =>
    text
      .split(/\n\s*\n/u)
      .filter(Boolean)
      .map((text, index) => ({
        id: `${prefix}-${name}-${index}`,
        type: 'paragraph',
        text,
      }));
  return [
    ...paragraphs(result.comparisonIntroduction, 'intro'),
    { id: `${prefix}-comparison`, type: 'comparison_table', ...result.comparison, text: tableText },
    ...paragraphs(afterword.trim(), 'note'),
  ];
}
