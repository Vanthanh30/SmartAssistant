import { fromDb } from '../../helpers/values.js';
import { json } from '../../shared/repository.js';
export const setDto = (b, count) => {
  const c = json(b.cau_hinh_tao);
  const completedAttempts = Number(b.completed_attempts ?? 0);
  const firstScore = b.first_score == null ? null : Number(b.first_score);
  const latestScore = b.latest_score == null ? null : Number(b.latest_score);
  const bestScore = b.best_score == null ? null : Number(b.best_score);
  const scoreDelta =
    completedAttempts >= 2 && firstScore != null && latestScore != null
      ? Number((latestScore - firstScore).toFixed(2))
      : null;
  return {
    id: String(b.ma_bai_on_tap),
    courseId: String(b.ma_mon_hoc),
    sessionId: c.sessionId || null,
    documentId: c.documentIds?.[0] || null,
    pageFrom: c.pageFrom,
    pageTo: c.pageTo,
    kind: fromDb(b.loai_bai),
    title: b.ten_bai_on_tap,
    itemCount: count,
    sourceCount: Number(b.source_count ?? 0),
    model: b.mo_hinh_tao,
    source: fromDb(b.nguon_tao),
    createdAt: b.ngay_tao,
    perQuestionConfirmation: true,
    completedAttempts,
    firstScore,
    latestScore,
    bestScore,
    scoreDelta,
  };
};
