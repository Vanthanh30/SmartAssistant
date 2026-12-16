import { FileText, X } from 'lucide-react';
import { useAuth } from '../auth/useAuth.js';
import { dismissUploadTask, useUploadTasks } from './uploadTasks.js';

export function UploadQueue({ ma_mon_hoc }) {
  const { data: auth } = useAuth();
  const tasks = useUploadTasks().filter(task => task.ma_nguoi_dung === auth?.user.ma_nguoi_dung && task.ma_mon_hoc === String(ma_mon_hoc));
  if (!tasks.length) return null;

  return <ul className="document-list" aria-label="Tài liệu đang tải lên">
    {tasks.map(task => <li key={task.id} className="document-card">
      <span className="document-file-icon"><FileText size={19} aria-hidden="true" /></span>
      <div className="document-row-body">
        <strong className="upload-queue-name" title={task.ten_tai_lieu}>{task.ten_tai_lieu}</strong>
        <p className="document-file-size">{(task.sizeBytes / 1024 ** 2).toFixed(2)} MB</p>
        {task.trang_thai === 'upload-failed'
          ? <p role="alert" className="field-error">{task.error}</p>
          : <div className="document-progress">
            <small role="status">{task.trang_thai === 'waiting' ? 'Đang chờ tải lên' : `Đang tải lên · ${task.percent}%`}</small>
            <progress max="100" value={task.percent} aria-label={`Tiến trình tải ${task.ten_tai_lieu}`} />
          </div>}
      </div>
      {task.trang_thai === 'upload-failed' && <button type="button" className="upload-queue-dismiss" aria-label={`Ẩn ${task.ten_tai_lieu}`} onClick={() => dismissUploadTask(task.id)}><X size={16} aria-hidden="true" /></button>}
    </li>)}
  </ul>;
}
