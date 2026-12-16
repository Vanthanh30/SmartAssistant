export const isProcessing = document => ['processing','queued','extracting','chunking','embedding','indexing'].includes(document.trang_thai) || (document.trang_thai === 'deleting' && !document.deletionRetryable);
export function pollInterval(query) {
  if (query.state.error) return false;
  const data = query.state.data;
  const active = Array.isArray(data?.data) ? data.data.some(isProcessing) : data && isProcessing(data);
  return active ? Math.min(15000, 2000 * 2 ** Math.min(3, Math.floor(query.state.dataUpdateCount / 4))) : false;
}
export const fromProcessingStage = stage => ({
  'trích xuất': 'Đang đọc nội dung PDF',
  'lưu tài liệu': 'Đang lưu bản PDF',
  'chia đoạn': 'Đang tổ chức nội dung',
  'tạo biểu diễn': 'Đang chuẩn bị dữ liệu hỏi đáp',
  'lập chỉ mục': 'Đang hoàn tất dữ liệu tìm kiếm',
}[stage] || 'Đang xử lý tài liệu');
