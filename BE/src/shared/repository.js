import { AppError } from './AppError.js';
import { fromDb } from '../helpers/values.js';
import { tables } from './baseRepository.js';
import { normalizeStoredFields } from './storedFieldNames.js';

export const missing = () =>
  new AppError(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu thuộc tài khoản của bạn.');
export const json = (v) => normalizeStoredFields(typeof v === 'string' ? JSON.parse(v) : v);

export async function atomic(pool, work) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const result = await work(db);
    await db.commit();
    return result;
  } catch (e) {
    await db.rollback();
    throw e;
  } finally {
    db.release();
  }
}

export function studyAssistantRepository(db) {
  const one = async (sql, args) => {
    const [r] = await db.execute(sql, args);
    if (!r.length) throw missing();
    return r[0];
  };

  return {
    async course(ma_nguoi_dung, id) {
      const [rows] = await tables.courses.findOne(db, {
        ma_mon_hoc: id,
        ma_nguoi_dung: ma_nguoi_dung,
      });
      if (!rows.length) throw missing();
      return rows[0];
    },

    document: (ma_nguoi_dung, id, ready = false) =>
      one(
        `SELECT d.*, m.ma_nguoi_dung
         FROM tai_lieu d
         JOIN mon_hoc m USING(ma_mon_hoc)
         WHERE d.ma_tai_lieu = ?
           AND m.ma_nguoi_dung = ?
           AND d.ngay_xoa IS NULL
           ${ready ? " AND d.trang_thai = 'SAN_SANG'" : ''}`,
        [id, ma_nguoi_dung],
      ),

    async chunks(ma_nguoi_dung, id, from = 1, to = 10000) {
      await this.document(ma_nguoi_dung, id, true);
      const [rows] = await db.execute(
        `SELECT *
         FROM doan_tai_lieu
         WHERE ma_tai_lieu = ?
           AND trang_bat_dau <= ?
           AND trang_ket_thuc >= ?
         ORDER BY thu_tu_doan
         LIMIT 50001`,
        [id, to, from],
      );
      return rows;
    },

    conversation: (ma_nguoi_dung, id) =>
      one(
        `SELECT h.*, m.ma_nguoi_dung, m.ten_mon_hoc
         FROM hoi_thoai h
         JOIN mon_hoc m USING(ma_mon_hoc)
         WHERE h.ma_hoi_thoai = ?
           AND m.ma_nguoi_dung = ?`,
        [id, ma_nguoi_dung],
      ),

    set: (ma_nguoi_dung, id, lock = false) =>
      one(
        `SELECT b.*
         FROM bai_on_tap b
         JOIN mon_hoc m USING(ma_mon_hoc)
         WHERE b.ma_bai_on_tap = ?
           AND m.ma_nguoi_dung = ?
           ${lock ? ' FOR UPDATE' : ''}`,
        [id, ma_nguoi_dung],
      ),

    async items(id) {
      const [rows] = await tables.reviewQuestions.find(
        db,
        { ma_bai_on_tap: id },
        { orderBy: 'thu_tu' },
      );
      return rows;
    },

    attempt: (ma_nguoi_dung, id, lock = false) =>
      one(
        `SELECT a.*
         FROM lan_lam_bai a
         JOIN bai_on_tap b USING(ma_bai_on_tap)
         JOIN mon_hoc m USING(ma_mon_hoc)
         WHERE a.ma_lan_lam_bai = ?
           AND a.ma_nguoi_dung = ?
           AND m.ma_nguoi_dung = ?
           ${lock ? ' FOR UPDATE' : ''}`,
        [id, ma_nguoi_dung, ma_nguoi_dung],
      ),

    session: (ma_nguoi_dung, id) =>
      one(
        `SELECT b.*, p.ma_nguoi_dung, p.dieu_kien_hoc, d.ma_mon_hoc
         FROM buoi_hoc b
         JOIN ke_hoach_hoc p USING(ma_ke_hoach)
         JOIN tai_lieu d USING(ma_tai_lieu)
         JOIN mon_hoc m ON m.ma_mon_hoc = p.ma_mon_hoc
         WHERE b.ma_buoi_hoc = ?
           AND p.ma_nguoi_dung = ?
           AND m.ma_nguoi_dung = ?
           AND d.ma_mon_hoc = p.ma_mon_hoc`,
        [id, ma_nguoi_dung, ma_nguoi_dung],
      ),

    async connection(ma_nguoi_dung) {
      const [rows] = await tables.googleConnections.findById(db, ma_nguoi_dung, {
        columns: ['dinh_danh_google', 'email_google', 'refresh_token_ma_hoa', 'trang_thai'],
      });
      const row = rows[0];
      return row ? { ...row, trang_thai: fromDb(row.trang_thai) } : null;
    },
  };
}
