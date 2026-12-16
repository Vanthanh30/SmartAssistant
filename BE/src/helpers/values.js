import { statusCodes, legacyStatusApi } from './statusCodes.js';

// SQL stores uppercase status codes. DTOs preserve the existing REST values.
const values = {
  student: 'học sinh',
  admin: 'quản trị viên',
  grounded: 'có nguồn',
  unknown: 'chưa xác định',
  quiz: 'trắc nghiệm',
  flashcards: 'thẻ ghi nhớ',
  ai: 'trí tuệ nhân tạo',
  manual: 'thủ công',
  rules: 'quy tắc',
  again: 'học lại',
  hard: 'khó',
  good: 'tốt',
  easy: 'dễ',
  high: 'cao',
  normal: 'bình thường',
  low: 'thấp',
  none: 'không',
  morning: 'buổi sáng',
  afternoon: 'buổi chiều',
  evening: 'buổi tối',
  extracting: 'trích xuất',
  chunking: 'chia đoạn',
  embedding: 'tạo biểu diễn',
  indexing: 'lập chỉ mục',
  ...statusCodes,
};
const reversed = Object.fromEntries(Object.entries(values).map(([key, value]) => [value, key]));
export const toDb = (value) => values[value] ?? statusCodes[legacyStatusApi[value]] ?? value;
// Older stored metadata may still contain a translated status.
export const fromDb = (value) => reversed[value] ?? legacyStatusApi[value] ?? value;
const businessFields = new Set([
  'priority',
  'preferred',
  'trang_thai',
  'loai_bai',
  'muc_do_ghi_nho',
]);
export const translate = (value, convert = toDb, field = '') =>
  Array.isArray(value)
    ? value.map((v) => translate(v, convert, field))
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value).map(([key, v]) => [key, translate(v, convert, key)]),
        )
      : typeof value === 'string' && businessFields.has(field)
        ? convert(value)
        : value;
