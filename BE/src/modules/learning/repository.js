import { tables } from '../../shared/baseRepository.js';

// MySQL result tuples and parameter values are preserved at the persistence boundary.
export const learningRepository = {
  findCitationChunk(db, parameters) {
    return tables.documentChunks.findOne(
      db,
      { ma_doan_tai_lieu: parameters[0], ma_tai_lieu: parameters[1] },
      { columns: ['ma_doan_tai_lieu'] },
    );
  },

  attemptAnswers(db, parameters) {
    return tables.attemptDetails.find(db, { ma_lan_lam_bai: parameters[0] });
  },

  findItem(db, parameters) {
    return tables.reviewQuestions.findOne(db, {
      ma_cau_hoi: parameters[0],
      ma_bai_on_tap: parameters[1],
    });
  },

  findAnswer(db, parameters) {
    return tables.attemptDetails.findOne(db, {
      ma_lan_lam_bai: parameters[0],
      ma_cau_hoi: parameters[1],
    });
  },

  insertAnswer(db, parameters) {
    const [ma_lan_lam_bai, ma_cau_hoi, tra_loi_nguoi_dung, tra_loi_dung, muc_do_ghi_nho] =
      parameters;
    return tables.attemptDetails.insert(db, {
      ma_lan_lam_bai,
      ma_cau_hoi,
      tra_loi_nguoi_dung,
      tra_loi_dung,
      muc_do_ghi_nho,
    });
  },

  countSets(db, parameters) {
    return db.execute(
      "SELECT COUNT(*) AS n FROM bai_on_tap WHERE ma_mon_hoc = ? AND trang_thai <> 'đã lưu trữ'",
      parameters,
    );
  },

  listSets(db, parameters) {
    return db.query(
      `SELECT 
        b.*,
        (SELECT COUNT(*) FROM cau_hoi_on_tap q WHERE q.ma_bai_on_tap = b.ma_bai_on_tap) AS n,
        (SELECT COUNT(DISTINCT j.id) 
         FROM cau_hoi_on_tap q 
         JOIN JSON_TABLE(q.nguon_tham_khao, '$.sources[*]' COLUMNS(id VARCHAR(64) PATH '$.ma_doan_goc')) j 
         WHERE q.ma_bai_on_tap = b.ma_bai_on_tap) AS source_count,
        (SELECT COUNT(*) FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.trang_thai = 'hoàn thành') AS completed_attempts,
        (SELECT a.diem FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.trang_thai = 'hoàn thành' ORDER BY a.bat_dau_luc ASC LIMIT 1) AS first_score,
        (SELECT a.diem FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.trang_thai = 'hoàn thành' ORDER BY a.bat_dau_luc DESC LIMIT 1) AS latest_score,
        (SELECT MAX(a.diem) FROM lan_lam_bai a WHERE a.ma_bai_on_tap = b.ma_bai_on_tap AND a.trang_thai = 'hoàn thành') AS best_score
      FROM bai_on_tap b 
      WHERE b.ma_mon_hoc = ? 
        AND b.trang_thai <> 'đã lưu trữ' 
      ORDER BY b.ngay_tao DESC, b.ma_bai_on_tap DESC 
      LIMIT ? OFFSET ?`,
      parameters,
    );
  },

  findOwnedSet(db, parameters) {
    return db.execute(
      `SELECT b.* 
       FROM bai_on_tap b 
       JOIN mon_hoc m USING(ma_mon_hoc) 
       WHERE b.ma_bai_on_tap = ? 
         AND m.ma_nguoi_dung = ?`,
      parameters,
    );
  },

  findSet(db, parameters) {
    return tables.reviewSets.findById(db, parameters[0], { columns: ['ma_bai_on_tap'] });
  },

  findReusable(db, parameters) {
    return db.execute(
      `SELECT b.ma_bai_on_tap 
       FROM bai_on_tap b 
       JOIN mon_hoc m USING(ma_mon_hoc) 
       WHERE b.ma_mon_hoc = ? 
         AND m.ma_nguoi_dung = ? 
         AND b.trang_thai = 'sẵn sàng' 
         AND JSON_UNQUOTE(JSON_EXTRACT(b.cau_hinh_tao, '$.reuseFingerprint')) = ? 
         AND JSON_UNQUOTE(JSON_EXTRACT(b.cau_hinh_tao, '$.verified')) = 'true' 
       ORDER BY b.ngay_tao DESC 
       LIMIT 1`,
      parameters,
    );
  },

  recentCourseQuizPrompts(db, parameters) {
    return db.execute(
      `SELECT q.noi_dung_cau_hoi AS prompt
       FROM cau_hoi_on_tap q
       JOIN bai_on_tap b ON b.ma_bai_on_tap = q.ma_bai_on_tap
       JOIN mon_hoc m ON m.ma_mon_hoc = b.ma_mon_hoc
       WHERE b.ma_mon_hoc = ?
         AND m.ma_nguoi_dung = ?
         AND b.loai_bai = 'trắc nghiệm'
         AND b.trang_thai <> 'đã lưu trữ'
       ORDER BY b.ngay_tao DESC, q.thu_tu ASC
       LIMIT 36`,
      parameters,
    );
  },

  insertSet(db, parameters) {
    const [
      ma_bai_on_tap,
      ma_mon_hoc,
      ten_bai_on_tap,
      loai_bai,
      nguon_tao,
      mo_hinh_tao,
      cau_hinh_tao,
    ] = parameters;
    return tables.reviewSets.insert(db, {
      ma_bai_on_tap,
      ma_mon_hoc,
      ten_bai_on_tap,
      loai_bai,
      nguon_tao,
      mo_hinh_tao,
      cau_hinh_tao,
    });
  },

  insertItem(db, parameters) {
    const [
      ma_bai_on_tap,
      thu_tu,
      noi_dung_cau_hoi,
      phuong_an,
      dap_an,
      giai_thich,
      nguon_tham_khao,
    ] = parameters;
    return tables.reviewQuestions.insert(db, {
      ma_bai_on_tap,
      thu_tu,
      noi_dung_cau_hoi,
      phuong_an,
      dap_an,
      giai_thich,
      nguon_tham_khao,
    });
  },

  findAttempt(db, parameters) {
    return tables.attempts.findById(db, parameters[0], {
      columns: ['ma_bai_on_tap', 'ma_nguoi_dung'],
    });
  },

  insertAttempt(db, parameters) {
    const [ma_lan_lam_bai, ma_bai_on_tap, ma_nguoi_dung] = parameters;
    return db.execute(
      `INSERT INTO lan_lam_bai(ma_lan_lam_bai, ma_bai_on_tap, ma_nguoi_dung, trang_thai, bat_dau_luc) 
       VALUES(?, ?, ?, 'đang làm', UTC_TIMESTAMP())`,
      [ma_lan_lam_bai, ma_bai_on_tap, ma_nguoi_dung],
    );
  },

  submittedAnswers(db, parameters) {
    return tables.attemptDetails.find(db, { ma_lan_lam_bai: parameters[0] });
  },

  completeAttempt(db, parameters) {
    return db.execute(
      `UPDATE lan_lam_bai 
       SET diem = ?, trang_thai = 'hoàn thành', hoan_thanh_luc = UTC_TIMESTAMP(3) 
       WHERE ma_lan_lam_bai = ?`,
      parameters,
    );
  },

  listAttempts(db, parameters) {
    return db.execute(
      `SELECT 
        a.*,
        (SELECT COUNT(*) FROM cau_hoi_on_tap WHERE ma_bai_on_tap = a.ma_bai_on_tap) AS total,
        (SELECT COUNT(*) FROM chi_tiet_lam_bai WHERE ma_lan_lam_bai = a.ma_lan_lam_bai AND tra_loi_dung = 1) AS correct,
        (SELECT ROUND(AVG(CASE muc_do_ghi_nho WHEN 'dễ' THEN 100 WHEN 'tốt' THEN 80 WHEN 'khó' THEN 40 WHEN 'học lại' THEN 0 ELSE NULL END), 2)
         FROM chi_tiet_lam_bai WHERE ma_lan_lam_bai = a.ma_lan_lam_bai) AS retention_score
      FROM lan_lam_bai a 
      WHERE a.ma_bai_on_tap = ? 
        AND a.ma_nguoi_dung = ? 
      ORDER BY a.bat_dau_luc DESC 
      LIMIT 50`,
      parameters,
    );
  },

  completedAttemptsWithAnswers(db, parameters) {
    return db.execute(
      `SELECT 
        a.ma_lan_lam_bai,
        a.diem,
        a.bat_dau_luc,
        a.hoan_thanh_luc,
        c.ma_cau_hoi,
        c.tra_loi_nguoi_dung,
        c.tra_loi_dung,
        c.muc_do_ghi_nho
      FROM lan_lam_bai a
      JOIN chi_tiet_lam_bai c USING(ma_lan_lam_bai)
      WHERE a.ma_bai_on_tap = ?
        AND a.ma_nguoi_dung = ?
        AND a.trang_thai = 'hoàn thành'
      ORDER BY a.bat_dau_luc ASC, a.ma_lan_lam_bai ASC`,
      parameters,
    );
  },

  setAttempts(db, parameters) {
    return tables.attempts.findOne(
      db,
      { ma_bai_on_tap: parameters[0] },
      { columns: ['ma_lan_lam_bai'] },
    );
  },

  deleteItems(db, parameters) {
    return tables.reviewQuestions.delete(db, { ma_bai_on_tap: parameters[0] });
  },

  deleteAttemptDetails(db, parameters) {
    return db.execute(
      `DELETE c 
       FROM chi_tiet_lam_bai c 
       JOIN lan_lam_bai a USING(ma_lan_lam_bai) 
       JOIN cau_hoi_on_tap q USING(ma_cau_hoi) 
       WHERE a.ma_bai_on_tap = ? OR q.ma_bai_on_tap = ?`,
      parameters,
    );
  },

  deleteAttempts(db, parameters) {
    return tables.attempts.delete(db, { ma_bai_on_tap: parameters[0] });
  },

  deleteSet(db, parameters) {
    return tables.reviewSets.deleteById(db, parameters[0]);
  },
};
