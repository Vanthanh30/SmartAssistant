import { sessionPracticeScope } from './sessionScope.js';
import { setDto } from './mapper.js';
import { learningRepository } from './repository.js';
import { toDb, fromDb } from '../../helpers/values.js';
import { learningAi } from './aiService.js';
import { createHash } from 'node:crypto';
import { AppError } from '../../shared/AppError.js';
import { studyAssistantRepository, atomic, json, missing } from '../../shared/repository.js';
import { assertActiveActor } from '../auth/service.js';
import { learningFingerprint, withLearningLock } from './reuse.js';
import { itemEvidencePage } from './evidencePage.js';
import { mapRetrievedSource } from '../../rag/documentRetrieval.js';
import { withOwnerLock } from '../studyCalendar/locks.js';
import { sharedLearningOutlines, outlineLearningRanges } from './outlineService.js';
import { learningPolicy } from './policy.js';
import { sampleDocumentSources } from './documentBalance.js';
import { learningSetTitle } from './title.js';
import { loadSupplementalContext, supplementalLearningAi } from './supplemental.js';
import { clipSessionSource } from '../conversations/sourceIntegrity.js';
import { sessionScopeFingerprint } from '../conversations/sessionChatScope.js';
import {
  shortAnswerAi,
  textQuiz,
  readTextAnswer,
  normalizeTextAnswer,
  gradingKey,
  itemRubric,
  answerPoints,
} from './shortAnswer.js';
const requestId = (ma_nguoi_dung, request, kind) =>
  BigInt(
    '0x' +
      createHash('sha256')
        .update(`study-assistant:${kind}:${ma_nguoi_dung}:${request}`)
        .digest('hex')
        .slice(0, 15),
  ).toString();

