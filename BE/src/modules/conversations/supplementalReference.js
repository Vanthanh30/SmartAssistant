import { AppError } from '../../shared/AppError.js';
import { fromDb } from '../../helpers/values.js';
import { json } from '../../shared/repository.js';
import { text } from './mapper.js';

export function supplementalReference(row, ma_hoi_thoai, input, lessonScopeHash) {
  const saved = json(row?.noi_dung_tra_loi);
  if (
    !row ||
    String(row.ma_hoi_thoai) !== String(ma_hoi_thoai) ||
    !['answered', 'insufficient_context'].includes(fromDb(row.trang_thai)) ||
    (saved?.metadata?.ma_buoi_hoc || null) !== (input.ma_buoi_hoc || null) ||
    (input.ma_buoi_hoc && saved?.metadata?.lessonScopeHash !== lessonScopeHash) ||
    (input.followupAction !== 'explain' && saved?.metadata?.knowledgeScope !== 'general') ||
    (input.followupAction === 'explain' && saved?.metadata?.knowledgeScope !== 'unanswered')
  )
    throw new AppError(422, 'INVALID_REFERENCE', 'Câu trả lời tham chiếu không phù hợp.');
  return {
    cau_hoi: saved.metadata.practiceTopic || row.cau_hoi,
    noi_dung_tra_loi: text(saved.blocks || []).slice(0, 12000),
  };
}
