import { createHash } from 'node:crypto';
import { AppError } from '../../shared/AppError.js';

export function learningFingerprint(input, snapshot, config) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        'hybrid-learning-v3',
        ...(input.topic || input.topics ? ['focused-practice-v2'] : []),
        config.LLM_PROVIDER,
        config.LLM_MODEL,
        config.GEMINI_THINKING_LEVEL,
        config.LLM_MAX_OUTPUT_TOKENS,
        input.loai_bai,
        input.quizAnswerMode || 'choice',
        input.sourceMode || 'documents',
        snapshot.supplemental || null,
        snapshot.sessionScopeHash || null,
        input.count,
        input.ten_bai_on_tap || '',
        input.outlineFingerprint,
        input.unitIds ? [...input.unitIds].sort() : null,
        ...(input.topic ? ['topic', input.topic.normalize('NFC').toLocaleLowerCase('vi')] : []),
        ...(input.topics
          ? [
              'topics',
              [...input.topics]
                .map((value) => value.normalize('NFC').toLocaleLowerCase('vi'))
                .sort(),
            ]
          : []),
        ...(input.ma_buoi_hoc ? ['session', input.ma_buoi_hoc] : []),
        snapshot.documents,
        snapshot.sources.map((s) => [
          s.ma_tai_lieu,
          s.ma_doan_tai_lieu,
          s.thu_tu_doan,
          s.noi_dung,
          s.sourceStart,
          s.trang_bat_dau,
          s.trang_ket_thuc,
          s.pageMap,
          s.learningRanges,
          s.ten_tai_lieu,
        ]),
      ]),
    )
    .digest('hex');
}

export async function withLearningLock(pool, ma_nguoi_dung, fingerprint, work) {
  const db = await pool.getConnection();
  const name =
    'learning:' +
    createHash('sha256')
      .update(ma_nguoi_dung + ':' + fingerprint)
      .digest('hex')
      .slice(0, 48);
  let acquired = false;
  try {
    const [rows] = await db.execute('SELECT GET_LOCK(?,0) acquired', [name]);
    if (Number(rows[0]?.acquired) !== 1)
      throw new AppError(
        409,
        'LEARNING_IN_PROGRESS',
        'Bộ học cùng phạm vi đang được tạo. Vui lòng kiểm tra lại sau.',
      );
    acquired = true;
    return await work();
  } finally {
    try {
      if (acquired) await db.execute('SELECT RELEASE_LOCK(?)', [name]);
    } catch {
      db.destroy();
    } finally {
      db.release();
    }
  }
}
