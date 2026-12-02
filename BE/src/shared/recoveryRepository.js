import { tables } from './baseRepository.js';

// MySQL result tuples and parameter values are preserved at the persistence boundary.
export const recoveryRepository = {
  processingDocuments(db) {
    return tables.documents.find(
      db,
      { trang_thai: 'đang xử lý' },
      { columns: ['ma_tai_lieu', 'ma_mon_hoc'], orderBy: 'ma_tai_lieu', limit: 1000 },
    );
  },

  acquirePdfLock(db, parameters) {
    return db.execute('SELECT GET_LOCK(?,0) AS n', parameters);
  },

  failDocument(db, parameters) {
    return db.execute(`UPDATE tai_lieu SET trang_thai =
      CASE WHEN JSON_EXTRACT(cau_hinh_xu_ly, '$.queue.enabled') = true
        AND COALESCE(JSON_EXTRACT(cau_hinh_xu_ly, '$.queue.attempts'), 0) < 3
        THEN 'đã tải lên' ELSE 'thất bại' END
      WHERE ma_tai_lieu = ? AND trang_thai = 'đang xử lý'`, parameters);
  },

  releasePdfLock(db, parameters) {
    return db.execute('SELECT RELEASE_LOCK(?)', parameters);
  },

  processingConversations(db) {
    return db.execute(
      "SELECT DISTINCT ma_hoi_thoai FROM luot_hoi_dap WHERE trang_thai = 'đang xử lý' LIMIT 1000",
    );
  },

  acquireChatLock(db, parameters) {
    return db.execute('SELECT GET_LOCK(?,0) AS n', parameters);
  },

  failConversation(db, parameters) {
    return db.execute(
      `UPDATE luot_hoi_dap 
       SET trang_thai = 'thất bại',
           thoi_diem_tra_loi = UTC_TIMESTAMP(),
           noi_dung_tra_loi = JSON_SET(noi_dung_tra_loi, '$.blocks', JSON_ARRAY(JSON_OBJECT('id','loi','type','paragraph','text','Yêu cầu bị gián đoạn. Hãy gửi câu hỏi mới.'))) 
       WHERE ma_hoi_thoai = ? 
         AND trang_thai = 'đang xử lý'`,
      parameters,
    );
  },

  releaseChatLock(db, parameters) {
    return db.execute('SELECT RELEASE_LOCK(?)', parameters);
  },
};
