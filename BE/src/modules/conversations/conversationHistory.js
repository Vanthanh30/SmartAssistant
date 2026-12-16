import { text } from './mapper.js';
import { normalizeStoredFields } from '../../shared/storedFieldNames.js';

const parse = (value) => {
  try {
    return normalizeStoredFields(typeof value === 'string' ? JSON.parse(value) : value);
  } catch {
    return null;
  }
};
const documentSet = (value) =>
  Array.isArray(value) ? [...new Set(value.map(String))].sort() : null;
const pageKey = (scope) =>
  scope
    ? JSON.stringify([String(scope.ma_tai_lieu), scope.trang_bat_dau, scope.trang_ket_thuc])
    : null;

// Conversation ownership is checked by the caller. A topic is reusable only in
// the current document/lesson scope; previous replies remain context, not proof.
export function conversationHistory(
  rows,
  { danh_sach_ma_tai_lieu, ma_buoi_hoc, lessonScopeHash, pageScope, answerMode = 'auto' } = {},
) {
  const selected = documentSet(danh_sach_ma_tai_lieu);
  const compatible = [];
  for (const row of rows) {
    const metadata = parse(row.noi_dung_tra_loi)?.metadata || {};
    const prior = documentSet(parse(row.danh_sach_ma_tai_lieu) || metadata.danh_sach_ma_tai_lieu);
    // A changed scope is a conversation boundary. Skipping it could revive an
    // older subject after the user has switched documents, lessons or pages.
    if (selected && (!prior || JSON.stringify(prior) !== JSON.stringify(selected))) break;
    if ((metadata.ma_buoi_hoc || null) !== (ma_buoi_hoc || null)) break;
    if (ma_buoi_hoc && metadata.lessonScopeHash !== lessonScopeHash) break;
    if (pageScope && pageKey(metadata.pageScope) !== pageKey(pageScope)) break;
    if (answerMode === 'documents' && metadata.knowledgeScope === 'general') break;
    compatible.push(row);
    if (compatible.length === 8) break;
  }
  compatible.reverse();
  return compatible.flatMap((row, index) => {
    const payload = parse(row.noi_dung_tra_loi);
    const metadata = payload?.metadata || {};
    const context = {
      cau_hoi: row.cau_hoi,
      query: row.cau_hoi_truy_hoi || metadata.continuity?.cau_hoi || row.cau_hoi,
      trang_thai:
        row.trang_thai ||
        (metadata.knowledgeScope === 'unanswered' || metadata.knowledgeScope === 'clarification'
          ? 'KHONG_DU_NGU_CANH'
          : 'DA_TRA_LOI'),
      knowledgeScope:
        metadata.knowledgeScope || (metadata.origin === 'có nguồn' ? 'documents' : 'unanswered'),
      danh_sach_ma_tai_lieu: documentSet(
        parse(row.danh_sach_ma_tai_lieu) || metadata.danh_sach_ma_tai_lieu,
      ),
      sectionScope: metadata.sectionScope,
      listedSections: metadata.listedSections,
      responseTask: metadata.responseTask || metadata.summary?.kind,
      translation: metadata.translation,
      pageScope: metadata.pageScope,
      ma_buoi_hoc: metadata.ma_buoi_hoc,
      lessonScopeHash: metadata.lessonScopeHash,
      continuity: metadata.continuity,
    };
    return [
      { id: `${row.ma_luot_hoi_dap}:user`, role: 'user', content: row.cau_hoi, context },
      {
        id: `${row.ma_luot_hoi_dap}:assistant`,
        role: 'assistant',
        context,
        content: text(payload?.blocks || []).slice(
          0,
          index >= compatible.length - 2 ? 16000 : 1500,
        ),
      },
    ];
  });
}
