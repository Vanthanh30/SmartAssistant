// [SQL code, old SQL value]. API aliases keep their existing spelling.
export const statusDefinitions = {
  active: ['HOAT_DONG', 'hoạt động'],
  blocked: ['BI_KHOA', 'bị khóa'],
  uploaded: ['DA_TAI_LEN', 'đã tải lên'],
  processing: ['DANG_XU_LY', 'đang xử lý'],
  ready: ['SAN_SANG', 'sẵn sàng'],
  failed: ['THAT_BAI', 'thất bại'],
  deleting: ['DANG_XOA', 'đang xóa'],
  deleted: ['DA_XOA', 'đã xóa'],
  unsupported: ['KHONG_HO_TRO', 'không hỗ trợ'],
  answered: ['DA_TRA_LOI', 'đã trả lời'],
  insufficient_context: ['KHONG_DU_NGU_CANH', 'không đủ ngữ cảnh'],
  'đang tạo': ['DANG_TAO', 'đang tạo'],
  archived: ['DA_LUU_TRU', 'đã lưu trữ'],
  in_progress: ['DANG_LAM', 'đang làm'],
  completed: ['HOAN_THANH', 'hoàn thành'],
  planned: ['DA_LEN_LICH', 'đã lên lịch'],
  cancelled: ['DA_HUY', 'đã hủy'],
  confirmed: ['DA_XAC_NHAN', 'đã xác nhận'],
  'chưa kết nối': ['CHUA_KET_NOI', 'chưa kết nối'],
  connected: ['DA_KET_NOI', 'đã kết nối'],
  disconnected: ['DA_NGAT_KET_NOI', 'đã ngắt kết nối'],
  reconnect_required: ['CAN_KET_NOI_LAI', 'cần kết nối lại'],
};
export const statusCodes = Object.fromEntries(
  Object.entries(statusDefinitions).map(([api, [code]]) => [api, code]),
);
export const legacyStatusApi = Object.fromEntries(
  Object.entries(statusDefinitions).map(([api, [, legacy]]) => [legacy, api]),
);

// Only trang_thai columns migrate. Roles, verification results and content stay unchanged.
export const statusTables = [
  {
    table: 'nguoi_dung',
    primary: 'ma_nguoi_dung',
    type: 'ENUM',
    default: 'active',
    states: ['active', 'blocked'],
  },
  {
    table: 'tai_lieu',
    primary: 'ma_tai_lieu',
    type: 'VARCHAR(30)',
    default: 'uploaded',
    check: 'kiem_tra_tai_lieu_1',
    states: ['uploaded', 'processing', 'ready', 'failed', 'deleting', 'deleted', 'unsupported'],
  },
  {
    table: 'luot_hoi_dap',
    primary: 'ma_luot_hoi_dap',
    type: 'VARCHAR(30)',
    default: 'processing',
    check: 'kiem_tra_luot_hoi_dap_1',
    states: ['processing', 'answered', 'insufficient_context', 'failed'],
  },
  {
    table: 'bai_on_tap',
    primary: 'ma_bai_on_tap',
    type: 'VARCHAR(20)',
    default: 'ready',
    check: 'kiem_tra_bai_on_tap_1',
    states: ['đang tạo', 'ready', 'failed', 'archived'],
  },
  {
    table: 'lan_lam_bai',
    primary: 'ma_lan_lam_bai',
    type: 'VARCHAR(20)',
    default: 'in_progress',
    check: 'kiem_tra_lan_lam_bai_1',
    states: ['in_progress', 'completed'],
  },
  {
    table: 'ke_hoach_hoc',
    primary: 'ma_ke_hoach',
    type: 'VARCHAR(20)',
    default: 'confirmed',
    check: 'kiem_tra_ke_hoach_hoc_2',
    states: ['confirmed', 'completed', 'cancelled'],
  },
  {
    table: 'buoi_hoc',
    primary: 'ma_buoi_hoc',
    type: 'VARCHAR(20)',
    default: 'planned',
    check: 'kiem_tra_buoi_hoc_2',
    states: ['planned', 'completed', 'cancelled'],
  },
  {
    table: 'ket_noi_google',
    primary: 'ma_nguoi_dung',
    type: 'VARCHAR(20)',
    default: 'chưa kết nối',
    check: 'kiem_tra_ket_noi_google_1',
    states: ['chưa kết nối', 'connected', 'disconnected', 'reconnect_required'],
  },
];
