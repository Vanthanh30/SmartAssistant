export const dto = (h) => ({
  ma_hoi_thoai: String(h.ma_hoi_thoai),
  ma_mon_hoc: String(h.ma_mon_hoc),
  tieu_de: h.tieu_de,
  ten_mon_hoc: h.ten_mon_hoc,
  ngay_tao: h.ngay_tao,
  ngay_cap_nhat: h.ngay_cap_nhat,
});
export const text = (blocks) =>
  blocks
    .map((b) => b.text || b.items?.join('\n') || '')
    .filter(Boolean)
    .join('\n');
