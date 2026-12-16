import { AppError } from '../../shared/AppError.js';
import { normalizeConceptText } from './queryTerms.js';

export function questionPageScope(question, explicit) {
  const text = normalizeConceptText(question);
  const mentions = [
    ...text.matchAll(
      /\b(?:trang|pages?)\s*(?:thu\s*)?(-?\d+)(?:\s*(?:[-–—]|den|toi|to)\s*(-?\d+))?/gu,
    ),
  ];
  const ranges = mentions.map((match) => {
    const tail = text.slice(match.index + match[0].length);
    if (/^[.,]\d|^\s*(?:,|va|and)\s*\d/u.test(tail))
      throw new AppError(
        422,
        'INVALID_PAGE_SCOPE',
        'Hãy chọn một trang hoặc một khoảng trang liên tiếp.',
      );
    return { trang_bat_dau: Number(match[1]), trang_ket_thuc: Number(match[2] || match[1]) };
  });
  const unique = [...new Map(ranges.map((range) => [JSON.stringify(range), range])).values()];
  if (unique.length > 1)
    throw new AppError(
      422,
      'INVALID_PAGE_SCOPE',
      'Hãy chọn một trang hoặc một khoảng trang liên tiếp.',
    );
  const parsed = unique[0];
  if (
    parsed &&
    explicit &&
    (parsed.trang_bat_dau !== explicit.trang_bat_dau ||
      parsed.trang_ket_thuc !== explicit.trang_ket_thuc)
  )
    throw new AppError(
      422,
      'INVALID_PAGE_SCOPE',
      'Trang trong câu hỏi khác với phạm vi bạn đang chọn.',
    );
  const scope = explicit || parsed;
  if (!scope) return null;
  if (
    !Number.isSafeInteger(scope.trang_bat_dau) ||
    !Number.isSafeInteger(scope.trang_ket_thuc) ||
    scope.trang_bat_dau < 1 ||
    scope.trang_ket_thuc < scope.trang_bat_dau
  )
    throw new AppError(422, 'INVALID_PAGE_SCOPE', 'Khoảng trang PDF không hợp lệ.');
  return scope;
}

export function resolvePageScope(scope, documents, lessonResources, documentRows) {
  if (!scope) return { pageScope: null, resources: lessonResources };
  const ma_tai_lieu = scope.ma_tai_lieu || (documents.length === 1 ? documents[0] : null);
  if (!ma_tai_lieu)
    throw new AppError(
      422,
      'PAGE_DOCUMENT_REQUIRED',
      'Chọn một PDF để xác định trang bạn muốn hỏi.',
    );
  const doc = documentRows.get(ma_tai_lieu);
  if (!documents.includes(ma_tai_lieu) || !doc)
    throw new AppError(422, 'INVALID_PAGE_SCOPE', 'PDF không thuộc phạm vi đang chọn.');
  if (scope.trang_ket_thuc > Number(doc.so_trang))
    throw new AppError(422, 'INVALID_PAGE_SCOPE', `PDF này chỉ có ${doc.so_trang} trang.`);
  const pageScope = {
    ma_tai_lieu,
    trang_bat_dau: scope.trang_bat_dau,
    trang_ket_thuc: scope.trang_ket_thuc,
  };
  if (!lessonResources) return { pageScope, resources: [pageScope] };
  const resources = lessonResources
    .filter(
      (r) =>
        r.ma_tai_lieu === ma_tai_lieu &&
        r.trang_ket_thuc >= scope.trang_bat_dau &&
        r.trang_bat_dau <= scope.trang_ket_thuc,
    )
    .map((r) => ({
      ...r,
      trang_bat_dau: Math.max(r.trang_bat_dau, scope.trang_bat_dau),
      trang_ket_thuc: Math.min(r.trang_ket_thuc, scope.trang_ket_thuc),
    }));
  let next = scope.trang_bat_dau;
  for (const range of [...resources].sort((a, b) => a.trang_bat_dau - b.trang_bat_dau)) {
    if (range.trang_bat_dau > next) break;
    next = Math.max(next, range.trang_ket_thuc + 1);
  }
  if (next <= scope.trang_ket_thuc)
    throw new AppError(
      422,
      'LESSON_SCOPE',
      'Khoảng trang này vượt ngoài tài liệu và trang của buổi học.',
    );
  return { pageScope, resources };
}

export function assertPageScope(scope, sources, blocks = []) {
  if (!scope) return;
  const references = [...sources, ...blocks.filter((b) => b.source).map((b) => b.source)];
  if (
    references.some(
      (s) =>
        s.ma_tai_lieu !== scope.ma_tai_lieu ||
        !Number.isSafeInteger(s.trang_bat_dau) ||
        !Number.isSafeInteger(s.trang_ket_thuc) ||
        s.trang_bat_dau < scope.trang_bat_dau ||
        s.trang_ket_thuc > scope.trang_ket_thuc ||
        s.trang_bat_dau > s.trang_ket_thuc,
    )
  )
    throw new AppError(502, 'INVALID_CITATION', 'Nguồn trả lời vượt ngoài trang đã chọn.');
}
