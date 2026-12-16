import { AppError } from '../../shared/AppError.js';
import { json } from '../../shared/repository.js';
import { mapRetrievedSource } from '../../rag/documentRetrieval.js';
import { summaryRepository } from './summaryRepository.js';

// Load the current authorized corpus for document-wide operations or resolving a
// named section. This is independent of semantic top-K rankings and AI caches.
export async function documentSourceSnapshot(
  db,
  ma_nguoi_dung,
  ma_mon_hoc,
  id,
  { repo = summaryRepository, lock = false } = {},
) {
  const [[document]] = await repo.document(db, ma_nguoi_dung, ma_mon_hoc, id, lock);
  if (!document)
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy PDF sẵn sàng thuộc tài khoản và môn học.');
  const extractionHash = json(document.cau_hinh_xu_ly)?.extraction?.sourceSha256;
  if (extractionHash && extractionHash !== document.ma_bam_tap_tin)
    throw new AppError(
      409,
      'SOURCE_CHANGED',
      'Dữ liệu trích xuất chưa khớp với phiên bản PDF hiện tại.',
    );
  const [rows] = await repo.chunks(db, id);
  if (!rows.length || !rows.some((row) => row.noi_dung?.trim()))
    throw new AppError(422, 'SUMMARY_NO_TEXT', 'PDF chưa có văn bản để đọc nội dung.');
  if (
    rows.length > 4096 ||
    rows.reduce((n, r) => n + Buffer.byteLength(r.noi_dung || '', 'utf8'), 0) > 8 * 1024 ** 2
  )
    throw new AppError(
      422,
      'SUMMARY_SCOPE_TOO_LARGE',
      'PDF vượt giới hạn đọc của lượt này. Hãy chọn phạm vi nhỏ hơn.',
    );
  const sources = rows.map((row) => ({
    ...mapRetrievedSource({
      ...row,
      ten_tai_lieu: document.ten_tai_lieu,
      ma_bam_tap_tin: document.ma_bam_tap_tin,
    }),
    retrievalMethod: 'document-summary',
    scoreMeasured: false,
  }));
  return { document, sources };
}
