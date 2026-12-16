import { documentService } from '../modules/documents/service.js';
import { documentRepository } from '../modules/documents/repository.js';
import { authRepository } from '../modules/auth/repository.js';
import { AppError } from '../shared/AppError.js';
import { log } from '../config/logger.js';

// Upload/retry requests authorize the durable job. Background work checks the
// owner's current account state, without storing or extending a login session.
export async function authorizeDocumentJob(db, _config, actor) {
  const [[user]] = await authRepository.lockActor(db, [actor.user.ma_nguoi_dung]);
  if (!user || user.trang_thai !== 'HOAT_DONG' || user.vai_tro !== 'học sinh')
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản không thể xử lý tài liệu.');
}

export function documentQueue(pool, config) {
  const service = documentService(pool, config, { authorizeProcessing: authorizeDocumentJob });
  return async function drain(signal) {
    const [rows] = await documentRepository.queuedDocuments(pool);
    for (const row of rows) {
      if (signal.aborted) break;
      try {
        await service.process(
          { user: { ma_nguoi_dung: String(row.ma_nguoi_dung), vai_tro: 'student' } },
          String(row.ma_tai_lieu),
          { queuedOnly: true },
        );
      } catch (error) {
        if (error.code !== 'PDF_BUSY')
          log('worker', 'document-failed', {
            ma_tai_lieu: String(row.ma_tai_lieu),
            code: error.code || 'PDF_PROCESS_FAILED',
          });
      }
    }
  };
}
