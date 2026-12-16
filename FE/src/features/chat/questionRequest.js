export function questionRequest(attempt) {
  const body = {
    cau_hoi: attempt.cau_hoi,
    requestId: attempt.requestId,
    answerMode: attempt.answerMode || "auto",
  };
  if (attempt.danh_sach_ma_tai_lieu !== null && attempt.danh_sach_ma_tai_lieu !== undefined) {
    if (
      !Array.isArray(attempt.danh_sach_ma_tai_lieu) ||
      !attempt.danh_sach_ma_tai_lieu.length ||
      attempt.danh_sach_ma_tai_lieu.length > 50 ||
      new Set(attempt.danh_sach_ma_tai_lieu).size !== attempt.danh_sach_ma_tai_lieu.length ||
      attempt.danh_sach_ma_tai_lieu.some(
        (id) => typeof id !== "string" || !/^[1-9][0-9]{0,19}$/.test(id),
      )
    )
      throw new Error("Vui lòng chọn từ 1 đến 50 tài liệu sẵn sàng.");
    body.danh_sach_ma_tai_lieu = [...attempt.danh_sach_ma_tai_lieu];
  }
  if (attempt.ma_buoi_hoc) body.ma_buoi_hoc = attempt.ma_buoi_hoc;
  if (attempt.pageScope) body.pageScope = { ...attempt.pageScope };
  if (attempt.ma_luot_hoi_dap_tham_chieu) {
    body.ma_luot_hoi_dap_tham_chieu = attempt.ma_luot_hoi_dap_tham_chieu;
    body.followupAction = attempt.followupAction;
  }
  return body;
}
