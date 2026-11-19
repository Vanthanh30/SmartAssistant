import { tables } from '../../shared/baseRepository.js';

// MySQL result tuples and parameter values are preserved at the persistence boundary.
export const authRepository = {
  lockActor(db, parameters) {
    return tables.users.findById(db, parameters[0], {
      columns: ['trang_thai', 'vai_tro'],
      forUpdate: true,
    });
  },
  findUser(db, parameters) {
    return tables.users.findById(db, parameters[0]);
  },
  insertUser(db, parameters) {
    const [ho_ten, email, mat_khau] = parameters;
    return tables.users.insert(db, { ho_ten, email, mat_khau });
  },
  findByEmail(db, parameters) {
    return tables.users.findOne(db, { email: parameters[0] });
  },
  lockUser(db, parameters) {
    return tables.users.findById(db, parameters[0], {
      columns: ['ma_nguoi_dung'],
      forUpdate: true,
    });
  },
};
