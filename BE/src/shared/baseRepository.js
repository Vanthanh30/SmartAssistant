/**
 * Micro Base Repository for MySQL with mysql2
 * Preserves the [rows, fields] tuple contract at the persistence boundary.
 */
export function createBaseRepository(tableName, primaryKey = 'id') {
  return {
    tableName,
    primaryKey,

    /**
     * SELECT by primary key
     * @param {Object} db - pool, connection or transaction
     * @param {string|number} id
     * @param {Object} [options] - { columns?: string[], forUpdate?: boolean }
     */
    findById(db, id, options = {}) {
      const cols = options.columns && options.columns.length ? options.columns.join(', ') : '*';
      const lock = options.forUpdate ? ' FOR UPDATE' : '';
      return db.execute(`SELECT ${cols} FROM ${tableName} WHERE ${primaryKey} = ?${lock}`, [id]);
    },

    /**
     * SELECT one record matching filter object
     * @param {Object} db
     * @param {Object} [filter] - key-value pairs
     * @param {Object} [options] - { columns?: string[], forUpdate?: boolean, orderBy?: string }
     */
    findOne(db, filter = {}, options = {}) {
      const keys = Object.keys(filter);
      const where = keys.length ? `WHERE ${keys.map((k) => `${k} = ?`).join(' AND ')}` : '';
      const cols = options.columns && options.columns.length ? options.columns.join(', ') : '*';
      const orderBy = options.orderBy ? ` ORDER BY ${options.orderBy}` : '';
      const lock = options.forUpdate ? ' FOR UPDATE' : '';
      return db.execute(
        `SELECT ${cols} FROM ${tableName} ${where}${orderBy} LIMIT 1${lock}`,
        Object.values(filter),
      );
    },

    /**
     * SELECT multiple records matching filter object
     * @param {Object} db
     * @param {Object} [filter]
     * @param {Object} [options] - { columns?: string[], orderBy?: string, limit?: number, offset?: number, forUpdate?: boolean }
     */
    find(db, filter = {}, options = {}) {
      const keys = Object.keys(filter);
      const where = keys.length ? `WHERE ${keys.map((k) => `${k} = ?`).join(' AND ')}` : '';
      const cols = options.columns && options.columns.length ? options.columns.join(', ') : '*';
      const orderBy = options.orderBy ? ` ORDER BY ${options.orderBy}` : '';
      const lock = options.forUpdate ? ' FOR UPDATE' : '';

      const args = [...Object.values(filter)];
      let pagination = '';
      if (options.limit !== undefined) {
        pagination += ` LIMIT ${Number(options.limit)}`;
        if (options.offset !== undefined) {
          pagination += ` OFFSET ${Number(options.offset)}`;
        }
      }

      return db.execute(
        `SELECT ${cols} FROM ${tableName} ${where}${orderBy}${pagination}${lock}`,
        args,
      );
    },

    /**
     * COUNT rows matching filter
     * @param {Object} db
     * @param {Object} [filter]
     */
    count(db, filter = {}) {
      const keys = Object.keys(filter);
      const where = keys.length ? `WHERE ${keys.map((k) => `${k} = ?`).join(' AND ')}` : '';
      return db.execute(`SELECT COUNT(*) AS n FROM ${tableName} ${where}`, Object.values(filter));
    },

    /**
     * INSERT a new record
     * @param {Object} db
     * @param {Object} data
     */
    insert(db, data) {
      const keys = Object.keys(data);
      const cols = keys.join(', ');
      const placeholders = keys.map(() => '?').join(', ');
      return db.execute(
        `INSERT INTO ${tableName} (${cols}) VALUES (${placeholders})`,
        Object.values(data),
      );
    },

    /**
     * UPDATE by primary key
     * @param {Object} db
     * @param {string|number} id
     * @param {Object} data
     */
    updateById(db, id, data) {
      const keys = Object.keys(data);
      const setClause = keys.map((k) => `${k} = ?`).join(', ');
      return db.execute(
        `UPDATE ${tableName} SET ${setClause} WHERE ${primaryKey} = ?`,
        [...Object.values(data), id],
      );
    },

    /**
     * UPDATE by custom filter
     * @param {Object} db
     * @param {Object} filter
     * @param {Object} data
     */
    update(db, filter, data) {
      const dataKeys = Object.keys(data);
      const setClause = dataKeys.map((k) => `${k} = ?`).join(', ');
      const filterKeys = Object.keys(filter);
      const whereClause = filterKeys.map((k) => `${k} = ?`).join(' AND ');
      return db.execute(
        `UPDATE ${tableName} SET ${setClause} WHERE ${whereClause}`,
        [...Object.values(data), ...Object.values(filter)],
      );
    },

    /**
     * DELETE by primary key
     * @param {Object} db
     * @param {string|number} id
     */
    deleteById(db, id) {
      return db.execute(`DELETE FROM ${tableName} WHERE ${primaryKey} = ?`, [id]);
    },

    /**
     * DELETE by custom filter
     * @param {Object} db
     * @param {Object} filter
     */
    delete(db, filter) {
      const keys = Object.keys(filter);
      const where = keys.map((k) => `${k} = ?`).join(' AND ');
      return db.execute(`DELETE FROM ${tableName} WHERE ${where}`, Object.values(filter));
    },
  };
}

/**
 * Predefined Base Repositories for the Vietnamese physical database schema
 */
export const tables = {
  users: createBaseRepository('nguoi_dung', 'ma_nguoi_dung'),
  courses: createBaseRepository('mon_hoc', 'ma_mon_hoc'),
  documents: createBaseRepository('tai_lieu', 'ma_tai_lieu'),
  documentChunks: createBaseRepository('doan_tai_lieu', 'ma_doan_tai_lieu'),
  embeddings: createBaseRepository('bieu_dien_noi_dung', 'ma_bieu_dien'),
  conversations: createBaseRepository('hoi_thoai', 'ma_hoi_thoai'),
  turns: createBaseRepository('luot_hoi_dap', 'ma_luot_hoi_dap'),
  citations: createBaseRepository('ngu_canh_hoi_dap', 'ma_ngu_canh'),
  reviewSets: createBaseRepository('bai_on_tap', 'ma_bai_on_tap'),
  reviewQuestions: createBaseRepository('cau_hoi_on_tap', 'ma_cau_hoi'),
  attempts: createBaseRepository('lan_lam_bai', 'ma_lan_lam_bai'),
  attemptDetails: createBaseRepository('chi_tiet_lam_bai', 'ma_lan_lam_bai'),
  plans: createBaseRepository('ke_hoach_hoc', 'ma_ke_hoach'),
  sessions: createBaseRepository('buoi_hoc', 'ma_buoi_hoc'),
  googleConnections: createBaseRepository('ket_noi_google', 'ma_nguoi_dung'),
};
