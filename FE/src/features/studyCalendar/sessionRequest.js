// Existing sessions created before request UUIDs were stored can still be
// edited. A patch uses the session ID/version; its request UUID is not its ID.
export const toSession = (value) => ({
  requestId: value.requestId || crypto.randomUUID(),
  ma_mon_hoc: value.ma_mon_hoc || null,
  tieu_de: value.tieu_de,
  noi_dung_can_hoc: value.noi_dung_can_hoc || "",
  bat_dau_luc: new Date(value.bat_dau_luc).toISOString(),
  ket_thuc_luc: new Date(value.ket_thuc_luc).toISOString(),
  nhac_truoc_phut: value.nhac_truoc_phut,
  googleSync: !!value.googleSync,
  ...(value.lesson ? { lesson: value.lesson } : {}),
  ...(value.ma_tai_lieu
    ? {
        ma_tai_lieu: value.ma_tai_lieu,
        trang_bat_dau: value.trang_bat_dau,
        trang_ket_thuc: value.trang_ket_thuc,
      }
    : {}),
});
