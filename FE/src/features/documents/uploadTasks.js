import { useSyncExternalStore } from 'react';
import { uploadPdf } from './api.js';

let tasks = [];
const listeners = new Set();
const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
const snapshot = () => tasks;
const emit = () => listeners.forEach(listener => listener());
export const useUploadTasks = () => useSyncExternalStore(subscribe, snapshot, snapshot);
export function updateUploadTask(id, changes) {
  tasks = tasks.map(task => task.id === id ? { ...task, ...changes } : task);
  emit();
}
export function dismissUploadTask(id) {
  tasks = tasks.filter(task => task.id !== id);
  emit();
}
export async function startUploads({ files, ma_mon_hoc, ma_nguoi_dung, csrfToken, client }) {
  const pending = files.map(file => ({ id: crypto.randomUUID(), file, ten_tai_lieu: file.name,
    sizeBytes: file.size, ma_mon_hoc: String(ma_mon_hoc), ma_nguoi_dung, trang_thai: 'waiting', percent: 0 }));
  tasks = [...tasks, ...pending.map(({ file: _file, ...task }) => task)];
  emit();
  let next = 0;
  const uploadNext = async () => {
    while (next < pending.length) {
      const task = pending[next++];
      updateUploadTask(task.id, { trang_thai: 'uploading' });
      try {
        await uploadPdf(ma_mon_hoc, task.file, csrfToken, ({ loaded, total }) => {
          updateUploadTask(task.id, { percent: Math.min(100, Math.round(100 * loaded / total)) });
        });
        // Accepted documents are tracked by the document list and its processing poll.
        dismissUploadTask(task.id);
        void client.invalidateQueries({ queryKey: ['documents'] });
        void client.invalidateQueries({ queryKey: ['courses'] });
      } catch (error) {
        updateUploadTask(task.id, { trang_thai: 'upload-failed', error: error.message });
      }
    }
  };
  // Bound transfers to avoid saturating the connection and upload muc_do_ghi_nho.
  await Promise.all([uploadNext(), uploadNext()]);
}
