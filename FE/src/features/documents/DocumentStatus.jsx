import { fromProcessingStage } from './status.js';

const names = { uploaded:'Đã tải · Chờ xử lý',processing:'Đang xử lý', queued: 'Đang chờ xử lý', extracting: 'Đang trích xuất', chunking: 'Đang chia đoạn', embedding: 'Đang tạo embedding', indexing: 'Đang lập chỉ mục', ready: 'Sẵn sàng', failed: 'Xử lý thất bại', unsupported: 'Không hỗ trợ', deleting: 'Đang xóa', deleted: 'Đã xóa' };
export function DocumentStatus({ document }) {
  const name = document.trang_thai === 'extracting' && document.extractionCompleted ? 'Đã trích xuất · Chờ bước tiếp theo' : document.trang_thai === 'processing' && document.processingStage ? fromProcessingStage(document.processingStage) : names[document.trang_thai] ?? document.trang_thai;
  return <span className={`document-status document-status-${document.trang_thai}`}>{name}</span>;
}
