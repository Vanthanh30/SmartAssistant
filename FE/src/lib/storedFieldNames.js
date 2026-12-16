// Migrate browser data saved before the Vietnamese API field contract.
// Requests and current application state use the canonical names directly.
export function normalizeStoredFields(value) {
  if (Array.isArray(value)) return value.map(normalizeStoredFields);
  if (!value || typeof value !== 'object') return value;
  const aliases = { courseId: 'ma_mon_hoc', userId: 'ma_nguoi_dung',
    documentId: 'ma_tai_lieu', documentIds: 'danh_sach_ma_tai_lieu',
    sessionId: 'ma_buoi_hoc', setId: 'ma_bai_on_tap', itemId: 'ma_cau_hoi',
    pageFrom: 'trang_bat_dau', pageTo: 'trang_ket_thuc',
    reminderMinutes: 'nhac_truoc_phut', choice: 'tra_loi_nguoi_dung', memory: 'muc_do_ghi_nho' };
  if (typeof value.start === 'string' && typeof value.end === 'string')
    Object.assign(aliases, { id: 'ma_buoi_hoc', title: 'tieu_de', goal: 'noi_dung_can_hoc',
      start: 'bat_dau_luc', end: 'ket_thuc_luc', status: 'trang_thai' });
  if (value.session && value.kind) aliases.title = 'tieu_de';
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !aliases[key] || !Object.hasOwn(value, aliases[key]))
    .map(([key, item]) => [aliases[key] || key, normalizeStoredFields(item)]));
}
