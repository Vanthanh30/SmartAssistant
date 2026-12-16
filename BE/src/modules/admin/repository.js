import { toDb } from '../../helpers/values.js';
import { tables } from '../../shared/baseRepository.js';

export function adminLists(pool) {
  return {
    async documents(filters) {
      const args = [];
      const where = ['1=1'];
      for (const [key, column] of [
        ['ma_tai_lieu', 'd.ma_tai_lieu'],
        ['ma_mon_hoc', 'd.ma_mon_hoc'],
        ['ma_nguoi_dung', 'm.ma_nguoi_dung'],
        ['trang_thai', 'd.trang_thai'],
      ]) {
        if (filters[key]) {
          where.push(column + '=?');
          args.push(key === 'trang_thai' ? toDb(filters[key]) : filters[key]);
        }
      }
      if (filters.q) {
        where.push('d.ten_tai_lieu LIKE ?');
        args.push('%' + filters.q + '%');
      }
      const join =
        ' FROM tai_lieu d JOIN mon_hoc m USING(ma_mon_hoc) JOIN nguoi_dung u USING(ma_nguoi_dung) WHERE ' +
        where.join(' AND ');
      const [count] = await pool.execute('SELECT COUNT(*) AS n' + join, args);
      const [rows] = await pool.query(
        `SELECT
          d.*,
          m.ma_nguoi_dung,
          m.ten_mon_hoc,
          u.ho_ten,
          u.email,
          u.vai_tro,
          u.trang_thai AS trang_thai_nguoi_dung
        ${join}
        ORDER BY d.ma_tai_lieu DESC
        LIMIT ? OFFSET ?`,
        [...args, filters.pageSize, (filters.page - 1) * filters.pageSize],
      );
      return { rows, count };
    },

    async users(filters) {
      const f = filters;
      const where = ['1=1'];
      const args = [];
      if (f.q) {
        where.push('(ho_ten LIKE ? OR email LIKE ?)');
        args.push('%' + f.q + '%', '%' + f.q + '%');
      }
      for (const [key, column] of [
        ['vai_tro', 'vai_tro'],
        ['trang_thai', 'trang_thai'],
      ]) {
        if (f[key]) {
          where.push(column + '=?');
          args.push(toDb(f[key]));
        }
      }
      const [count] = await pool.execute(
        'SELECT COUNT(*) AS n FROM nguoi_dung WHERE ' + where.join(' AND '),
        args,
      );
      const [r] = await pool.query(
        'SELECT * FROM nguoi_dung WHERE ' +
          where.join(' AND ') +
          ' ORDER BY ma_nguoi_dung DESC LIMIT ? OFFSET ?',
        [...args, f.pageSize, (f.page - 1) * f.pageSize],
      );
      return { rows: r, count };
    },

    async courses(filters) {
      const f = filters;
      const [r] = await pool.query(
        `SELECT m.*, u.ho_ten
         FROM mon_hoc m
         JOIN nguoi_dung u USING(ma_nguoi_dung)
         ORDER BY m.ma_mon_hoc DESC
         LIMIT ? OFFSET ?`,
        [f.pageSize, (f.page - 1) * f.pageSize],
      );
      const [count] = await tables.courses.count(pool);
      return { rows: r, count };
    },
  };
}

export const adminRepository = {
  embeddingConfiguration(db) {
    return db.execute(
      `SELECT DISTINCT
        b.ten_mo_hinh,
        JSON_EXTRACT(d.cau_hinh_xu_ly, '$.contract') AS contract
      FROM bieu_dien_noi_dung b
      JOIN doan_tai_lieu ch ON ch.ma_vec_to = b.ma_bieu_dien
      JOIN tai_lieu d USING(ma_tai_lieu)
      WHERE d.trang_thai = 'SAN_SANG'
        AND d.ngay_xoa IS NULL`,
    );
  },

  user(db, parameters) {
    return tables.users.findById(db, parameters[0]);
  },

  documentOwner(db, parameters) {
    return db.execute(
      `SELECT m.ma_nguoi_dung
       FROM tai_lieu d
       JOIN mon_hoc m USING(ma_mon_hoc)
       WHERE d.ma_tai_lieu = ?`,
      parameters,
    );
  },

  lockAdmins(db) {
    return db.execute(
      "SELECT ma_nguoi_dung FROM nguoi_dung WHERE vai_tro = 'quản trị viên' ORDER BY ma_nguoi_dung FOR UPDATE",
    );
  },

  lockUser(db, parameters) {
    return tables.users.findById(db, parameters[0], { forUpdate: true });
  },

  activeAdmins(db) {
    return db.execute(
      "SELECT COUNT(*) AS n FROM nguoi_dung WHERE vai_tro = 'quản trị viên' AND trang_thai = 'HOAT_DONG'",
    );
  },

  setUserStatus(db, parameters) {
    return tables.users.updateById(db, parameters[1], {
      trang_thai: parameters[0],
    });
  },

  userTotals(db, parameters = []) {
    return db.execute(
      "SELECT COUNT(*) AS total, SUM(trang_thai = 'HOAT_DONG') AS active, SUM(trang_thai = 'BI_KHOA') AS blocked FROM nguoi_dung",
      parameters,
    );
  },

  courseTotal(db, _parameters = []) {
    return tables.courses.count(db);
  },

  documentStates(db) {
    return db.execute(
      'SELECT d.trang_thai, COUNT(*) AS count FROM tai_lieu d WHERE d.ngay_xoa IS NULL GROUP BY d.trang_thai',
    );
  },

  activity(db, parameters = []) {
    return db.execute(
      `SELECT
        COUNT(*) AS total,
        SUM(trang_thai = 'KHONG_DU_NGU_CANH') AS insufficient,
        SUM(trang_thai = 'DA_TRA_LOI') AS answered,
        SUM(trang_thai = 'DANG_XU_LY') AS processing,
        SUM(trang_thai = 'THAT_BAI') AS failed
      FROM luot_hoi_dap
      WHERE thoi_diem_hoi >= ?
        AND thoi_diem_hoi < ?`,
      parameters,
    );
  },

  answerOrigins(db, parameters) {
    return db.execute(
      `SELECT
        JSON_UNQUOTE(JSON_EXTRACT(noi_dung_tra_loi, '$.metadata.origin')) AS origin,
        COUNT(*) AS n
      FROM luot_hoi_dap
      WHERE thoi_diem_hoi >= ?
        AND thoi_diem_hoi < ?
      GROUP BY origin`,
      parameters,
    );
  },

  questionsByDay(db, parameters) {
    return db.execute(
      `SELECT
        DATE_FORMAT(CONVERT_TZ(thoi_diem_hoi, '+00:00', '+07:00'), '%Y-%m-%d') AS day,
        COUNT(*) AS count
      FROM luot_hoi_dap
      WHERE thoi_diem_hoi >= ?
        AND thoi_diem_hoi < ?
      GROUP BY day`,
      parameters,
    );
  },

  uploadsByDay(db, parameters) {
    return db.execute(
      `SELECT
        DATE_FORMAT(CONVERT_TZ(ngay_tai_len, '+00:00', '+07:00'), '%Y-%m-%d') AS day,
        COUNT(*) AS count
      FROM tai_lieu
      WHERE ngay_tai_len >= ?
        AND ngay_tai_len < ?
      GROUP BY day`,
      parameters,
    );
  },
};
