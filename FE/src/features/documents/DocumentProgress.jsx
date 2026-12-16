import { DocumentStatus } from './DocumentStatus.jsx';
import { isProcessing } from './status.js';

export function DocumentProgress({ document }) {
  const active = isProcessing(document);
  return <div className="document-progress">
    <DocumentStatus document={document} />
    {active && <>
      <progress aria-label={`Tiến trình xử lý ${document.ten_tai_lieu}`} />
      <small>{document.trang_thai === 'queued'
        ? 'Đã nhận file. Hệ thống sẽ tự xử lý, bạn có thể đọc PDF trước.'
        : 'Bạn có thể tiếp tục học hoặc chuyển trang trong lúc chờ.'}</small>
    </>}
  </div>;
}
