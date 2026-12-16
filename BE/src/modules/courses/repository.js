import { AppError } from '../../shared/AppError.js';
import { tables } from '../../shared/baseRepository.js';

export function createCourseRepository(db) {
  const columns = `
    c.ma_mon_hoc,
    c.ten_mon_hoc,
    c.mo_ta,
    c.ngay_tao,
    (SELECT COUNT(*)
     FROM tai_lieu d
     WHERE d.ma_mon_hoc = c.ma_mon_hoc
       AND d.ngay_xoa IS NULL
       AND d.trang_thai = 'SAN_SANG') AS so_tai_lieu_san_sang
  `;

  return {
    async get(ma_nguoi_dung, id) {
      const [rows] = await db.execute(
        `SELECT ${columns}
         FROM mon_hoc c
         WHERE c.ma_mon_hoc = ?
           AND c.ma_nguoi_dung = ?`,
        [id, ma_nguoi_dung],
      );
      return rows[0];
    },

    async create(ma_nguoi_dung, input) {
      const [r] = await tables.courses.insert(db, {
        ma_nguoi_dung: ma_nguoi_dung,
        ten_mon_hoc: input.ten_mon_hoc,
        mo_ta: input.mo_ta,
      });
      return this.get(ma_nguoi_dung, String(r.insertId));
    },

    async remove(ma_nguoi_dung, id) {
      const tx = await db.getConnection();
      try {
        await tx.beginTransaction();
        const [rows] = await tx.execute(
          `SELECT m.ma_mon_hoc
           FROM mon_hoc m
           JOIN nguoi_dung u USING(ma_nguoi_dung)
           WHERE m.ma_mon_hoc = ?
             AND m.ma_nguoi_dung = ?
             AND u.trang_thai = 'HOAT_DONG'
           FOR UPDATE`,
          [id, ma_nguoi_dung],
        );
        if (!rows.length) {
          throw new AppError(404, 'COURSE_NOT_FOUND', 'Không tìm thấy môn học.');
        }
        await tables.courses.delete(tx, { ma_mon_hoc: id, ma_nguoi_dung: ma_nguoi_dung });
        await tx.commit();
        return { deleted: true };
      } catch (e) {
        await tx.rollback();
        if (e.code === 'ER_ROW_IS_REFERENCED_2') {
          throw new AppError(
            409,
            'COURSE_HAS_DATA',
            'Môn học còn tài liệu, hội thoại, bài ôn tập hoặc kế hoạch nên không thể xóa.',
          );
        }
        throw e;
      } finally {
        tx.release();
      }
    },

    async patch(ma_nguoi_dung, id, input) {
      const data = {};
      if (input.ten_mon_hoc !== undefined) data.ten_mon_hoc = input.ten_mon_hoc;
      if (input.mo_ta !== undefined) data.mo_ta = input.mo_ta;
      await tables.courses.update(db, { ma_mon_hoc: id, ma_nguoi_dung: ma_nguoi_dung }, data);
      return this.get(ma_nguoi_dung, id);
    },

    async list(ma_nguoi_dung, { q, page, pageSize }) {
      const pattern = '%' + q.replace(/[!%_]/g, (v) => '!' + v) + '%';
      const [count] = await db.execute(
        `SELECT COUNT(*) AS total
         FROM mon_hoc
         WHERE ma_nguoi_dung = ?
           AND ten_mon_hoc LIKE ? ESCAPE '!'`,
        [ma_nguoi_dung, pattern],
      );
      const [rows] = await db.query(
        `SELECT ${columns}
         FROM mon_hoc c
         WHERE c.ma_nguoi_dung = ?
           AND c.ten_mon_hoc LIKE ? ESCAPE '!'
         ORDER BY c.ma_mon_hoc DESC
         LIMIT ? OFFSET ?`,
        [ma_nguoi_dung, pattern, pageSize, (page - 1) * pageSize],
      );
      return { rows, total: Number(count[0].total) };
    },
  };
}

export { createCourseRepository as courseRepository };
