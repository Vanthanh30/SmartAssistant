import { api } from '../../lib/api.js';
export const listSets = (ma_mon_hoc, page, signal) =>
  api(`/courses/${ma_mon_hoc}/learning-sets?page=${page}`, { signal, envelope: true });
export const createSet = (ma_mon_hoc, body, csrfToken) =>
  api(`/courses/${ma_mon_hoc}/learning-sets`, { method: 'POST', body, csrfToken, timeoutMs: ['text', 'mixed'].includes(body.quizAnswerMode) ? 360000 : 180000 });
export const getLearningPolicy = (ma_mon_hoc, signal) =>
  api(`/courses/${ma_mon_hoc}/learning-policy`, { signal });
export async function listStudyDocuments(ma_mon_hoc, signal) {
  const readPage = (page) =>
    api(`/courses/${ma_mon_hoc}/documents?page=${page}&pageSize=100`, { signal, envelope: true });
  const first = await readPage(1);
  const pages = [first];
  for (let page = 2; (page - 1) * first.meta.pageSize < first.meta.total; page++)
    pages.push(await readPage(page));
  return [...new Map(pages.flatMap((page) => page.data).map((doc) => [doc.ma_tai_lieu, doc])).values()];
}
export const getStudyOutline = (ma_mon_hoc, danh_sach_ma_tai_lieu, csrfToken, signal, timeoutMs) =>
  api(`/courses/${ma_mon_hoc}/learning-outline`, {
    method: 'POST',
    body: { danh_sach_ma_tai_lieu },
    csrfToken,
    signal,
    timeoutMs,
  });
export const getSet = (id, signal) => api(`/learning-sets/${id}`, { signal });
export const deleteSet = (id, csrfToken) =>
  api(`/learning-sets/${id}`, { method: 'DELETE', csrfToken });
export const listAttempts = (id, signal) => api(`/learning-sets/${id}/attempts`, { signal });
export const startAttempt = (id, requestId, csrfToken) =>
  api(`/learning-sets/${id}/attempts`, { method: 'POST', body: { requestId }, csrfToken });
export const getAttempt = (id, signal) => api(`/learning-attempts/${id}`, { signal });
export const submitAttempt = (id, answers, csrfToken) =>
  api(`/learning-attempts/${id}/submit`, { method: 'POST', body: { answers }, csrfToken, timeoutMs: 210000 });
