import { api } from '../../lib/api.js';
import { useState, useEffect, lazy, Suspense } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth.js';
import { listDocuments, getDocument } from './api.js';
import { isDocumentSelected, toggleDocumentSelection } from './documentSelection.js';
import { DocumentStatus } from './DocumentStatus.jsx';
import { DocumentProgress } from './DocumentProgress.jsx';
import { pollInterval } from './status.js';
import { UploadDialog } from './UploadDialog.jsx';
import { UploadQueue } from './UploadQueue.jsx';
import { DeleteDocumentDialog } from './DeleteDocumentDialog.jsx';
const PdfViewer = lazy(() => import('./PdfViewer.jsx').then(module => ({ default: module.PdfViewer })));
import { StatusPanel } from '../../components/StatusPanel.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Modal } from '../../components/Modal.jsx';
import { Files, FileText } from 'lucide-react';
export function DocumentsPanel({ ma_mon_hoc, danh_sach_ma_tai_lieu = null, onScopeChange, scopeDisabled = false, uploadOpen, onUploadOpenChange }) {
  const { data: auth } = useAuth();
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [notice, setNotice] = useState('');
  const documents = useQuery({ queryKey: ['documents', 'list', auth.user.ma_nguoi_dung, ma_mon_hoc, page], queryFn: ({ signal }) => listDocuments(ma_mon_hoc, page, signal), retry: false, refetchInterval: pollInterval });
  const readySelection = useQuery({
    queryKey: ['documents', 'ready-selection', auth.user.ma_nguoi_dung, ma_mon_hoc], enabled: !!onScopeChange, retry: false, queryFn: async ({ signal }) => {
      const ready = []; let total = 0;
      for (let current = 1; current === 1 || (current - 1) * 100 < total; current++) {
        const result = await api(`/courses/${ma_mon_hoc}/documents?page=${current}&pageSize=100`, { signal, envelope: true });
        total = result.meta.total;
        ready.push(...result.data.filter(document => document.trang_thai === 'ready').map(document => document.ma_tai_lieu));
      }
      return [...new Set(ready)];
    }
  });
  const selected = useQuery({ queryKey: ['documents', 'detail', auth.user.ma_nguoi_dung, selectedId], enabled: Boolean(selectedId), queryFn: ({ signal }) => getDocument(selectedId, signal), retry: false, refetchInterval: pollInterval });
  const process = useMutation({ mutationFn: async ids => { const list = Array.isArray(ids) ? ids : [ids]; for (const docId of list) { await api(`/documents/${docId}/process`, { method: 'POST', body: {}, csrfToken: auth.csrfToken, timeoutMs: 15000 }); client.invalidateQueries({ queryKey: ['documents'] }); } }, onSettled: () => client.invalidateQueries({ queryKey: ['documents'] }) });
  const readyIds = documents.data?.data.filter(document => document.trang_thai === 'ready').map(document => document.ma_tai_lieu).join(',');
  useEffect(() => {
    if (readyIds !== undefined) void client.invalidateQueries({ queryKey: ['courses'] });
    if (readyIds !== undefined) void client.invalidateQueries({ queryKey: ['documents', 'ready-selection', auth.user.ma_nguoi_dung, ma_mon_hoc] });
    if (selected.data?.trang_thai === 'deleted') void client.invalidateQueries({ queryKey: ['documents', 'list', auth.user.ma_nguoi_dung, ma_mon_hoc] });
  }, [readyIds, selected.data?.trang_thai, client, auth.user.ma_nguoi_dung, ma_mon_hoc]);
  const deleting = (id, status) => { if (danh_sach_ma_tai_lieu?.includes(id)) { const next = danh_sach_ma_tai_lieu.filter(value => value !== id); onScopeChange?.(next); } setSelectedId(id); setNotice(status === 'deleted' ? 'Tài liệu đã được xóa.' : 'Đã tiếp nhận yêu cầu. Tài liệu đang được xóa; theo dõi kết quả bên dưới.'); };
  const queued = () => { setPage(1); setNotice('Theo dõi tiến trình ngay trong danh sách tài liệu bên dưới. Bạn có thể tiếp tục học trong lúc chờ.'); };
  return <section className="documents-panel compact-source-panel"><div className="page-heading documents-heading"><h2 className="panel-title"><Files size={22} aria-hidden="true" />Nguồn tài liệu{documents.data && <span className="document-count">{documents.data.meta.total}</span>}</h2><UploadDialog ma_mon_hoc={ma_mon_hoc} limits={documents.data?.meta.limits} onQueued={queued} open={uploadOpen} onOpenChange={onUploadOpenChange} /></div>
    {onScopeChange && <p className="hint" role="status">{danh_sach_ma_tai_lieu === null ? 'Đang chọn tất cả tài liệu sẵn sàng' : danh_sach_ma_tai_lieu.length ? `Đang hỏi ${danh_sach_ma_tai_lieu.length} tài liệu đã chọn` : 'Chưa chọn tài liệu để hỏi đáp'}</p>}
    {onScopeChange && <label className="document-select-all"><input type="checkbox" aria-label="Chọn tất cả tài liệu sẵn sàng" checked={danh_sach_ma_tai_lieu === null || (!!readySelection.data?.length && readySelection.data.every(id => danh_sach_ma_tai_lieu.includes(id)))} ref={node => { if (node) node.indeterminate = danh_sach_ma_tai_lieu !== null && danh_sach_ma_tai_lieu.length > 0 && !readySelection.data?.every(id => danh_sach_ma_tai_lieu.includes(id)); }} disabled={scopeDisabled || readySelection.isPending || readySelection.isError} onChange={e => onScopeChange(e.target.checked ? null : [])} />Chọn tất cả</label>}
    {onScopeChange && readySelection.isError && <p role="alert">{readySelection.error.message} <Button onClick={() => readySelection.refetch()}>Thử lại</Button></p>}
    {process.isPending && <p role="status">Đang gửi yêu cầu xử lý…</p>}{process.isError && <p role="alert" className="field-error">{process.error.message}</p>}
    {notice && <p role="status" className="success-text">{selected.data?.trang_thai === 'deleted' ? 'Tài liệu đã được xóa.' : notice}</p>}
    <UploadQueue ma_mon_hoc={ma_mon_hoc} />
    {documents.isPending ? <StatusPanel title="Đang tải tài liệu…" /> : documents.isError ? <StatusPanel title="Không thể tải tài liệu" retry={() => documents.refetch()}><p>{documents.error.message}</p></StatusPanel> : <>
      {!documents.data.data.length ? <p className="document-empty"><FileText size={28} aria-hidden="true" />Chưa có tài liệu. Chọn Tải PDF để thêm nguồn văn bản.</p> : <ul className="document-list" aria-label="Danh sách tài liệu">{documents.data.data.map(document => <li className={`document-card${selectedId === document.ma_tai_lieu ? ' document-card--selected' : ''}`} key={document.ma_tai_lieu}>
        <span className="document-file-icon">{onScopeChange ? <input className="document-scope-checkbox" type="checkbox" aria-label={`Hỏi tài liệu ${document.ten_tai_lieu}`} checked={isDocumentSelected(danh_sach_ma_tai_lieu, document)} disabled={scopeDisabled || (danh_sach_ma_tai_lieu === null && (readySelection.isPending || readySelection.isError)) || document.trang_thai !== 'ready' || (!danh_sach_ma_tai_lieu?.includes(document.ma_tai_lieu) && (danh_sach_ma_tai_lieu?.length || 0) >= 50)} onChange={e => { onScopeChange(toggleDocumentSelection(danh_sach_ma_tai_lieu, readySelection.data || [], document.ma_tai_lieu, e.target.checked)); }} /> : <FileText size={19} aria-hidden="true" />}</span>
        <div className="document-row-body"><button type="button" className="document-name-button" title={document.ten_tai_lieu} aria-label={`Mở tài liệu ${document.ten_tai_lieu}`} onClick={() => setSelectedId(document.ma_tai_lieu)}>{document.ten_tai_lieu}</button>
          <p className="document-file-size">{(document.sizeBytes / 1024 ** 2).toFixed(2)} MB{document.so_trang ? ` · ${document.so_trang} trang` : ''}</p>
          <DocumentProgress document={document} />
          {document.errorMessage && <p className="field-error">{document.errorMessage}</p>}
          {document.processRetryable && <Button disabled={process.isPending} onClick={() => process.mutate(document.ma_tai_lieu)}>{document.trang_thai === 'uploaded' ? 'Tiếp tục xử lý' : 'Thử xử lý lại'}</Button>}
        </div>
        <DeleteDocumentDialog compact document={document} ma_mon_hoc={ma_mon_hoc} onAccepted={deleting} />
      </li>)}</ul>}
      {(documents.data.meta.total > 20 || page > 1) && <nav className="pagination" aria-label="Phân trang tài liệu"><Button disabled={page === 1} onClick={() => setPage(value => value - 1)}>Trang trước</Button><span>Trang {page}</span><Button disabled={page * 20 >= documents.data.meta.total} onClick={() => setPage(value => value + 1)}>Trang sau</Button></nav>}
    </>}
    {selectedId && <Modal open onOpenChange={open => { if (!open) setSelectedId(null); }} title="Xem tài liệu" description={selected.data?.ten_tai_lieu || 'Chi tiết tài liệu PDF'} className="document-preview-modal"><Button onClick={() => setSelectedId(null)}>Đóng</Button>
      {selected.isPending ? <p role="status">Đang tải trạng thái…</p> : selected.isError ? <StatusPanel title="Không thể mở nguồn" retry={() => selected.refetch()}><p>{selected.error.message}</p></StatusPanel> : <><DocumentStatus document={selected.data} />
        {selected.data.errorMessage && <p role="alert" className="field-error">{selected.data.errorMessage}</p>}{selected.data.deletionRetryable && <DeleteDocumentDialog document={selected.data} ma_mon_hoc={ma_mon_hoc} onAccepted={deleting} />}
        {selected.data.previewAvailable ? <Suspense fallback={<p role="status">Đang tải viewer…</p>}><PdfViewer key={selectedId} document={selected.data} compact /></Suspense> : <p>{selected.data.trang_thai === 'deleted' ? 'Tài liệu đã được xóa.' : selected.data.trang_thai === 'deleting' ? 'Tài liệu đang được xóa và không thể mở.' : 'PDF chưa thể mở. Theo dõi trạng thái xử lý hoặc tải lại file hợp lệ nếu có lỗi.'}</p>}</>}
    </Modal>}
  </section>;
}
