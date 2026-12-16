import { tables } from '../../shared/baseRepository.js';

// MySQL result tuples and parameter values are preserved at the persistence boundary.
export const documentRepository = {
  queuedDocuments(db) {
    return db.execute(`SELECT d.ma_tai_lieu, m.ma_nguoi_dung
      FROM tai_lieu d JOIN mon_hoc m USING(ma_mon_hoc)
      JOIN nguoi_dung u ON u.ma_nguoi_dung = m.ma_nguoi_dung
      WHERE d.ngay_xoa IS NULL AND d.trang_thai = 'DA_TAI_LEN'
        AND JSON_EXTRACT(d.cau_hinh_xu_ly, '$.queue.enabled') = true
        AND u.trang_thai = 'HOAT_DONG' AND u.vai_tro = 'học sinh'
      ORDER BY d.ma_tai_lieu LIMIT 20`);
  },

  documentForQueue(db, ma_nguoi_dung, id) {
    return db.execute(
      `SELECT d.* FROM tai_lieu d JOIN mon_hoc m USING(ma_mon_hoc)
      WHERE d.ma_tai_lieu = ? AND m.ma_nguoi_dung = ? AND d.ngay_xoa IS NULL FOR UPDATE`,
      [id, ma_nguoi_dung],
    );
  },

  enqueue(db, id, meta) {
    return db.execute(
      "UPDATE tai_lieu SET trang_thai = 'DA_TAI_LEN', cau_hinh_xu_ly = ? WHERE ma_tai_lieu = ?",
      [JSON.stringify(meta), id],
    );
  },

  upsertChunks(db, rows) {
    return db.query(
      `INSERT INTO doan_tai_lieu
      (ma_tai_lieu, thu_tu_doan, noi_dung, ma_bam_doan, trang_bat_dau, trang_ket_thuc, vi_tri_tren_trang)
      VALUES ? ON DUPLICATE KEY UPDATE noi_dung = VALUES(noi_dung), ma_bam_doan = VALUES(ma_bam_doan),
      trang_bat_dau = VALUES(trang_bat_dau), trang_ket_thuc = VALUES(trang_ket_thuc), vi_tri_tren_trang = VALUES(vi_tri_tren_trang)`,
      [rows],
    );
  },

  documentChunks(db, id) {
    return db.execute(
      'SELECT ma_doan_tai_lieu, thu_tu_doan, ma_vec_to FROM doan_tai_lieu WHERE ma_tai_lieu = ?',
      [id],
    );
  },

  updateIndexPositionsBatch(db, ma_mon_hoc, manifestKey, positions) {
    const cases = positions.map(() => 'WHEN ? THEN ?').join(' ');
    return db.execute(
      `UPDATE bieu_dien_noi_dung b JOIN doan_tai_lieu ch ON ch.ma_vec_to = b.ma_bieu_dien
      JOIN tai_lieu d USING(ma_tai_lieu) SET b.dinh_danh_chi_muc = ?,
      b.ma_trong_chi_muc = CASE ch.ma_doan_tai_lieu ${cases} END
      WHERE d.ma_mon_hoc = ? AND ch.ma_doan_tai_lieu IN (${positions.map(() => '?').join(',')})`,
      [
        manifestKey,
        ...positions.flatMap((p) => [p.ma_doan_tai_lieu, p.ma_trong_chi_muc]),
        ma_mon_hoc,
        ...positions.map((p) => p.ma_doan_tai_lieu),
      ],
    );
  },
  acquireCourseLock(db, parameters) {
    return db.execute('SELECT GET_LOCK(?,0) AS n', parameters);
  },

  releaseCourseLock(db, parameters) {
    return db.execute('SELECT RELEASE_LOCK(?)', parameters);
  },

  indexDocuments(db, parameters) {
    return db.execute(
      `SELECT d.*
       FROM tai_lieu d
       JOIN mon_hoc m USING(ma_mon_hoc)
       WHERE m.ma_nguoi_dung = ?
         AND d.ma_mon_hoc = ?
         AND d.ngay_xoa IS NULL
         AND (d.trang_thai = 'SAN_SANG' OR d.ma_tai_lieu = ?)
       ORDER BY d.ma_tai_lieu`,
      parameters,
    );
  },

  updateIndexPositions(db, parameters) {
    return db.execute(
      `UPDATE bieu_dien_noi_dung b
       JOIN doan_tai_lieu ch ON ch.ma_vec_to = b.ma_bieu_dien
       JOIN tai_lieu d USING(ma_tai_lieu)
       SET b.dinh_danh_chi_muc = ?, b.ma_trong_chi_muc = ?
       WHERE ch.ma_doan_tai_lieu = ?
         AND d.ma_mon_hoc = ?`,
      parameters,
    );
  },

  countCourseDocuments(db, parameters) {
    return tables.documents.count(db, {
      ma_mon_hoc: parameters[0],
    });
  },

  listCourseDocuments(db, parameters) {
    return db.query(
      `SELECT *
       FROM tai_lieu
       WHERE ma_mon_hoc = ?
         AND ngay_xoa IS NULL
       ORDER BY ma_tai_lieu DESC
       LIMIT ? OFFSET ?`,
      parameters,
    );
  },

  ownerDocuments(db, parameters) {
    return db.execute(
      `SELECT d.*
       FROM tai_lieu d
       JOIN mon_hoc m USING(ma_mon_hoc)
       WHERE m.ma_nguoi_dung = ?
         AND d.ngay_xoa IS NULL
       LIMIT 5001`,
      parameters,
    );
  },

  insertDocument(db, parameters) {
    const [ma_mon_hoc, ten_tai_lieu, ma_bam_tap_tin, cau_hinh_xu_ly] = parameters;
    return tables.documents.insert(db, {
      ma_mon_hoc,
      ten_tai_lieu,
      ma_bam_tap_tin,
      cau_hinh_xu_ly,
    });
  },

  acquireUploadLock(db, parameters) {
    return db.execute('SELECT GET_LOCK(?,0) AS n', parameters);
  },

  countReadyDocuments(db, parameters) {
    return db.execute(
      "SELECT COUNT(*) AS n FROM tai_lieu WHERE ma_mon_hoc = ? AND trang_thai = 'SAN_SANG' AND ngay_xoa IS NULL",
      parameters,
    );
  },

  releaseUploadLock(db, parameters) {
    return db.execute('SELECT RELEASE_LOCK(?)', parameters);
  },

  saveProcessingConfig(db, parameters) {
    return tables.documents.updateById(db, parameters[1], {
      cau_hinh_xu_ly: parameters[0],
    });
  },

  markProcessing(db, parameters) {
    return db.execute(
      "UPDATE tai_lieu SET trang_thai = 'DANG_XU_LY', ngay_xu_ly = NULL WHERE ma_tai_lieu = ?",
      parameters,
    );
  },

  saveCloudAsset(db, parameters) {
    return tables.documents.updateById(db, parameters[1], {
      dinh_danh_dam_may: parameters[0],
    });
  },

  upsertChunk(db, parameters) {
    return db.execute(
      `INSERT INTO doan_tai_lieu(
        ma_tai_lieu, thu_tu_doan, noi_dung, ma_bam_doan, trang_bat_dau, trang_ket_thuc, vi_tri_tren_trang
      ) VALUES(?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        noi_dung = VALUES(noi_dung),
        ma_bam_doan = VALUES(ma_bam_doan),
        trang_bat_dau = VALUES(trang_bat_dau),
        trang_ket_thuc = VALUES(trang_ket_thuc),
        vi_tri_tren_trang = VALUES(vi_tri_tren_trang)`,
      parameters,
    );
  },

  findChunkByOrder(db, parameters) {
    return tables.documentChunks.findOne(
      db,
      { ma_tai_lieu: parameters[0], thu_tu_doan: parameters[1] },
      { columns: ['ma_doan_tai_lieu'] },
    );
  },

  obsoleteVectors(db, parameters, orders) {
    return db.execute(
      `SELECT ma_vec_to
       FROM doan_tai_lieu
       WHERE ma_tai_lieu = ?
         AND thu_tu_doan NOT IN (${orders.map(() => '?').join(',')})`,
      parameters,
    );
  },

  deleteObsoleteChunks(db, parameters, orders) {
    return db.execute(
      `DELETE FROM doan_tai_lieu
       WHERE ma_tai_lieu = ?
         AND thu_tu_doan NOT IN (${orders.map(() => '?').join(',')})`,
      parameters,
    );
  },

  deleteUnreferencedVector(db, parameters) {
    return db.execute(
      `DELETE FROM bieu_dien_noi_dung
       WHERE ma_bieu_dien = ?
         AND NOT EXISTS(SELECT 1 FROM doan_tai_lieu WHERE ma_vec_to = ?)`,
      parameters,
    );
  },

  chunkVector(db, parameters) {
    return tables.documentChunks.findById(db, parameters[0], {
      columns: ['ma_vec_to'],
    });
  },

  updateVector(db, parameters) {
    const [ma_dinh_danh, ten_mo_hinh, dinh_danh_chi_muc, ma_trong_chi_muc, ma_bieu_dien] =
      parameters;
    return tables.embeddings.updateById(db, ma_bieu_dien, {
      ma_dinh_danh,
      ten_mo_hinh,
      dinh_danh_chi_muc,
      ma_trong_chi_muc,
    });
  },

  insertVector(db, parameters) {
    const [ma_dinh_danh, ten_mo_hinh, dinh_danh_chi_muc, ma_trong_chi_muc] = parameters;
    return tables.embeddings.insert(db, {
      ma_dinh_danh,
      ten_mo_hinh,
      dinh_danh_chi_muc,
      ma_trong_chi_muc,
    });
  },

  attachVector(db, parameters) {
    return tables.documentChunks.updateById(db, parameters[1], {
      ma_vec_to: parameters[0],
    });
  },

  markReady(db, parameters) {
    return db.execute(
      `UPDATE tai_lieu
       SET so_trang = ?, cau_hinh_xu_ly = ?, trang_thai = 'SAN_SANG', ngay_xu_ly = UTC_TIMESTAMP()
       WHERE ma_tai_lieu = ?`,
      parameters,
    );
  },

  markFailed(db, parameters) {
    return db.execute(
      `UPDATE tai_lieu
       SET trang_thai = 'THAT_BAI', cau_hinh_xu_ly = ?
       WHERE ma_tai_lieu = ? AND trang_thai = 'DANG_XU_LY'`,
      parameters,
    );
  },

  markDeleting(db, parameters) {
    return tables.documents.updateById(db, parameters[0], {
      trang_thai: 'DANG_XOA',
    });
  },

  markDeleted(db, parameters) {
    return db.execute(
      "UPDATE tai_lieu SET ngay_xoa = UTC_TIMESTAMP(), trang_thai = 'DA_XOA' WHERE ma_tai_lieu = ?",
      parameters,
    );
  },
};
