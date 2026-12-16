import { api } from '../../lib/api.js';
export const listDocuments = (ma_mon_hoc, page, signal) => api(`/courses/${ma_mon_hoc}/documents?page=${page}&pageSize=20`, { signal, envelope: true });
export const getDocument = (id, signal) => api(`/documents/${id}`, { signal });
export function uploadPdf(ma_mon_hoc, file, csrfToken, onUploadProgress) {
  const body = new FormData(); body.append('file', file);
  return api(`/courses/${ma_mon_hoc}/documents`, { method: 'POST', body, csrfToken, timeoutMs: 150000, onUploadProgress });
}
export const pdfContent = (id, signal) => api(`/documents/${id}/content`, { raw: true, signal, timeoutMs: 150000 });
export const deleteDocument = (id, csrfToken) => api(`/documents/${id}`, { method: 'DELETE', csrfToken });