export function learningService(
  pool,
  config,
  { generate, generateSupplemental, shortAnswers = shortAnswerAi(config) } = {},
) {
  const repo = studyAssistantRepository(pool);
  const outlines = sharedLearningOutlines(pool, config);
  async function detail(ma_nguoi_dung, id, revealed = new Set(), db = pool) {
    const r = studyAssistantRepository(db),
      set = await r.set(ma_nguoi_dung, id),
      items = await r.items(id);
    return {
      ...setDto(
        {
          ...set,
          so_nguon: new Set(
            items
              .flatMap((i) => (json(i.nguon_tham_khao)?.sources || []).map((s) => s.ma_doan_goc))
              .filter(Boolean),
          ).size,
        },
        items.length,
      ),
      items: await Promise.all(
        items.map(async (i) => {
          const allowed = set.loai_bai === 'thẻ ghi nhớ' || revealed.has(String(i.ma_cau_hoi)),
            sources = json(i.nguon_tham_khao)?.sources || [];
          const citations = allowed
            ? await Promise.all(
                sources.map(async (s) => {
                  let unavailable = true;
                  try {
                    await r.document(ma_nguoi_dung, String(s.ma_tai_lieu_goc), true);
                    const [chunks] = await learningRepository.findCitationChunk(db, [
                      s.ma_doan_goc,
                      s.ma_tai_lieu_goc,
                    ]);
                    unavailable = !chunks.length;
                  } catch {
                    /* snapshots remain available */
                  }
                  return {
                    ma_doan_tai_lieu: s.ma_doan_goc,
                    ma_tai_lieu: String(s.ma_tai_lieu_goc),
                    ten_tai_lieu: s.ten_tep,
                    trang_bat_dau: s.tu_trang,
                    trang_ket_thuc: s.den_trang,
                    noi_dung_ngu_canh: s.doan_trich,
                    sourceDeleted: unavailable,
                  };
                }),
              )
            : [];
          return {
            ma_cau_hoi: String(i.ma_cau_hoi),
            thu_tu: i.thu_tu,
            noi_dung_cau_hoi: i.noi_dung_cau_hoi,
            ...(set.loai_bai === 'trắc nghiệm'
              ? { quizAnswerMode: textQuiz(set, i) ? 'text' : 'choice' }
              : {}),
            ...(set.loai_bai === 'trắc nghiệm' && textQuiz(set, i)
              ? {
                  phuong_an: [],
                  ...(allowed
                    ? {
                        dap_an: i.dap_an,
                        giai_thich: i.giai_thich,
                        tieu_chi: itemRubric(i)?.tieu_chi || [],
                      }
                    : {}),
                }
              : set.loai_bai === 'trắc nghiệm'
                ? {
                    phuong_an: json(i.phuong_an).map((v) => v.content),
                    ...(allowed
                      ? {
                          chi_so_dap_an: json(i.phuong_an).findIndex((v) => v.symbol === i.dap_an),
                          giai_thich: i.giai_thich,
                        }
                      : {}),
                  }
                : { dap_an: i.dap_an }),
            citations,
          };
        }),
      ),
    };
  }
  const memoryScore = (m) =>
    m === 'easy' || m === 'dễ'
      ? 100
      : m === 'good' || m === 'tốt'
        ? 80
        : m === 'hard' || m === 'khó'
          ? 40
          : m === 'again' || m === 'học lại'
            ? 0
            : null;

  async function computeProgress(ma_nguoi_dung, ma_bai_on_tap, kind, items, db = pool) {
    const [rows] = await learningRepository.completedAttemptsWithAnswers(db, [
      ma_bai_on_tap,
      ma_nguoi_dung,
    ]);
    if (!rows.length) {
      return {
        so_lan_hoan_thanh: 0,
        diem_lan_dau: null,
        diem_gan_nhat: null,
        diem_cao_nhat: null,
        scoreDelta: null,
        deltaFromPrevious: null,
        trend: [],
        improvedItems: [],
        weakItems: [],
        masteredCount: 0,
      };
    }
    const attemptsMap = new Map();
    for (const row of rows) {
      const aid = String(row.ma_lan_lam_bai);
      if (!attemptsMap.has(aid)) {
        attemptsMap.set(aid, {
          ma_lan_lam_bai: aid,
          rawScore: row.diem == null ? null : Number(row.diem),
          bat_dau_luc: row.bat_dau_luc,
          hoan_thanh_luc: row.hoan_thanh_luc,
          answers: new Map(),
        });
      }
      attemptsMap.get(aid).answers.set(String(row.ma_cau_hoi), {
        tra_loi_dung: row.tra_loi_dung === 1,
        muc_do_ghi_nho: fromDb(row.muc_do_ghi_nho),
        memScore: memoryScore(row.muc_do_ghi_nho),
      });
    }
    const attemptList = [...attemptsMap.values()].map((att, idx) => {
      let score = att.rawScore;
      if (score == null && kind === 'flashcards') {
        const vals = [...att.answers.values()].map((v) => v.memScore).filter((v) => v != null);
        score = vals.length
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
          : 0;
      }
      return { ...att, attemptNumber: idx + 1, diem: score ?? 0 };
    });
    const scores = attemptList.map((a) => a.diem);
    const diem_lan_dau = scores[0];
    const diem_gan_nhat = scores.at(-1);
    const prevScore = scores.length >= 2 ? scores.at(-2) : null;
    const diem_cao_nhat = Math.max(...scores);
    const scoreDelta =
      scores.length >= 2 ? Number((diem_gan_nhat - diem_lan_dau).toFixed(2)) : null;
    const deltaFromPrevious =
      prevScore != null ? Number((diem_gan_nhat - prevScore).toFixed(2)) : null;

    const improvedItems = [];
    const weakItems = [];
    let masteredCount = 0;
    const latestAtt = attemptList.at(-1);
    const prevAtt = attemptList.length >= 2 ? attemptList.at(-2) : null;

    for (const [idx, item] of items.entries()) {
      const ma_cau_hoi = String(item.ma_cau_hoi);
      const prompt = item.noi_dung_cau_hoi;
      const historyForItem = attemptList.map((a) => a.answers.get(ma_cau_hoi)).filter(Boolean);
      const latestAns = latestAtt.answers.get(ma_cau_hoi);
      const prevAns = prevAtt?.answers.get(ma_cau_hoi);
      if (!latestAns) continue;

      if (kind === 'quiz') {
        const failCount = historyForItem.filter((h) => !h.tra_loi_dung).length;
        const recentTwoGood =
          historyForItem.length >= 2 && historyForItem.slice(-2).every((h) => h.tra_loi_dung);
        if (recentTwoGood || (historyForItem.length === 1 && latestAns.tra_loi_dung)) {
          masteredCount++;
        }
        if (prevAns && !prevAns.tra_loi_dung && latestAns.tra_loi_dung) {
          improvedItems.push({ ma_cau_hoi, thu_tu: idx + 1, noi_dung_cau_hoi: prompt });
        }
        if (!latestAns.tra_loi_dung || failCount >= 2) {
          weakItems.push({
            ma_cau_hoi,
            thu_tu: idx + 1,
            noi_dung_cau_hoi: prompt,
            failCount,
          });
        }
      } else {
        if ((latestAns.memScore ?? 0) >= 80) masteredCount++;
        if (
          prevAns &&
          (latestAns.memScore ?? 0) > (prevAns.memScore ?? 0) &&
          (latestAns.memScore ?? 0) >= 80
        ) {
          improvedItems.push({ ma_cau_hoi, thu_tu: idx + 1, noi_dung_cau_hoi: prompt });
        }
        if ((latestAns.memScore ?? 0) <= 40) {
          const hardCount = historyForItem.filter((h) => (h.memScore ?? 0) <= 40).length;
          weakItems.push({
            ma_cau_hoi,
            thu_tu: idx + 1,
            noi_dung_cau_hoi: prompt,
            failCount: hardCount,
          });
        }
      }
    }

    return {
      so_lan_hoan_thanh: attemptList.length,
      diem_lan_dau,
      diem_gan_nhat,
      diem_cao_nhat,
      scoreDelta,
      deltaFromPrevious,
      masteredCount,
      totalItems: items.length,
      trend: attemptList.slice(-8).map((a) => ({
        ma_lan_lam_bai: a.ma_lan_lam_bai,
        attemptNumber: a.attemptNumber,
        diem: a.diem,
        hoan_thanh_luc: a.hoan_thanh_luc,
      })),
      improvedItems: improvedItems.slice(0, 10),
      weakItems: weakItems.slice(0, 10),
    };
  }

  async function attemptDetail(ma_nguoi_dung, id, db = pool) {
    const r = studyAssistantRepository(db),
      a = await r.attempt(ma_nguoi_dung, id),
      [answers] = await learningRepository.attemptAnswers(db, [id]);
    const set = await detail(
      ma_nguoi_dung,
      String(a.ma_bai_on_tap),
      new Set(answers.map((v) => String(v.ma_cau_hoi))),
      db,
    );
    const progress = await computeProgress(
      ma_nguoi_dung,
      String(a.ma_bai_on_tap),
      set.loai_bai,
      set.items,
      db,
    );
    return {
      ma_lan_lam_bai: String(a.ma_lan_lam_bai),
      ma_bai_on_tap: String(a.ma_bai_on_tap),
      bat_dau_luc: a.bat_dau_luc,
      hoan_thanh_luc: a.hoan_thanh_luc,
      diem: a.diem == null ? null : Number(a.diem),
      correctCount: answers.filter((v) => v.tra_loi_dung === 1).length,
      totalQuestions: set.items.length,
      answers: answers.map((v) => ({
        ma_cau_hoi: String(v.ma_cau_hoi),
        tra_loi_nguoi_dung:
          set.items.find((item) => item.ma_cau_hoi === String(v.ma_cau_hoi))?.quizAnswerMode ===
          'text'
            ? (readTextAnswer(v.tra_loi_nguoi_dung)?.noi_dung ?? null)
            : v.tra_loi_nguoi_dung == null
              ? null
              : 'ABCD'.indexOf(v.tra_loi_nguoi_dung),
        ...(set.items.find((item) => item.ma_cau_hoi === String(v.ma_cau_hoi))?.quizAnswerMode ===
        'text'
          ? { ket_qua_cham: readTextAnswer(v.tra_loi_nguoi_dung)?.ket_qua_cham || null }
          : {}),
        tra_loi_dung: v.tra_loi_dung == null ? null : !!v.tra_loi_dung,
        muc_do_ghi_nho: fromDb(v.muc_do_ghi_nho),
        locked: true,
      })),
      set,
      progress,
    };
  }
  // Provider calls finish before opening a transaction or locking an attempt.
  // saveAnswer rechecks ownership, state, payload and the exact question snapshot.
  async function prepareGrading(actor, id, inputs, all = false) {
    const owner = actor.user.ma_nguoi_dung;
    const a = await repo.attempt(owner, id);
    const set = await repo.set(owner, String(a.ma_bai_on_tap));
    if (!textQuiz(set)) return new Map();
    await assertActiveActor(pool, config, actor, 'student');
    const items = await repo.items(String(a.ma_bai_on_tap));
    const [saved] = await learningRepository.attemptAnswers(pool, [id]);
    const ids = new Set(inputs.map((v) => v.ma_cau_hoi));
    if (
      ids.size !== inputs.length ||
      (all &&
        (ids.size !== items.length || items.some((item) => !ids.has(String(item.ma_cau_hoi)))))
    )
      throw new AppError(422, 'INVALID_ANSWERS', 'Mỗi câu cần đúng một câu trả lời hoặc bỏ qua.');
    const entries = [];
    for (const input of inputs) {
      const item = items.find((i) => String(i.ma_cau_hoi) === input.ma_cau_hoi);
      if (!item) throw missing();
      if (!textQuiz(set, item)) continue;
      if (
        !Object.hasOwn(input, 'tra_loi_nguoi_dung') ||
        input.muc_do_ghi_nho !== undefined ||
        (input.tra_loi_nguoi_dung !== null && typeof input.tra_loi_nguoi_dung !== 'string')
      )
        throw new AppError(
          422,
          'INVALID_ANSWER_KIND',
          'Quiz tự nhập cần câu trả lời bằng văn bản.',
        );
      const prior = saved.find((v) => String(v.ma_cau_hoi) === input.ma_cau_hoi);
      if (prior) {
        if (
          readTextAnswer(prior.tra_loi_nguoi_dung)?.noi_dung !==
          normalizeTextAnswer(input.tra_loi_nguoi_dung)
        )
          throw new AppError(409, 'ANSWER_LOCKED', 'Câu đã xác nhận, không thể thay đổi.');
      } else {
        if (a.trang_thai === 'HOAN_THANH')
          throw new AppError(409, 'ATTEMPT_COMPLETED', 'Lần làm đã hoàn thành.');
        entries.push({ item, answer: input.tra_loi_nguoi_dung });
      }
    }
    const grades = entries.length ? await shortAnswers.grade(entries) : [];
    return new Map(grades.map((grade) => [grade.id, grade]));
  }

  async function saveAnswer(db, ma_nguoi_dung, ma_lan_lam_bai, input, grades = new Map()) {
    const r = studyAssistantRepository(db),
      a = await r.attempt(ma_nguoi_dung, ma_lan_lam_bai, true);
    const [itemRows] = await learningRepository.findItem(db, [input.ma_cau_hoi, a.ma_bai_on_tap]);
    const item = itemRows[0];
    if (!item) throw missing();
    const set = await r.set(ma_nguoi_dung, String(a.ma_bai_on_tap)),
      isQuiz = set.loai_bai === 'trắc nghiệm';
    const typed = isQuiz && textQuiz(set, item);
    const phuong_an = json(item.phuong_an),
      symbol = typed
        ? normalizeTextAnswer(input.tra_loi_nguoi_dung)
        : isQuiz
          ? input.tra_loi_nguoi_dung == null
            ? null
            : phuong_an[input.tra_loi_nguoi_dung]?.symbol
          : null;
    if (
      (isQuiz && !Object.hasOwn(input, 'tra_loi_nguoi_dung')) ||
      (!isQuiz && Object.hasOwn(input, 'tra_loi_nguoi_dung'))
    )
      throw new AppError(422, 'INVALID_ANSWER_KIND', 'Dữ liệu trả lời không đúng hình thức bài.');
    if (
      isQuiz &&
      (input.muc_do_ghi_nho !== undefined ||
        (input.tra_loi_nguoi_dung !== null &&
          (typed
            ? typeof input.tra_loi_nguoi_dung !== 'string'
            : !Number.isInteger(input.tra_loi_nguoi_dung))))
    )
      throw new AppError(422, 'INVALID_ANSWER_KIND', 'Dữ liệu trả lời không đúng hình thức bài.');
    if (isQuiz && !typed && input.tra_loi_nguoi_dung != null && !symbol)
      throw new AppError(422, 'INVALID_CHOICE', 'Phương án không thuộc câu hỏi.');
    if (!isQuiz && !['again', 'hard', 'good', 'easy'].includes(input.muc_do_ghi_nho))
      throw new AppError(422, 'INVALID_MEMORY', 'Chọn mức ghi nhớ hợp lệ.');
    const [prior] = await learningRepository.findAnswer(db, [ma_lan_lam_bai, input.ma_cau_hoi]);
    if (prior.length) {
      if (
        (typed
          ? readTextAnswer(prior[0].tra_loi_nguoi_dung)?.noi_dung
          : prior[0].tra_loi_nguoi_dung) !== symbol ||
        (!isQuiz && prior[0].muc_do_ghi_nho !== toDb(input.muc_do_ghi_nho))
      )
        throw new AppError(409, 'ANSWER_LOCKED', 'Câu đã xác nhận, không thể thay đổi.');
      return;
    }
    if (a.trang_thai === 'HOAN_THANH')
      throw new AppError(409, 'ATTEMPT_COMPLETED', 'Lần làm đã hoàn thành.');
    const grade = typed ? grades.get(String(item.ma_cau_hoi)) : null;
    if (typed && (!grade || grade.key !== gradingKey(item, input.tra_loi_nguoi_dung)))
      throw new AppError(
        409,
        'GRADING_CONTEXT_CHANGED',
        'Nội dung câu hỏi đã thay đổi. Hãy gửi lại bài làm.',
      );
    await learningRepository.insertAnswer(db, [
      ma_lan_lam_bai,
      input.ma_cau_hoi,
      typed ? grade.stored : symbol,
      isQuiz ? (typed ? grade.correct : symbol === item.dap_an) : null,
      isQuiz ? null : toDb(input.muc_do_ghi_nho),
    ]);
  }
  return {
    detail,
    attemptDetail,
    outline: outlines.read,
    async policy(ma_nguoi_dung, ma_mon_hoc) {
      await repo.course(ma_nguoi_dung, ma_mon_hoc);
      const policy = learningPolicy(config);
      return { maxDocuments: policy.maxDocuments, outlineTimeoutMs: policy.timeoutMs };
    },
    async list(ma_nguoi_dung, ma_mon_hoc, filters) {
      await repo.course(ma_nguoi_dung, ma_mon_hoc);
      const [[count]] = await learningRepository.countSets(pool, [ma_mon_hoc]);
      const [rows] = await learningRepository.listSets(pool, [
        ma_mon_hoc,
        filters.pageSize,
        (filters.page - 1) * filters.pageSize,
      ]);
      return {
        data: rows.map((b) => setDto(b, Number(b.n))),
        meta: { ...filters, total: Number(count.n) },
      };
    },
    async create(actor, ma_mon_hoc, input) {
      await repo.course(actor.user.ma_nguoi_dung, ma_mon_hoc);
      const mode = input.generationMode || 'ai';
      if (mode !== 'ai')
        throw new AppError(
          422,
          'INVALID_GENERATION_MODE',
          'Chỉ hỗ trợ tạo bộ học kết hợp từ tài liệu.',
        );
      const id = requestId(actor.user.ma_nguoi_dung, input.requestId, 'set');
      const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const [existing] = await learningRepository.findOwnedSet(pool, [
        id,
        actor.user.ma_nguoi_dung,
      ]);
      if (existing.length) {
        if (json(existing[0].cau_hinh_tao).requestHash !== hash)
          throw new AppError(409, 'REQUEST_CONFLICT', 'Mã yêu cầu đã dùng với nội dung khác.');
        return detail(actor.user.ma_nguoi_dung, id);
      }
      const supplemental = input.sourceMode === 'general';
      const selectedUnits = supplemental
        ? null
        : await outlines.resolve(actor.user.ma_nguoi_dung, ma_mon_hoc, input);
      let generated;
      async function loadSources(db) {
        if (supplemental)
          return {
            sources: [],
            documents: [],
            supplemental: await loadSupplementalContext(
              db,
              actor.user.ma_nguoi_dung,
              ma_mon_hoc,
              input,
            ),
          };
        const repo = studyAssistantRepository(db);
        const sources = [],
          documents = [];
        const lessonResources = await sessionPracticeScope(
          repo,
          actor.user.ma_nguoi_dung,
          ma_mon_hoc,
          input,
        );
        if (!input.danh_sach_ma_tai_lieu?.length)
          throw new AppError(422, 'DOCUMENT_REQUIRED', 'Chọn tài liệu nguồn.');
        for (const docId of [...input.danh_sach_ma_tai_lieu].sort()) {
          const doc = await repo.document(actor.user.ma_nguoi_dung, docId, true);
          if (String(doc.ma_mon_hoc) !== String(ma_mon_hoc)) throw missing();
          documents.push([String(doc.ma_tai_lieu), doc.ma_bam_tap_tin, doc.so_trang]);
          const ranges = lessonResources?.length
            ? lessonResources.filter((r) => r.ma_tai_lieu === docId)
            : input.pageRanges?.length
              ? input.pageRanges
                  .filter((r) => !r.ma_tai_lieu || String(r.ma_tai_lieu) === String(docId))
                  .map((r) => ({
                    ma_tai_lieu: String(docId),
                    trang_bat_dau: Math.max(1, Math.min(r.trang_bat_dau, doc.so_trang)),
                    trang_ket_thuc: Math.max(
                      1,
                      Math.min(Math.max(r.trang_bat_dau, r.trang_ket_thuc), doc.so_trang),
                    ),
                  }))
              : null;
          const from = ranges?.length
              ? Math.min(...ranges.map((r) => r.trang_bat_dau))
              : input.trang_bat_dau || 1,
            to = ranges?.length
              ? Math.max(...ranges.map((r) => r.trang_ket_thuc))
              : input.trang_ket_thuc || doc.so_trang;
          if (from < 1 || to < from || to > doc.so_trang)
            throw new AppError(422, 'INVALID_PAGES', 'Khoảng trang không hợp lệ.');
          const allChunks = await repo.chunks(actor.user.ma_nguoi_dung, docId, from, to);
          let filteredChunks = ranges?.length
            ? allChunks.filter((ch) =>
                ranges.some(
                  (r) =>
                    ch.trang_bat_dau <= r.trang_ket_thuc && ch.trang_ket_thuc >= r.trang_bat_dau,
                ),
              )
            : allChunks;
          if (selectedUnits)
            filteredChunks = filteredChunks.filter((chunk) =>
              selectedUnits.some((unit) =>
                unit.origins.some(
                  (origin) =>
                    origin.ma_tai_lieu === String(docId) &&
                    origin.ma_doan_tai_lieu === String(chunk.ma_doan_tai_lieu),
                ),
              ),
            );
          // Deterministic stratified sampling for very long textbooks (> 96 chunks)
          const maxDocChunks = Math.max(
            24,
            Math.floor(108 / Math.max(1, input.danh_sach_ma_tai_lieu.length)),
          );
          const chunks =
            !selectedUnits && filteredChunks.length > maxDocChunks
              ? Array.from({ length: maxDocChunks }, (_, idx) => {
                  const pos = Math.min(
                    filteredChunks.length - 1,
                    Math.floor((idx * filteredChunks.length) / maxDocChunks),
                  );
                  return filteredChunks[pos];
                })
              : filteredChunks;
          for (const ch of chunks) {
            const matched = ranges?.filter(
              (r) => !r.chunkIds || r.chunkIds.includes(String(ch.ma_doan_tai_lieu)),
            );
            if (ranges && !matched.length) continue;
            if (lessonResources?.some((r) => r.textRanges)) {
              const clipped = clipSessionSource(
                mapRetrievedSource({ ...ch, ten_tai_lieu: doc.ten_tai_lieu }),
                lessonResources,
              );
              if (clipped?.noi_dung.trim()) sources.push(clipped);
              continue;
            }
            const source = mapRetrievedSource({ ...ch, ten_tai_lieu: doc.ten_tai_lieu }),
              position = json(ch.vi_tri_tren_trang),
              pages = position.pageMap.filter(
                (p) =>
                  p.page >= from &&
                  p.page <= to &&
                  (!matched ||
                    matched.some((r) => p.page >= r.trang_bat_dau && p.page <= r.trang_ket_thuc)),
              );
            if (!pages.length) continue;
            const begin = Math.max(position.sourceStart, Math.min(...pages.map((p) => p.start))),
              end = Math.min(
                position.sourceStart + ch.noi_dung.length,
                Math.max(...pages.map((p) => p.end)),
              );
            sources.push({
              ...source,
              noi_dung: ch.noi_dung.slice(begin - position.sourceStart, end - position.sourceStart),
              sourceStart: begin,
              pageMap: pages,
              trang_bat_dau: Math.max(from, ch.trang_bat_dau),
              trang_ket_thuc: Math.min(to, ch.trang_ket_thuc),
            });
          }
        }
        // Cap total character volume deterministically via stratified sampling across sources
        let totalChars = sources.reduce((sum, s) => sum + s.noi_dung.length, 0);
        if (!selectedUnits && totalChars > 118000 && sources.length > 12) {
          const targetCount = Math.max(
            12,
            new Set(sources.map((source) => source.ma_tai_lieu)).size,
            Math.floor((sources.length * 110000) / totalChars),
          );
          const sampled = sampleDocumentSources(sources, targetCount);
          sources.length = 0;
          sources.push(...sampled);
        }
        return {
          sources: selectedUnits ? outlineLearningRanges(sources, selectedUnits) : sources,
          sessionScopeHash: sessionScopeFingerprint(lessonResources),
          documents,
        };
      }
      const snapshot = await loadSources(pool),
        sources = snapshot.sources;
      const title = learningSetTitle(
        supplemental ? { ...input, topic: input.topic || snapshot.supplemental.topic } : input,
        selectedUnits || [],
      );
      const fingerprint = learningFingerprint(input, snapshot, config);
      if (!supplemental && !sources.length)
        throw new AppError(422, 'INSUFFICIENT_SOURCE', 'Chưa đủ nội dung nguồn.');
      return withLearningLock(pool, actor.user.ma_nguoi_dung, fingerprint, async () => {
        if (!input.forceNew && !supplemental) {
          const cached = await atomic(pool, async (db) => {
            await assertActiveActor(db, config, actor, 'student');
            const current = await loadSources(db);
            if (learningFingerprint(input, current, config) !== fingerprint)
              throw new AppError(
                409,
                'SOURCE_CHANGED',
                'Tài liệu đã thay đổi, hãy tạo lại bộ học.',
              );
            const [rows] = await learningRepository.findReusable(db, [
              ma_mon_hoc,
              actor.user.ma_nguoi_dung,
              fingerprint,
            ]);
            return rows[0]?.ma_bai_on_tap;
          });
          if (cached) return detail(actor.user.ma_nguoi_dung, String(cached));
        }
        let previousQuizPrompts = [];
        if (!supplemental && input.loai_bai === 'quiz' && !generate) {
          const [prevRows] = await learningRepository.recentCourseQuizPrompts(pool, [
            ma_mon_hoc,
            actor.user.ma_nguoi_dung,
          ]);
          previousQuizPrompts = [
            ...new Set(
              prevRows.map((r) => String(r.noi_dung_cau_hoi || '').trim()).filter(Boolean),
            ),
          ].slice(0, 24);
        }
        generated = supplemental
          ? await (generateSupplemental || supplementalLearningAi(config))(
              input,
              snapshot.supplemental,
            )
          : await (generate || learningAi(config))(
              {
                ...input,
                ...(selectedUnits ? { topics: selectedUnits.map((unit) => unit.title) } : {}),
                ...(previousQuizPrompts.length ? { previousQuizPrompts } : {}),
              },
              sources,
              async (retained) => {
                if (
                  retained.some(
                    (s) => !sources.some((p) => p.ma_doan_tai_lieu === s.ma_doan_tai_lieu),
                  )
                )
                  throw new AppError(502, 'INVALID_CITATION', 'Nguồn không thuộc phần đã chọn.');
              },
            );
        if (generated.items.length !== input.count)
          throw new AppError(422, 'INSUFFICIENT_SOURCE', 'Tài liệu chưa đủ số câu yêu cầu.');
        if (input.loai_bai === 'quiz' && input.quizAnswerMode === 'text')
          generated = await shortAnswers.prepare(generated, sources);
        if (input.loai_bai === 'quiz' && input.quizAnswerMode === 'mixed') {
          const typed = await shortAnswers.prepare(
            { ...generated, items: generated.items.filter((_, index) => index % 2 === 1) },
            sources,
          );
          generated = {
            ...generated,
            items: generated.items.map((item, index) =>
              index % 2 === 1
                ? { ...typed.items[Math.floor(index / 2)], quizAnswerMode: 'text' }
                : { ...item, quizAnswerMode: 'choice' },
            ),
          };
        }
        const settings = {
          schemaVersion: 16,
          pipeline: 'hybrid-learning-v1',
          reuseFingerprint: fingerprint,
          verified: !supplemental,
          sourceMode: supplemental ? 'general' : 'documents',
          quizAnswerMode: input.quizAnswerMode || 'choice',
          ...(supplemental
            ? {
                ma_hoi_thoai: input.ma_hoi_thoai,
                ma_luot_hoi_dap_tham_chieu: input.ma_luot_hoi_dap_tham_chieu,
                supplementalContext: snapshot.supplemental,
                reviewedByAi: true,
              }
            : {}),
          requestHash: hash,
          requestId: input.requestId,
          danh_sach_ma_tai_lieu: input.danh_sach_ma_tai_lieu || [],
          ma_buoi_hoc: input.ma_buoi_hoc,
          sessionScopeHash: snapshot.sessionScopeHash || null,
          topic: input.topic,
          topics: selectedUnits ? selectedUnits.map((unit) => unit.title) : input.topics,
          outlineFingerprint: input.outlineFingerprint,
          unitIds: input.unitIds,
          trang_bat_dau: input.trang_bat_dau,
          trang_ket_thuc: input.trang_ket_thuc,
          count: generated.items.length,
        };
        return withOwnerLock(pool, actor.user.ma_nguoi_dung, async (db) => {
          await db.beginTransaction();
          try {
            await assertActiveActor(db, config, actor, 'student');
            await studyAssistantRepository(db).course(actor.user.ma_nguoi_dung, ma_mon_hoc);
            const current = await loadSources(db);
            if (learningFingerprint(input, current, config) !== fingerprint)
              throw new AppError(
                409,
                'SOURCE_CHANGED',
                'Tài liệu đã thay đổi trong lúc tạo bộ học; kết quả không được lưu.',
              );
            const [dupe] = await learningRepository.findSet(db, [id]);
            if (dupe.length)
              throw new AppError(
                409,
                'REQUEST_IN_PROGRESS',
                'Bộ học đã được tạo đồng thời, tải lại.',
              );
            await learningRepository.insertSet(db, [
              id,
              ma_mon_hoc,
              title,
              toDb(input.loai_bai),
              toDb(mode),
              generated.model,
              JSON.stringify(settings),
            ]);
            for (const [index, item] of generated.items.entries()) {
              const snapshots = [];
              for (const cited of item.citedChunkIds) {
                const source = sources.find((s) => s.ma_doan_tai_lieu === cited);
                if (!source) throw new AppError(502, 'INVALID_CITATION', 'Nguồn không hợp lệ.');
                const page = itemEvidencePage(source, item, input.loai_bai) || source;
                snapshots.push({
                  ma_doan_goc: source.ma_doan_tai_lieu,
                  ma_tai_lieu_goc: source.ma_tai_lieu,
                  ten_tep: source.ten_tai_lieu,
                  tu_trang: page.trang_bat_dau,
                  den_trang: page.trang_ket_thuc,
                  doan_trich: source.noi_dung,
                });
              }
              if (!supplemental && !snapshots.length)
                throw new AppError(502, 'INVALID_CITATION', 'Câu hỏi cần nguồn.');
              const quiz = input.loai_bai === 'quiz';
              const typed =
                quiz &&
                (input.quizAnswerMode === 'text' ||
                  (input.quizAnswerMode === 'mixed' && item.quizAnswerMode === 'text'));
              if (
                quiz &&
                (!Array.isArray(item.phuong_an) ||
                  item.phuong_an.length !== 4 ||
                  !Number.isInteger(item.chi_so_dap_an) ||
                  item.chi_so_dap_an < 0 ||
                  item.chi_so_dap_an > 3)
              )
                throw new AppError(
                  502,
                  'INVALID_GENERATED_QUIZ',
                  'Bốn phương án hoặc đáp án chưa hợp lệ.',
                );
              await learningRepository.insertItem(db, [
                id,
                index + 1,
                item.noi_dung_cau_hoi,
                quiz && !typed
                  ? JSON.stringify(
                      item.phuong_an.map((content, n) => ({ symbol: 'ABCD'[n], content })),
                    )
                  : null,
                quiz && !typed ? 'ABCD'[item.chi_so_dap_an] : item.dap_an,
                item.giai_thich || null,
                JSON.stringify({
                  schemaVersion: 16,
                  sources: snapshots,
                  ...(typed
                    ? {
                        shortAnswer: item.shortAnswer,
                        ...(item.evidence?.length
                          ? { shortAnswerEvidence: item.evidence.map((e) => e.quote) }
                          : {}),
                      }
                    : {}),
                }),
              ]);
            }
            await db.commit();
            return detail(actor.user.ma_nguoi_dung, id);
          } catch (e) {
            await db.rollback();
            throw e;
          }
        });
      });
    },
    async start(actor, id, input) {
      const ma_lan_lam_bai = requestId(actor.user.ma_nguoi_dung, input.requestId, 'attempt');
      await atomic(pool, async (db) => {
        await assertActiveActor(db, config, actor, 'student');
        await studyAssistantRepository(db).set(actor.user.ma_nguoi_dung, id, true);
        const [existing] = await learningRepository.findAttempt(db, [ma_lan_lam_bai]);
        if (existing.length) {
          if (
            String(existing[0].ma_bai_on_tap) !== String(id) ||
            String(existing[0].ma_nguoi_dung) !== actor.user.ma_nguoi_dung
          )
            throw new AppError(409, 'REQUEST_CONFLICT', 'Mã yêu cầu đã sử dụng.');
          return;
        }
        await learningRepository.insertAttempt(db, [ma_lan_lam_bai, id, actor.user.ma_nguoi_dung]);
      });
      return attemptDetail(actor.user.ma_nguoi_dung, ma_lan_lam_bai);
    },
    async confirm(actor, id, input) {
      const grades = await prepareGrading(actor, id, [input]);
      await atomic(pool, async (db) => {
        await assertActiveActor(db, config, actor, 'student');
        await saveAnswer(db, actor.user.ma_nguoi_dung, id, input, grades);
      });
      return attemptDetail(actor.user.ma_nguoi_dung, id);
    },
    async submit(actor, id, input) {
      const grades = await prepareGrading(actor, id, input.answers, true);
      await atomic(pool, async (db) => {
        await assertActiveActor(db, config, actor, 'student');
        const r = studyAssistantRepository(db),
          a = await r.attempt(actor.user.ma_nguoi_dung, id, true),
          set = await r.set(actor.user.ma_nguoi_dung, String(a.ma_bai_on_tap)),
          items = await r.items(String(a.ma_bai_on_tap));
        if (set.loai_bai === 'trắc nghiệm') {
          const map = new Map(input.answers.map((v) => [v.ma_cau_hoi, v]));
          if (
            map.size !== input.answers.length ||
            map.size !== items.length ||
            items.some((i) => !map.has(String(i.ma_cau_hoi)))
          )
            throw new AppError(422, 'INVALID_ANSWERS', 'Mỗi câu cần đúng một đáp án hoặc bỏ qua.');
          for (const item of items)
            await saveAnswer(
              db,
              actor.user.ma_nguoi_dung,
              id,
              map.get(String(item.ma_cau_hoi)),
              grades,
            );
        }
        const [answers] = await learningRepository.submittedAnswers(db, [id]);
        if (answers.length !== items.length)
          throw new AppError(422, 'INCOMPLETE_ATTEMPT', 'Chưa đánh giá đủ các thẻ.');
        if (a.trang_thai !== 'HOAN_THANH') {
          const score =
            set.loai_bai === 'trắc nghiệm'
              ? (answers.reduce((sum, row) => sum + answerPoints(row), 0) / items.length).toFixed(2)
              : (
                  answers.reduce((sum, v) => sum + (memoryScore(v.muc_do_ghi_nho) ?? 0), 0) /
                  Math.max(1, items.length)
                ).toFixed(2);
          await learningRepository.completeAttempt(db, [score, id]);
        }
      });
      return attemptDetail(actor.user.ma_nguoi_dung, id);
    },
    async attempts(ma_nguoi_dung, id) {
      await repo.set(ma_nguoi_dung, id);
      const [rows] = await learningRepository.listAttempts(pool, [id, ma_nguoi_dung]);
      return rows.map((a) => ({
        ma_lan_lam_bai: String(a.ma_lan_lam_bai),
        diem:
          a.diem != null ? Number(a.diem) : a.diem_ghi_nho != null ? Number(a.diem_ghi_nho) : null,
        correctCount: Number(a.correct),
        totalQuestions: Number(a.total),
        bat_dau_luc: a.bat_dau_luc,
        hoan_thanh_luc: a.hoan_thanh_luc,
      }));
    },
    async remove(actor, id) {
      await atomic(pool, async (db) => {
        await assertActiveActor(db, config, actor, 'student');
        await studyAssistantRepository(db).set(actor.user.ma_nguoi_dung, id, true);
        await learningRepository.deleteAttemptDetails(db, [id, id]);
        await learningRepository.deleteAttempts(db, [id]);
        await learningRepository.deleteItems(db, [id]);
        await learningRepository.deleteSet(db, [id]);
      });
      return { deleted: true };
    },
  };
}
