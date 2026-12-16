import { fromDb } from '../../helpers/values.js';
import { assertActiveActor } from '../auth/service.js';
import { tables } from '../../shared/baseRepository.js';

export function createCalendarRepository(db) {
  return {
    async actor(actor) {
      try {
        await assertActiveActor(db, db.runtimeConfig, actor, 'student');
        return true;
      } catch {
        return false;
      }
    },

    async connection(ma_nguoi_dung) {
      const [rows] = await tables.googleConnections.findById(db, ma_nguoi_dung, {
        columns: ['dinh_danh_google', 'email_google', 'refresh_token_ma_hoa', 'trang_thai'],
      });
      const row = rows[0];
      return row ? { ...row, trang_thai: fromDb(row.trang_thai) } : null;
    },

    saveConnection(ma_nguoi_dung, sub, email, cipher) {
      return db.execute(
        `INSERT INTO ket_noi_google(
          ma_nguoi_dung, dinh_danh_google, email_google, refresh_token_ma_hoa, trang_thai
        ) VALUES(?, ?, ?, ?, 'DA_KET_NOI')
        ON DUPLICATE KEY UPDATE
          dinh_danh_google = VALUES(dinh_danh_google),
          email_google = VALUES(email_google),
          refresh_token_ma_hoa = VALUES(refresh_token_ma_hoa),
          trang_thai = 'DA_KET_NOI',
          ngay_ket_noi = UTC_TIMESTAMP(3)`,
        [ma_nguoi_dung, sub, email, cipher],
      );
    },

    async accountEventCount(ma_nguoi_dung) {
      const [rows] = await db.execute(
        `SELECT COUNT(*) AS n
         FROM buoi_hoc b
         JOIN ke_hoach_hoc p USING(ma_ke_hoach)
         WHERE p.ma_nguoi_dung = ?
           AND b.dinh_danh_su_kien_google IS NOT NULL`,
        [ma_nguoi_dung],
      );
      return Number(rows[0]?.n || 0);
    },

    disconnect(ma_nguoi_dung) {
      return tables.googleConnections.updateById(db, ma_nguoi_dung, {
        refresh_token_ma_hoa: null,
        trang_thai: 'DA_NGAT_KET_NOI',
      });
    },

    reconnect(ma_nguoi_dung) {
      return tables.googleConnections.updateById(db, ma_nguoi_dung, {
        trang_thai: 'CAN_KET_NOI_LAI',
      });
    },

    async get(ma_nguoi_dung, id) {
      const [rows] = await db.execute(
        `SELECT b.ma_buoi_hoc, b.dinh_danh_su_kien_google
         FROM buoi_hoc b
         JOIN ke_hoach_hoc p USING(ma_ke_hoach)
         WHERE b.ma_buoi_hoc = ?
           AND p.ma_nguoi_dung = ?`,
        [id, ma_nguoi_dung],
      );
      return rows[0];
    },
  };
}

export { createCalendarRepository as calendarRepository };
