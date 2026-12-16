import { AppError } from '../../shared/AppError.js';
import { json } from '../../shared/repository.js';
import { revision } from './sessionMapper.js';
import { tables } from '../../shared/baseRepository.js';
import { sessionRepository } from './sessionRepository.js';

export function assertDeletableSession(row, version) {
  if (revision(row) !== version)
    throw new AppError(409, 'STALE_SESSION', 'Buổi học đã thay đổi. Tải lại lịch trước khi xóa.');
}

export async function deleteCancelledSession(db, ma_nguoi_dung, row, version) {
  assertDeletableSession(row, version);
  const id = String(row.ma_buoi_hoc),
    conditions = json(row.dieu_kien_hoc) || {};
  for (const key of ['sessions', 'requestIds', 'googleSync'])
    if (conditions[key]) delete conditions[key][id];
  if (conditions.notifications) {
    conditions.notifications.items = (conditions.notifications.items || []).filter(
      (n) => n.session?.ma_buoi_hoc !== id,
    );
    if (conditions.notifications.sessions) delete conditions.notifications.sessions[id];
  }
  // Prevent a retry of an old plan-confirm request from recreating a deleted ID.
  conditions.deletedSessions ||= {};
  conditions.deletedSessions[id] = true;

  await tables.plans.update(
    db,
    { ma_ke_hoach: row.ma_ke_hoach, ma_nguoi_dung: ma_nguoi_dung },
    { dieu_kien_hoc: JSON.stringify(conditions) },
  );

  const [result] = await sessionRepository.deleteCancelledSession(db, id, ma_nguoi_dung);
  if (result.affectedRows !== 1)
    throw new AppError(409, 'SESSION_DELETE_CONFLICT', 'Buổi học đã thay đổi. Tải lại lịch.');
  return { id, deleted: true };
}
