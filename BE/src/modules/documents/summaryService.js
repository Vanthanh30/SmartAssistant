import { createHash } from 'node:crypto';
import { AppError } from '../../shared/AppError.js';
import { assertActiveActor } from '../auth/service.js';
import { summaryRepository as repository } from './summaryRepository.js';
import { documentOverview } from './documentOverview.js';
import { extractiveOverview } from './summaryResilience.js';
import { documentSourceSnapshot } from './sourceSnapshot.js';
import { isTheorySummary } from '../conversations/summaryStyle.js';
import { normalizeStoredFields } from '../../shared/storedFieldNames.js';

const revision = 5;
const compact = (text) => text.normalize('NFC').replace(/\s/gu, '');
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function parse(value) {
  try {
    return normalizeStoredFields(typeof value === 'string' ? JSON.parse(value) : value);
  } catch {
    return null;
  }
}

export function summaryFingerprint(document, sources, config) {
  return digest([
    revision,
    config.LLM_PROVIDER,
    config.LLM_MODEL,
    config.SUMMARY_FALLBACK_MODEL || '',
    config.SUMMARY_MODEL || '',
    config.SUMMARY_CONTEXT_BUDGET_TOKENS ?? 48000,
    document.ma_bam_tap_tin,
    document.so_trang,
    parse(document.cau_hinh_xu_ly)?.extraction,
    sources.map((s) => [
      s.ma_doan_tai_lieu,
      s.thu_tu_doan,
      s.noi_dung,
      s.trang_bat_dau,
      s.trang_ket_thuc,
      s.sourceStart,
      s.pageMap,
    ]),
  ]);
}
function validAnswer(result, sources) {
  return (
    result?.trang_thai === 'answered' &&
    result.ket_qua_kiem_chung === 'đạt' &&
    typeof result.noi_dung_tra_loi === 'string' &&
    isTheorySummary(result.noi_dung_tra_loi) &&
    result.noi_dung_tra_loi.trim().length > 0 &&
    result.noi_dung_tra_loi.length <= 16000 &&
    Array.isArray(result.evidence) &&
    result.evidence.length > 0 &&
    result.evidence.every(
      (e) =>
        e &&
        typeof e.quote === 'string' &&
        compact(e.quote).length >= 8 &&
        sources.some(
          (s) =>
            s.ma_doan_tai_lieu === e.ma_doan_tai_lieu &&
            compact(s.noi_dung).includes(compact(e.quote)),
        ),
    )
  );
}
// Uses the caller's dedicated connection, outside its turn-save transaction.
// GET_LOCK prevents duplicate generation across conversations/processes, not just within RAM.
export function documentSummaries(
  config,
  { generate, repo = repository, authorize = assertActiveActor } = {},
) {
  const combinedCache = new Map();
  async function load(db, ma_nguoi_dung, ma_mon_hoc, id, lock = false) {
    const { document, sources } = await documentSourceSnapshot(db, ma_nguoi_dung, ma_mon_hoc, id, {
      repo,
      lock,
    });
    return { document, sources, fingerprint: summaryFingerprint(document, sources, config) };
  }
  async function one(db, actor, ma_mon_hoc, id, force, signal, budget) {
    const owner = actor.user.ma_nguoi_dung,
      name = `sa-summary-${id}`;
    // Check permission before acquiring a lock, including cached requests.
    const [[permitted]] = await repo.document(db, owner, ma_mon_hoc, id);
    if (!permitted)
      throw new AppError(
        404,
        'NOT_FOUND',
        'Không tìm thấy PDF sẵn sàng thuộc tài khoản và môn học.',
      );
    if (Number((await repo.acquire(db, name))[0][0].n) !== 1)
      throw new AppError(
        409,
        'SUMMARY_IN_PROGRESS',
        'PDF đang được tóm tắt. Vui lòng kiểm tra lại sau.',
      );
    try {
      const snapshot = await load(db, owner, ma_mon_hoc, id);
      const stored = parse(snapshot.document.noi_dung_tom_tat);
      if (
        !force &&
        stored?.kind === 'studyassistant-summary' &&
        stored.revision === revision &&
        stored.fingerprint === snapshot.fingerprint &&
        validAnswer(stored.result, snapshot.sources)
      ) {
        const cited = new Set(stored.result.evidence.map((e) => e.ma_doan_tai_lieu));
        return {
          ...stored.result,
          sources: snapshot.sources.filter((s) => cited.has(s.ma_doan_tai_lieu)),
        };
      }
      const generated = await generate(snapshot.sources, signal, budget);
      if (
        generated?.model === 'document-extractive' &&
        generated.trang_thai === 'insufficient_context'
      ) {
        // Reauthorize and check the source snapshot even though this reading aid is not saved.
        await authorize(db, config, actor, 'student');
        const current = await load(db, owner, ma_mon_hoc, id);
        if (current.fingerprint !== snapshot.fingerprint)
          throw new AppError(409, 'SOURCE_CHANGED', 'PDF đã thay đổi trong lúc trích lược.');
        if (
          generated.evidence.some(
            (e) =>
              !snapshot.sources.some(
                (s) => s.ma_doan_tai_lieu === e.ma_doan_tai_lieu && s.noi_dung.includes(e.quote),
              ),
          )
        )
          throw new AppError(502, 'INVALID_CITATION', 'Đoạn trích không khớp nguồn PDF.');
        const result = {
          ...generated,
          noi_dung_tra_loi: generated.noi_dung_tra_loi.trim(),
        };
        return result;
      }
      if (signal.aborted)
        throw new AppError(
          504,
          'LLM_TIMEOUT',
          'Đã hết thời gian tóm tắt. Bản đã lưu được giữ nguyên.',
        );
      if (!validAnswer(generated, snapshot.sources))
        throw new AppError(
          502,
          'SUMMARY_UNVERIFIED',
          'Chưa tạo được bản tóm tắt có đủ căn cứ. Bản tóm tắt đã lưu được giữ nguyên.',
        );
      const cited = new Set(generated.evidence.map((e) => e.ma_doan_tai_lieu));
      const result = {
        trang_thai: 'answered',
        noi_dung_tra_loi: generated.noi_dung_tra_loi.trim(),
        ket_qua_kiem_chung: 'đạt',
        model: generated.model,
        evidence: generated.evidence,
      };
      await db.beginTransaction();
      try {
        await authorize(db, config, actor, 'student');
        const current = await load(db, owner, ma_mon_hoc, id, true);
        if (current.fingerprint !== snapshot.fingerprint)
          throw new AppError(
            409,
            'SOURCE_CHANGED',
            'PDF đã thay đổi trong lúc tóm tắt. Không lưu kết quả cũ.',
          );
        await repo.save(
          db,
          JSON.stringify({
            kind: 'studyassistant-summary',
            revision,
            fingerprint: snapshot.fingerprint,
            ngay_tao: new Date().toISOString(),
            result,
          }),
          id,
        );
        await db.commit();
      } catch (error) {
        await db.rollback();
        throw error;
      }
      return { ...result, sources: snapshot.sources.filter((s) => cited.has(s.ma_doan_tai_lieu)) };
    } finally {
      await repo.release(db, name);
    }
  }
  return async (
    db,
    actor,
    ma_mon_hoc,
    documents,
    force = false,
    { overview = false, structureRequest } = {},
  ) => {
    if (!documents.length)
      throw new AppError(422, 'SUMMARY_NO_TEXT', 'Chọn ít nhất một PDF sẵn sàng để tóm tắt.');
    const results = [];
    const signal = AbortSignal.timeout(150000);
    const budget = { operations: 0, limit: 96 };
    if (overview) {
      await authorize(db, config, actor, 'student');
      const snapshots = [];
      for (const id of documents)
        snapshots.push(await load(db, actor.user.ma_nguoi_dung, ma_mon_hoc, id));
      const sources = snapshots.flatMap((s) => s.sources);
      return (
        documentOverview(sources, {
          structureRequest,
          pageCounts: Object.fromEntries(
            snapshots.map((s, i) => [documents[i], s.document.so_trang]),
          ),
        }) || extractiveOverview(sources)
      );
    }
    if (documents.length > 1) {
      await authorize(db, config, actor, 'student');
      const snapshots = [];
      for (const id of documents)
        snapshots.push(await load(db, actor.user.ma_nguoi_dung, ma_mon_hoc, id));
      const sources = snapshots.flatMap((snapshot) => snapshot.sources);
      const key = digest([
        String(actor.user.ma_nguoi_dung),
        String(ma_mon_hoc),
        documents,
        snapshots.map((s) => s.fingerprint),
      ]);
      const cached = combinedCache.get(key);
      if (!force && cached && Date.now() - cached.at < 120000)
        return structuredClone(cached.result);
      // Summarize the union of original evidence, not concatenated per-PDF
      // summaries. Shared passages are grouped in the common summary pipeline.
      const generated = await generate(sources, signal, budget);
      const readingAid =
        generated?.model === 'document-extractive' &&
        generated.trang_thai === 'insufficient_context' &&
        Array.isArray(generated.evidence) &&
        generated.evidence.every((e) =>
          sources.some(
            (s) => s.ma_doan_tai_lieu === e.ma_doan_tai_lieu && s.noi_dung.includes(e.quote),
          ),
        );
      if (!validAnswer(generated, sources) && !readingAid)
        throw new AppError(
          502,
          'SUMMARY_UNVERIFIED',
          'Chưa tạo được bản tóm tắt có đủ căn cứ từ các tài liệu.',
        );
      await authorize(db, config, actor, 'student');
      for (const [index, id] of documents.entries()) {
        const current = await load(db, actor.user.ma_nguoi_dung, ma_mon_hoc, id);
        if (current.fingerprint !== snapshots[index].fingerprint)
          throw new AppError(
            409,
            'SOURCE_CHANGED',
            'PDF đã thay đổi trong lúc tổng hợp các tài liệu.',
          );
      }
      const cited = new Set(generated.evidence.map((e) => e.ma_doan_tai_lieu));
      const result = {
        ...generated,
        sources: sources.filter((source) => cited.has(source.ma_doan_tai_lieu)),
        noi_dung_tra_loi: generated.noi_dung_tra_loi.trim(),
      };
      if (!readingAid) {
        if (combinedCache.size >= 16) combinedCache.delete(combinedCache.keys().next().value);
        combinedCache.set(key, { at: Date.now(), result: structuredClone(result) });
      }
      return result;
    }
    for (const id of documents) {
      if (signal.aborted)
        throw new AppError(504, 'LLM_TIMEOUT', 'Đã hết thời gian tóm tắt các PDF đã chọn.');
      results.push(await one(db, actor, ma_mon_hoc, id, force, signal, budget));
    }
    return {
      trang_thai: results.some((r) => r.trang_thai !== 'answered')
        ? 'insufficient_context'
        : 'answered',
      ket_qua_kiem_chung: results.every((r) => r.ket_qua_kiem_chung === 'đạt')
        ? 'đạt'
        : 'chưa kiểm chứng',
      model: results.at(-1).model,
      ...(results.at(-1).summaryKind
        ? {
            summaryKind: results.at(-1).summaryKind,
            summaryFallbackReason: results.at(-1).summaryFallbackReason,
          }
        : {}),
      noi_dung_tra_loi: results
        .map((r, i) =>
          documents.length > 1
            ? `Tài liệu ${i + 1}: ${r.sources[0]?.ten_tai_lieu || documents[i]}\n\n${r.noi_dung_tra_loi}`
            : r.noi_dung_tra_loi,
        )
        .join('\n\n'),
      sources: results.flatMap((r) => r.sources),
      evidence: results.flatMap((r) => r.evidence),
    };
  };
}
