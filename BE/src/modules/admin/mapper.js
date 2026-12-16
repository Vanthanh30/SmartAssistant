import { fromDb } from '../../helpers/values.js';
export const userDto = (u) => ({
  ma_nguoi_dung: String(u.ma_nguoi_dung),
  ho_ten: u.ho_ten,
  email: u.email,
  vai_tro: fromDb(u.vai_tro),
  trang_thai: fromDb(u.trang_thai),
  ngay_tao: u.ngay_tao,
  ngay_cap_nhat: null,
});
