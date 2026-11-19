import { tables } from '../../shared/baseRepository.js';

// MySQL result tuples and parameter values are preserved at the persistence boundary.
export const sourceRepository = {
  answerPayload(db, parameters) {
    return tables.turns.findOne(
      db,
      {
        ma_luot_hoi_dap: parameters[0],
        ma_hoi_thoai: parameters[1],
      },
      { columns: ['noi_dung_tra_loi'] },
    );
  },
};
