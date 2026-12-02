import { fromDb } from '../../helpers/values.js';
import {
  extractDocumentStructure,
  extractDocumentTopics,
} from '../../helpers/sourceText.js';
import { json } from '../../shared/repository.js';
export const dto = async (d) => {
  const meta = json(d.cau_hinh_xu_ly) || {};
  const databaseStatus = fromDb(d.trang_thai);
  const status = databaseStatus === 'uploaded' && meta.queue?.enabled ? 'queued' : databaseStatus;
  const structure =
    status === 'ready'
      ? extractDocumentStructure(meta.extraction?.pages, d.so_trang)
      : { mode: 'none', modeLabel: null, sections: [] };
  return {
    id: String(d.ma_tai_lieu),
    courseId: String(d.ma_mon_hoc),
    fileName: d.ten_tai_lieu,
    status,
    pageCount: d.so_trang,
    sizeBytes: meta.sizeBytes ?? null,
    topics: status === 'ready' ? extractDocumentTopics(meta.extraction?.pages) : [],
    structure,
    storageProvider: 'cloudinary',
    cloudStorageStatus: d.dinh_danh_dam_may ? 'uploaded' : null,
    processingStage: status === 'processing' ? meta.processing?.stage : null,
    processingStartedAt: status === 'processing' ? meta.processing?.startedAt : null,
    previewAvailable: !!(meta.pendingKey || d.dinh_danh_dam_may) && !['deleting', 'deleted'].includes(status),
    extractionCompleted: status === 'ready',
    processRetryable: ['uploaded', 'failed'].includes(status),
    errorMessage: status === 'failed'
      ? meta.lastError === 'PDF_NO_TEXT'
        ? 'PDF không có lớp văn bản đọc được. Hãy tải bản PDF có thể chọn hoặc sao chép chữ.'
        : 'Xử lý tài liệu chưa hoàn tất. Bạn có thể thử xử lý lại.'
      : null,
    deletionRetryable: status === 'deleting',
    createdAt: d.ngay_tai_len,
    updatedAt: d.ngay_xu_ly || d.ngay_tai_len,
  };
};
