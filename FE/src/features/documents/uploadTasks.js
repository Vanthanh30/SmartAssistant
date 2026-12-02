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
export async function startUploads({ files, courseId, userId, csrfToken, client }) {
  const pending = files.map(file => ({ id: crypto.randomUUID(), file, fileName: file.name,
    sizeBytes: file.size, courseId: String(courseId), userId, status: 'waiting', percent: 0 }));
  tasks = [...tasks, ...pending.map(({ file: _file, ...task }) => task)];
  emit();
  let next = 0;
  const uploadNext = async () => {
    while (next < pending.length) {
      const task = pending[next++];
      updateUploadTask(task.id, { status: 'uploading' });
      try {
        await uploadPdf(courseId, task.file, csrfToken, ({ loaded, total }) => {
          updateUploadTask(task.id, { percent: Math.min(100, Math.round(100 * loaded / total)) });
        });
        // Accepted documents are tracked by the document list and its processing poll.
        dismissUploadTask(task.id);
        void client.invalidateQueries({ queryKey: ['documents'] });
        void client.invalidateQueries({ queryKey: ['courses'] });
      } catch (error) {
        updateUploadTask(task.id, { status: 'upload-failed', error: error.message });
      }
    }
  };
  // Bound transfers to avoid saturating the connection and upload memory.
  await Promise.all([uploadNext(), uploadNext()]);
}
