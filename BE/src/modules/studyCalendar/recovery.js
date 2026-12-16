import { AppError } from '../../shared/AppError.js';

// Attendance is self-reported; completion still requires the session Quiz.
export function recoveryMetadata(row, previous, intent, now) {
  if (row.trang_thai !== 'planned' || new Date(row.ket_thuc_luc) > now)
    throw new AppError(
      409,
      'SESSION_NOT_OVERDUE',
      'Chỉ xác nhận buổi chưa hoàn thành đã qua giờ kết thúc.',
    );
  if (intent === 'attended')
    return { ...previous, attendance: { reportedAt: now.toISOString(), source: 'self_report' } };
  return { ...previous, missedAt: now.toISOString() };
}
