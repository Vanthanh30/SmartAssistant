import { fromDb } from '../../helpers/values.js';
export const userDto = (user) => ({
  ma_nguoi_dung: String(user.ma_nguoi_dung),
  ho_ten: user.ho_ten,
  email: user.email,
  vai_tro: fromDb(user.vai_tro),
  trang_thai: fromDb(user.trang_thai),
  trang_thai_luu_anh: user.trang_thai_luu_anh ?? null,
  duong_dan_anh_dai_dien: user.anh_dai_dien
    ? `/api/v1/users/me/avatar?v=${encodeURIComponent(user.anh_dai_dien)}`
    : null,
});
