import { fromDb } from '../../helpers/values.js';
import { json } from '../../shared/repository.js';
export const setDto = (b, count) => {
  const c = json(b.cau_hinh_tao);
  const so_lan_hoan_thanh = Number(b.so_lan_hoan_thanh ?? 0);
  const diem_lan_dau = b.diem_lan_dau == null ? null : Number(b.diem_lan_dau);
  const diem_gan_nhat = b.diem_gan_nhat == null ? null : Number(b.diem_gan_nhat);
  const diem_cao_nhat = b.diem_cao_nhat == null ? null : Number(b.diem_cao_nhat);
  const scoreDelta =
    so_lan_hoan_thanh >= 2 && diem_lan_dau != null && diem_gan_nhat != null
      ? Number((diem_gan_nhat - diem_lan_dau).toFixed(2))
      : null;
  return {
    ma_bai_on_tap: String(b.ma_bai_on_tap),
    ma_mon_hoc: String(b.ma_mon_hoc),
    ma_buoi_hoc: c.ma_buoi_hoc || null,
    sessionScopeHash: c.sessionScopeHash || null,
    ma_tai_lieu: c.danh_sach_ma_tai_lieu?.[0] || null,
    trang_bat_dau: c.trang_bat_dau,
    trang_ket_thuc: c.trang_ket_thuc,
    loai_bai: fromDb(b.loai_bai),
    quizAnswerMode: c.quizAnswerMode || 'choice',
    ten_bai_on_tap: b.ten_bai_on_tap,
    so_cau_hoi: count,
    so_nguon: Number(b.so_nguon ?? 0),
    knowledgeScope: c.sourceMode === 'general' ? 'general' : 'documents',
    mo_hinh_tao: b.mo_hinh_tao,
    nguon_tao: fromDb(b.nguon_tao),
    ngay_tao: b.ngay_tao,
    perQuestionConfirmation: true,
    so_lan_hoan_thanh,
    diem_lan_dau,
    diem_gan_nhat,
    diem_cao_nhat,
    scoreDelta,
  };
};
