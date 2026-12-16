// Read older JSON metadata without changing stored records or the public API.
// New requests and responses use the Vietnamese names directly.
const storedAliases = {
  chunkOrder: 'thu_tu_doan',
  documentSha256: 'ma_bam_tap_tin',
  document_sha256: 'ma_bam_tap_tin',
  vectorId: 'ma_vec_to',
  messageId: 'ma_luot_hoi_dap',
  memory: 'muc_do_ghi_nho',
  choices: 'phuong_an',
  explanation: 'giai_thich',
  correctIndex: 'chi_so_dap_an',
  excerpt: 'noi_dung_ngu_canh',
  verification: 'ket_qua_kiem_chung',
  choice: 'tra_loi_nguoi_dung',
  fullName: 'ho_ten',
  full_name: 'ho_ten',
  currentPassword: 'mat_khau_hien_tai',
  newPassword: 'mat_khau_moi',
  confirmPassword: 'xac_nhan_mat_khau',
  courseId: 'ma_mon_hoc',
  courseName: 'ten_mon_hoc',
  userId: 'ma_nguoi_dung',
  ownerId: 'ma_nguoi_dung',
  documentId: 'ma_tai_lieu',
  documentIds: 'danh_sach_ma_tai_lieu',
  chunkId: 'ma_doan_tai_lieu',
  conversationId: 'ma_hoi_thoai',
  turnId: 'ma_luot_hoi_dap',
  referenceTurnId: 'ma_luot_hoi_dap_tham_chieu',
  setId: 'ma_bai_on_tap',
  itemId: 'ma_cau_hoi',
  questionId: 'ma_cau_hoi',
  attemptId: 'ma_lan_lam_bai',
  planId: 'ma_ke_hoach',
  sessionId: 'ma_buoi_hoc',
  fileName: 'ten_tai_lieu',
  pageCount: 'so_trang',
  pageFrom: 'trang_bat_dau',
  pageTo: 'trang_ket_thuc',
  createdAt: 'ngay_tao',
  created_at: 'ngay_tao',
  updatedAt: 'ngay_cap_nhat',
  updated_at: 'ngay_cap_nhat',
  startedAt: 'bat_dau_luc',
  completedAt: 'hoan_thanh_luc',
  askedAt: 'thoi_diem_hoi',
  answeredAt: 'thoi_diem_tra_loi',
  reminderMinutes: 'nhac_truoc_phut',
  googleSub: 'dinh_danh_google',
  googleEmail: 'email_google',
  ciphertext: 'refresh_token_ma_hoa',
  connectionStatus: 'trang_thai',
  eventId: 'dinh_danh_su_kien_google',
  googleEventId: 'dinh_danh_su_kien_google',
  avatarUrl: 'duong_dan_anh_dai_dien',
  avatar_key: 'anh_dai_dien',
  avatarStorageStatus: 'trang_thai_luu_anh',
  avatar_storage_status: 'trang_thai_luu_anh',
  source_count: 'so_nguon',
  sourceCount: 'so_nguon',
  ready_count: 'so_tai_lieu_san_sang',
  readyDocumentCount: 'so_tai_lieu_san_sang',
  completed_attempts: 'so_lan_hoan_thanh',
  completedAttempts: 'so_lan_hoan_thanh',
  first_score: 'diem_lan_dau',
  firstScore: 'diem_lan_dau',
  latest_score: 'diem_gan_nhat',
  latestScore: 'diem_gan_nhat',
  best_score: 'diem_cao_nhat',
  bestScore: 'diem_cao_nhat',
  itemCount: 'so_cau_hoi',
  retention_score: 'diem_ghi_nho',
  current_status: 'trang_thai_tai_lieu_hien_tai',
  current_document_hash: 'ma_bam_tap_tin_hien_tai',
  current_content: 'noi_dung_hien_tai',
  current_position: 'vi_tri_tren_trang_hien_tai',
  owner_status: 'trang_thai_nguoi_dung',
  document_ids: 'danh_sach_ma_tai_lieu',
};

export function normalizeStoredFields(value) {
  if (Array.isArray(value)) return value.map(normalizeStoredFields);
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype)
    return value;
  const aliases = { ...storedAliases };
  if (Object.hasOwn(value, 'ma_doan_tai_lieu') || Object.hasOwn(value, 'chunkId'))
    aliases.content = 'noi_dung';
  if (typeof value.start === 'string' && typeof value.end === 'string') {
    Object.assign(aliases, {
      start: 'bat_dau_luc',
      end: 'ket_thuc_luc',
      id: 'ma_buoi_hoc',
      status: 'trang_thai',
      title: 'tieu_de',
      goal: 'noi_dung_can_hoc',
    });
  }
  if (Object.hasOwn(value, 'key') && Object.hasOwn(value, 'generation'))
    aliases.status = 'trang_thai';
  if (value.session && value.kind) aliases.title = 'tieu_de';
  if (['quiz', 'flashcards', 'trắc nghiệm', 'thẻ ghi nhớ'].includes(value.kind))
    Object.assign(aliases, { kind: 'loai_bai', title: 'ten_bai_on_tap' });
  if (Object.hasOwn(value, 'prompt'))
    Object.assign(aliases, { prompt: 'noi_dung_cau_hoi', answer: 'dap_an' });
  else if (Object.hasOwn(value, 'blocks'))
    Object.assign(aliases, { answer: 'noi_dung_tra_loi', status: 'trang_thai' });
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !aliases[key] || !Object.hasOwn(value, aliases[key]))
      .map(([key, item]) => [aliases[key] || key, normalizeStoredFields(item)]),
  );
}
