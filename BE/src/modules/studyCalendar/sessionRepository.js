import { tables } from '../../shared/baseRepository.js';

// MySQL result tuples and parameter values are preserved at the persistence boundary.
export const sessionRepository = {
  overdue(db, ma_nguoi_dung, now, { ma_mon_hoc, page = 1 } = {}) {
    return db.execute(
      `SELECT b.*, p.dieu_kien_hoc, d.ma_mon_hoc, m.ten_mon_hoc
       FROM buoi_hoc b
       JOIN ke_hoach_hoc p USING(ma_ke_hoach)
       JOIN tai_lieu d USING(ma_tai_lieu)
       JOIN mon_hoc m ON m.ma_mon_hoc = p.ma_mon_hoc AND d.ma_mon_hoc = p.ma_mon_hoc
       WHERE p.ma_nguoi_dung = ? AND m.ma_nguoi_dung = ?
         AND b.trang_thai = 'DA_LEN_LICH' AND b.ket_thuc_luc <= ?
         AND JSON_EXTRACT(p.dieu_kien_hoc, CONCAT('$.sessions."', b.ma_buoi_hoc, '".attendance')) IS NULL
         ${ma_mon_hoc ? 'AND d.ma_mon_hoc = ?' : ''}
       ORDER BY b.bat_dau_luc, b.ma_buoi_hoc LIMIT 51 OFFSET ${Number(page - 1) * 50}`,
      [ma_nguoi_dung, ma_nguoi_dung, now, ...(ma_mon_hoc ? [ma_mon_hoc] : [])],
    );
  },
  range(db, parameters, filters) {
    return db.execute(
      `SELECT
        b.*,
        p.dieu_kien_hoc,
        p.ma_nguoi_dung,
        d.ma_mon_hoc
      FROM buoi_hoc b
      JOIN ke_hoach_hoc p USING(ma_ke_hoach)
      JOIN tai_lieu d USING(ma_tai_lieu)
      JOIN mon_hoc m ON m.ma_mon_hoc = p.ma_mon_hoc AND d.ma_mon_hoc = p.ma_mon_hoc
      WHERE p.ma_nguoi_dung = ?
        AND m.ma_nguoi_dung = ?
        AND b.bat_dau_luc < ?
        AND b.ket_thuc_luc > ?
        ${filters.ma_mon_hoc ? ' AND d.ma_mon_hoc = ?' : ''}
        ${filters.trang_thai ? ' AND b.trang_thai = ?' : ''}
      ORDER BY b.bat_dau_luc, b.ma_buoi_hoc
      LIMIT 501`,
      parameters,
    );
  },

  planConditions(db, parameters) {
    return tables.plans.findById(db, parameters[0], { columns: ['dieu_kien_hoc'] });
  },

  insertPlan(db, parameters) {
    const [
      ma_nguoi_dung,
      ma_mon_hoc,
      ten_ke_hoach,
      muc_tieu,
      ngay_bat_dau,
      ngay_ket_thuc,
      so_buoi_mong_muon,
      dieu_kien_hoc,
    ] = parameters;
    return tables.plans.insert(db, {
      ma_nguoi_dung,
      ma_mon_hoc,
      ten_ke_hoach,
      muc_tieu,
      ngay_bat_dau,
      ngay_ket_thuc,
      so_buoi_mong_muon,
      dieu_kien_hoc,
      trang_thai: 'DA_XAC_NHAN',
    });
  },

  setGoogleEvent(db, parameters) {
    return tables.sessions.updateById(db, parameters[1], {
      dinh_danh_su_kien_google: parameters[0],
    });
  },

  clearGoogleEvent(db, parameters) {
    return tables.sessions.updateById(db, parameters[0], {
      dinh_danh_su_kien_google: null,
    });
  },

  saveSyncConditions(db, parameters) {
    return tables.plans.updateById(db, parameters[1], {
      dieu_kien_hoc: parameters[0],
    });
  },

  saveGoogleEvent(db, parameters) {
    return tables.sessions.updateById(db, parameters[1], {
      dinh_danh_su_kien_google: parameters[0],
    });
  },

  requireReconnect(db, parameters) {
    return tables.googleConnections.updateById(db, parameters[0], {
      trang_thai: 'CAN_KET_NOI_LAI',
    });
  },

  findRequestedSessions(db, parameters, ids) {
    return db.execute(
      `SELECT
        b.*,
        p.dieu_kien_hoc,
        d.ma_mon_hoc
      FROM buoi_hoc b
      JOIN ke_hoach_hoc p USING(ma_ke_hoach)
      JOIN tai_lieu d USING(ma_tai_lieu)
      WHERE b.ma_buoi_hoc IN (${ids.map(() => '?').join(',')})
        AND p.ma_nguoi_dung = ?`,
      parameters,
    );
  },

  insertSession(db, parameters) {
    const [
      ma_buoi_hoc,
      ma_ke_hoach,
      ma_tai_lieu,
      tieu_de,
      noi_dung_can_hoc,
      bat_dau_luc,
      ket_thuc_luc,
      nhac_truoc_phut,
    ] = parameters;
    return tables.sessions.insert(db, {
      ma_buoi_hoc,
      ma_ke_hoach,
      ma_tai_lieu,
      tieu_de,
      noi_dung_can_hoc,
      bat_dau_luc,
      ket_thuc_luc,
      nhac_truoc_phut,
      trang_thai: 'DA_LEN_LICH',
    });
  },

  savePlanConditions(db, parameters) {
    return tables.plans.updateById(db, parameters[1], {
      dieu_kien_hoc: parameters[0],
    });
  },

  updateSession(db, parameters) {
    const [
      ma_ke_hoach,
      ma_tai_lieu,
      tieu_de,
      noi_dung_can_hoc,
      bat_dau_luc,
      ket_thuc_luc,
      nhac_truoc_phut,
      ma_buoi_hoc,
    ] = parameters;
    return tables.sessions.updateById(db, ma_buoi_hoc, {
      ma_ke_hoach,
      ma_tai_lieu,
      tieu_de,
      noi_dung_can_hoc,
      bat_dau_luc,
      ket_thuc_luc,
      nhac_truoc_phut,
    });
  },

  setStatus(db, parameters) {
    return tables.sessions.updateById(db, parameters[1], {
      trang_thai: parameters[0],
    });
  },

  bestQuizScore(db, parameters) {
    return db.execute(
      `SELECT MAX(a.diem) AS diem_cao_nhat
       FROM lan_lam_bai a
       JOIN bai_on_tap b ON b.ma_bai_on_tap = a.ma_bai_on_tap
       WHERE a.ma_nguoi_dung = ?
         AND a.trang_thai = 'HOAN_THANH'
         AND b.loai_bai = 'trắc nghiệm'
         AND b.trang_thai <> 'DA_LUU_TRU'
         AND COALESCE(
           JSON_UNQUOTE(JSON_EXTRACT(b.cau_hinh_tao, '$.ma_buoi_hoc')),
           JSON_UNQUOTE(JSON_EXTRACT(b.cau_hinh_tao, '$.sessionId'))
         ) = ?
         AND (? IS NULL OR JSON_UNQUOTE(JSON_EXTRACT(b.cau_hinh_tao, '$.sessionScopeHash')) = ?)`,
      [parameters[0], parameters[1], parameters[2] || null, parameters[2] || null],
    );
  },

  planNotificationState(db, ma_nguoi_dung) {
    return tables.plans.find(
      db,
      { ma_nguoi_dung: ma_nguoi_dung },
      { columns: ['ma_ke_hoach', 'dieu_kien_hoc'], orderBy: 'ma_ke_hoach', forUpdate: true },
    );
  },

  planSessionsForNotifications(db, ma_ke_hoach, minEndTime) {
    return db.execute(
      `SELECT b.*, d.ma_mon_hoc, m.ten_mon_hoc
       FROM buoi_hoc b
       JOIN tai_lieu d USING(ma_tai_lieu)
       JOIN mon_hoc m ON m.ma_mon_hoc = d.ma_mon_hoc
       WHERE b.ma_ke_hoach = ?
         AND b.ket_thuc_luc >= ?`,
      [ma_ke_hoach, minEndTime],
    );
  },

  distinctPlanOwnersAfter(pool, after) {
    return pool.execute(
      `SELECT DISTINCT ma_nguoi_dung
       FROM ke_hoach_hoc
       WHERE ma_nguoi_dung > ?
       ORDER BY ma_nguoi_dung
       LIMIT 50`,
      [after],
    );
  },

  upcomingPushSessions(db, ma_ke_hoach, from, to) {
    return db.execute(
      `SELECT b.*, d.ma_mon_hoc, m.ten_mon_hoc
       FROM buoi_hoc b
       JOIN tai_lieu d USING(ma_tai_lieu)
       JOIN mon_hoc m ON m.ma_mon_hoc = d.ma_mon_hoc
       WHERE b.ma_ke_hoach = ?
         AND b.bat_dau_luc >= ?
         AND b.bat_dau_luc <= ?
         AND b.trang_thai = 'DA_LEN_LICH'
       ORDER BY b.bat_dau_luc`,
      [ma_ke_hoach, from, to],
    );
  },

  deleteCancelledSession(db, ma_buoi_hoc, ma_nguoi_dung) {
    return db.execute(
      `DELETE b
       FROM buoi_hoc b
       JOIN ke_hoach_hoc p USING(ma_ke_hoach)
       WHERE b.ma_buoi_hoc = ?
         AND p.ma_nguoi_dung = ?`,
      [ma_buoi_hoc, ma_nguoi_dung],
    );
  },

  findDeletedSessionRequest(db, ma_nguoi_dung, requestId) {
    return db.execute(
      `SELECT ma_ke_hoach
       FROM ke_hoach_hoc
       WHERE ma_nguoi_dung = ?
         AND JSON_CONTAINS_PATH(dieu_kien_hoc, 'one', ?)
       LIMIT 1`,
      [ma_nguoi_dung, `$.deletedSessions."${requestId}"`],
    );
  },

  syncCandidateSessions(pool, ma_nguoi_dung) {
    return pool.execute(
      `SELECT
        b.*,
        p.dieu_kien_hoc,
        d.ma_mon_hoc
      FROM buoi_hoc b
      JOIN ke_hoach_hoc p USING(ma_ke_hoach)
      JOIN tai_lieu d USING(ma_tai_lieu)
      JOIN mon_hoc m ON m.ma_mon_hoc = p.ma_mon_hoc
      WHERE p.ma_nguoi_dung = ?
        AND m.ma_nguoi_dung = ?
        AND d.ma_mon_hoc = p.ma_mon_hoc
      ORDER BY b.bat_dau_luc DESC
      LIMIT 501`,
      [ma_nguoi_dung, ma_nguoi_dung],
    );
  },
};
