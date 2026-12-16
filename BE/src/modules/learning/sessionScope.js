import { json, missing } from '../../shared/repository.js';
import { AppError } from '../../shared/AppError.js';

export async function sessionPracticeScope(repo, ma_nguoi_dung, ma_mon_hoc, input) {
  if (!input.ma_buoi_hoc) return undefined;
  const session = await repo.session(ma_nguoi_dung, input.ma_buoi_hoc);
  if (String(session.ma_mon_hoc) !== String(ma_mon_hoc) || session.trang_thai === 'DA_HUY')
    throw missing();
  const saved = json(session.dieu_kien_hoc).sessions?.[input.ma_buoi_hoc];
  const resources =
    saved?.lesson?.resources ||
    (Number.isInteger(saved?.trang_bat_dau) &&
    Number.isInteger(saved?.trang_ket_thuc) &&
    saved.trang_bat_dau > 0 &&
    saved.trang_ket_thuc >= saved.trang_bat_dau
      ? [
          {
            ma_tai_lieu: String(session.ma_tai_lieu),
            trang_bat_dau: saved.trang_bat_dau,
            trang_ket_thuc: saved.trang_ket_thuc,
            chunkIds: null,
          },
        ]
      : undefined);
  if (!resources?.length)
    throw new AppError(
      422,
      'LESSON_REQUIRED',
      'Buổi học chưa có nội dung chi tiết. Hãy tạo kế hoạch AI mới.',
    );
  if (
    input.danh_sach_ma_tai_lieu.some((id) => !resources.some((r) => r.ma_tai_lieu === id)) ||
    resources.some((r) => !input.danh_sach_ma_tai_lieu.includes(r.ma_tai_lieu))
  )
    throw new AppError(422, 'LESSON_SCOPE', 'Bài luyện phải dùng đúng tài liệu của buổi học.');
  return resources;
}
