import { fromDb } from '../../helpers/values.js';
export const dto = (u) => ({
  ma_nguoi_dung: String(u.ma_nguoi_dung),
  ho_ten: u.ho_ten,
  email: u.email,
  vai_tro: fromDb(u.vai_tro),
  trang_thai: fromDb(u.trang_thai),
  duong_dan_anh_dai_dien: u.anh_dai_dien ? '/api/v1/users/me/avatar' : null,
});
