import { AppError } from '../../shared/AppError.js';
export const courseDto = (row) => ({
  ma_mon_hoc: String(row.ma_mon_hoc),
  ten_mon_hoc: row.ten_mon_hoc,
  mo_ta: row.mo_ta,
  so_tai_lieu_san_sang: Number(row.so_tai_lieu_san_sang ?? 0),
  ngay_tao: row.ngay_tao.toISOString(),
});
export function courseService(repository) {
  return {
    remove: (ma_nguoi_dung, id) => repository.remove(ma_nguoi_dung, id),
    async get(ma_nguoi_dung, id) {
      const row = await repository.get(ma_nguoi_dung, id);
      if (!row) throw new AppError(404, 'COURSE_NOT_FOUND');
      return courseDto(row);
    },
    async create(ma_nguoi_dung, input) {
      return courseDto(await repository.create(ma_nguoi_dung, input));
    },
    async patch(ma_nguoi_dung, id, input) {
      const row = await repository.patch(ma_nguoi_dung, id, input);
      if (!row) throw new AppError(404, 'COURSE_NOT_FOUND');
      return courseDto(row);
    },
    async list(ma_nguoi_dung, query) {
      const result = await repository.list(ma_nguoi_dung, query);
      return {
        data: result.rows.map(courseDto),
        meta: { page: query.page, pageSize: query.pageSize, total: result.total },
      };
    },
  };
}
