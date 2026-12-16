import { tables } from '../../shared/baseRepository.js';

export const summaryRepository = {
  document(db, ma_nguoi_dung, ma_mon_hoc, id, lock = false) {
    const lockClause = lock ? ' FOR UPDATE' : '';
    return db.execute(
      `SELECT d.*
       FROM tai_lieu d
       JOIN mon_hoc m USING(ma_mon_hoc)
       WHERE m.ma_nguoi_dung = ?
         AND d.ma_mon_hoc = ?
         AND d.ma_tai_lieu = ?
         AND d.ngay_xoa IS NULL
         AND d.trang_thai = 'SAN_SANG'${lockClause}`,
      [ma_nguoi_dung, ma_mon_hoc, id],
    );
  },

  chunks(db, id) {
    return tables.documentChunks.find(
      db,
      { ma_tai_lieu: id },
      { orderBy: 'thu_tu_doan', limit: 4097 },
    );
  },

  acquire(db, name) {
    return db.execute('SELECT GET_LOCK(?,0) AS n', [name]);
  },

  release(db, name) {
    return db.execute('SELECT RELEASE_LOCK(?)', [name]);
  },

  save(db, content, id) {
    return tables.documents.updateById(db, id, { noi_dung_tom_tat: content });
  },
};
