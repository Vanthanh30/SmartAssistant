import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth.js';
import { Modal } from '../../components/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { deleteDocument } from './api.js';
import { Trash2 } from 'lucide-react';
export function DeleteDocumentDialog({ document, ma_mon_hoc, onAccepted, removeDocument = deleteDocument, queryScope = 'student', compact = false }) {
  const { data: auth } = useAuth(); const client = useQueryClient();
  const [open, setOpen] = useState(false); const locked = useRef(false);
  const mutation = useMutation({ retry: false, mutationFn: () => removeDocument(document.ma_tai_lieu, auth.csrfToken),
    onSuccess: async result => {
      setOpen(false);
      if(queryScope==='admin'){
        client.setQueryData(['admin','documents','detail',auth.user.ma_nguoi_dung,document.ma_tai_lieu],{...document,trang_thai:result.trang_thai,errorMessage:null,deletionRetryable:false});
        onAccepted(document.ma_tai_lieu,result.trang_thai);
        await Promise.all([client.invalidateQueries({queryKey:['admin','documents','list',auth.user.ma_nguoi_dung]}),client.invalidateQueries({queryKey:['admin','documents','detail',auth.user.ma_nguoi_dung,document.ma_tai_lieu]})]);
        return;
      }
      client.setQueryData(['documents','detail',auth.user.ma_nguoi_dung,document.ma_tai_lieu], { ...document, trang_thai: result.trang_thai, errorMessage: null, deletionRetryable: false });
      onAccepted(document.ma_tai_lieu, result.trang_thai);
      client.setQueriesData({ queryKey: ['documents','list',auth.user.ma_nguoi_dung,ma_mon_hoc] }, previous => previous ? { ...previous,
        data: previous.data.map(row => row.ma_tai_lieu === document.ma_tai_lieu ? { ...row, trang_thai: result.trang_thai, errorMessage: null, deletionRetryable: false } : row) } : previous);
      await Promise.all([client.invalidateQueries({ queryKey: ['documents','list',auth.user.ma_nguoi_dung,ma_mon_hoc] }),
        client.invalidateQueries({ queryKey: ['documents','detail',auth.user.ma_nguoi_dung,document.ma_tai_lieu] }), client.invalidateQueries({ queryKey: ['courses'] })]);
    }, onSettled: () => { locked.current = false; } });
  const changeOpen = next => { if (locked.current) return; setOpen(next); mutation.reset(); };
  const submit = () => { if (locked.current) return; locked.current = true; mutation.mutate(); };
  if (document.trang_thai === 'deleted') return null;
  const label = document.deletionRetryable ? 'Thử xóa lại' : document.trang_thai === 'deleting' ? 'Đang xóa…' : 'Xóa PDF';
  return <><Button className={compact ? 'document-delete-icon' : undefined} aria-label={compact ? `${label}: ${document.ten_tai_lieu}` : undefined} title={compact ? label : undefined} disabled={document.trang_thai === 'deleting' && !document.deletionRetryable} onClick={() => changeOpen(true)}>
    {compact ? <Trash2 size={16} aria-hidden="true"/> : label}</Button>
    <Modal open={open} onOpenChange={changeOpen} title={document.deletionRetryable ? 'Tiếp tục xóa tài liệu' : 'Xóa tài liệu PDF'}
      description={`Tài liệu: ${document.ten_tai_lieu}`}>
      <p>Tài liệu này sẽ không thể mở hoặc dùng làm nguồn ngay khi yêu cầu xóa được tiếp nhận. File và nội dung đã xử lý sẽ được xóa; các tài liệu khác trong môn học được giữ lại.</p>
      <p>Lịch sử hỏi đáp giữ trích đoạn đã lưu, nhưng không còn mở được nguồn PDF này.</p>
      {mutation.isError && <p role="alert" className="field-error">{mutation.error.message}</p>}
      <div className="actions"><Button disabled={mutation.isPending} onClick={() => changeOpen(false)}>Hủy</Button>
        <Button disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? 'Đang gửi…' : 'Xác nhận xóa'}</Button></div>
    </Modal></>;
}
