import { AppError } from '../../shared/AppError.js';
import { tables } from '../../shared/baseRepository.js';

export function createUserRepository(pool) {
  return {
    async get(id) {
      const [rows] = await tables.users.findById(pool, id, {
        columns: [
          'ma_nguoi_dung AS id',
          'ho_ten AS full_name',
          'email',
          "CASE vai_tro WHEN 'quản trị viên' THEN 'admin' ELSE 'student' END AS role",
          "CASE trang_thai WHEN 'hoạt động' THEN 'active' ELSE 'blocked' END AS status",
          'anh_dai_dien AS avatar_key',
          "IF(anh_dai_dien IS NULL, NULL, 'uploaded') AS avatar_storage_status",
          'ngay_tao AS created_at',
        ],
      });
      return rows[0];
    },

    async updateName(id, name) {
      await tables.users.updateById(pool, id, { ho_ten: name });
      return this.get(id);
    },

    async replaceAvatar(id, key) {
      const db = await pool.getConnection();
      try {
        await db.beginTransaction();
        const [rows] = await tables.users.findById(db, id, {
          columns: ['anh_dai_dien', 'trang_thai'],
          forUpdate: true,
        });
        if (rows[0]?.trang_thai !== 'hoạt động') {
          throw new AppError(403, 'ACCOUNT_BLOCKED', 'Tài khoản không hoạt động.');
        }
        await tables.users.updateById(db, id, { anh_dai_dien: key });
        await db.commit();
        return rows[0].anh_dai_dien;
      } catch (e) {
        await db.rollback();
        throw e;
      } finally {
        db.release();
      }
    },
  };
}

export { createUserRepository as userRepository };
