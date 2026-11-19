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

    async connection(owner) {
      const [rows] = await tables.googleConnections.findById(db, owner, {
        columns: [
          'dinh_danh_google AS googleSub',
          'email_google AS googleEmail',
          'refresh_token_ma_hoa AS ciphertext',
          'trang_thai AS connectionStatus',
        ],
      });
      const row = rows[0];
      return row ? { ...row, connectionStatus: fromDb(row.connectionStatus) } : null;
    },

    saveConnection(owner, sub, email, cipher) {
      return db.execute(
        `INSERT INTO ket_noi_google(
          ma_nguoi_dung, dinh_danh_google, email_google, refresh_token_ma_hoa, trang_thai
        ) VALUES(?, ?, ?, ?, 'đã kết nối')
        ON DUPLICATE KEY UPDATE
          dinh_danh_google = VALUES(dinh_danh_google),
          email_google = VALUES(email_google),
          refresh_token_ma_hoa = VALUES(refresh_token_ma_hoa),
          trang_thai = 'đã kết nối',
          ngay_ket_noi = UTC_TIMESTAMP(3)`,
        [owner, sub, email, cipher],
      );
    },

    async accountEventCount(owner) {
      const [rows] = await db.execute(
        `SELECT COUNT(*) AS n 
         FROM buoi_hoc b 
         JOIN ke_hoach_hoc p USING(ma_ke_hoach) 
         WHERE p.ma_nguoi_dung = ? 
           AND b.dinh_danh_su_kien_google IS NOT NULL`,
        [owner],
      );
      return Number(rows[0]?.n || 0);
    },

    disconnect(owner) {
      return tables.googleConnections.updateById(db, owner, {
        refresh_token_ma_hoa: null,
        trang_thai: 'đã ngắt kết nối',
      });
    },

    reconnect(owner) {
      return tables.googleConnections.updateById(db, owner, {
        trang_thai: 'cần kết nối lại',
      });
    },

    async get(owner, id) {
      const [rows] = await db.execute(
        `SELECT b.ma_buoi_hoc AS id, b.dinh_danh_su_kien_google AS eventId 
         FROM buoi_hoc b 
         JOIN ke_hoach_hoc p USING(ma_ke_hoach) 
         WHERE b.ma_buoi_hoc = ? 
           AND p.ma_nguoi_dung = ?`,
        [id, owner],
      );
      return rows[0];
    },
  };
}

export { createCalendarRepository as calendarRepository };
