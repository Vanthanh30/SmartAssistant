import { isFullStudyGoal, coverageReport } from './planCoverage.js';
import { assertDeletableSession, deleteCancelledSession } from './deleteSession.js';
import { moveMetadata } from './moveHistory.js';
import { recoveryMetadata } from './recovery.js';
import { conversationRepository } from '../conversations/repository.js';
import { dto as conversationDto } from '../conversations/mapper.js';
import { notificationInbox, notificationInboxForDb } from './notifications.js';
import { revision, decorate, dto } from './sessionMapper.js';
import { sessionRepository } from './sessionRepository.js';
import { toDb, translate } from '../../helpers/values.js';
import { splitStudyPages } from '../../helpers/studyPages.js';
import { createHash } from 'node:crypto';
import { AppError } from '../../shared/AppError.js';
import { studyAssistantRepository, json } from '../../shared/repository.js';
import { assertActiveActor } from '../auth/service.js';
import { withOwnerLock } from './locks.js';
import { suggest } from './scheduler.js';
import { availabilityReport } from './availabilitySuggestions.js';
import { weekBounds, overlap, addDays } from '../../helpers/time.js';
import {
  googleAdapter,
  googleConfigured,
  googleFailure,
} from '../../integrations/google/adapter.js';
import { ownedEvent, eventPayload } from './google/eventMapper.js';
import { lessonPlanner } from './lessonPlan.js';
import { mapRetrievedSource } from '../../rag/documentRetrieval.js';
import { sharedLearningOutlines } from '../learning/outlineService.js';
import {
  scopedSession,
  selectedCalendarSources,
  lessonWithinSelectedSources,
} from './studyScope.js';
import { clipSessionSource } from '../conversations/sourceIntegrity.js';
import { SESSION_COMPLETION_MIN_SCORE } from './policy.js';
import { documentSourceSnapshot } from '../documents/sourceSnapshot.js';
import { lessonTopicGaps } from './lessonTopicCoverage.js';
import { sessionScopeFingerprint } from '../conversations/sessionChatScope.js';
export { SESSION_COMPLETION_MIN_SCORE } from './policy.js';
const normalize = (s) => ({
  ...s,
  bat_dau_luc: new Date(Math.floor(+new Date(s.bat_dau_luc) / 1000) * 1000).toISOString(),
  ket_thuc_luc: new Date(Math.floor(+new Date(s.ket_thuc_luc) / 1000) * 1000).toISOString(),
});
const stableId = (ma_nguoi_dung, uuid) =>
  BigInt(
    '0x' +
      createHash('sha256')
        .update(`study-assistant-session:${ma_nguoi_dung}:${uuid}`)
        .digest('hex')
        .slice(0, 15),
  ).toString();

export function studyCalendarService(
  pool,
  config,
  {
    adapter = googleAdapter(config),
    clock = () => new Date(),
    planLessons = lessonPlanner(config),
    outlines = sharedLearningOutlines(pool, config),
  } = {},
) {
  async function range(db, ma_nguoi_dung, from, to, filters = {}) {
    const [rows] = await sessionRepository.range(
      db,
      [
        ma_nguoi_dung,
        ma_nguoi_dung,
        new Date(to),
        new Date(from),
        ...(filters.ma_mon_hoc ? [filters.ma_mon_hoc] : []),
        ...(filters.trang_thai ? [toDb(filters.trang_thai)] : []),
      ],
      filters,
    );
    if (rows.length > 500) throw new AppError(422, 'RANGE_TOO_DENSE', 'Thu hẹp khoảng lịch.');
    return rows.map(decorate);
  }
  async function scheduleProposal(ma_nguoi_dung, plan) {
    const bounds = weekBounds(plan.week);
    return suggest(
      plan,
      (await range(pool, ma_nguoi_dung, bounds.from, bounds.to)).map(dto),
      clock(),
    );
  }
  async function planSources(db, ma_nguoi_dung, goal) {
    const sources = [];
    for (const ma_tai_lieu of [...new Set(goal.danh_sach_ma_tai_lieu)]) {
      const doc = await studyAssistantRepository(db).document(ma_nguoi_dung, ma_tai_lieu, true);
      if (String(doc.ma_mon_hoc) !== String(goal.ma_mon_hoc))
        throw new AppError(422, 'INVALID_COURSE', 'Các PDF phải thuộc cùng môn đã chọn.');
      const chunks = await studyAssistantRepository(db).chunks(
        ma_nguoi_dung,
        ma_tai_lieu,
        1,
        doc.so_trang,
      );
      if (!chunks.length)
        throw new AppError(
          422,
          'DOCUMENT_NOT_INDEXED',
          'Tài liệu chưa có nội dung đã xử lý để chia buổi học.',
        );
      if (goal.pageRange && goal.pageRange.to > doc.so_trang)
        throw new AppError(422, 'INVALID_PAGES', 'Chọn khoảng trang hợp lệ trong tài liệu.');
      if (!goal.unitIds?.length && !goal.pageRange && isFullStudyGoal(goal.noi_dung_can_hoc)) {
        const pages = new Set(
          chunks.flatMap((ch) =>
            Array.from(
              { length: Math.max(0, ch.trang_ket_thuc - ch.trang_bat_dau + 1) },
              (_, i) => ch.trang_bat_dau + i,
            ),
          ),
        );
        const missing = Array.from({ length: doc.so_trang }, (_, i) => i + 1).filter(
          (page) => !pages.has(page),
        );
        if (missing.length)
          throw new AppError(
            422,
            'DOCUMENT_COVERAGE_INCOMPLETE',
            'Tài liệu chưa có đủ nội dung đã xử lý cho tất cả các trang. Cần xử lý lại tài liệu trước khi lên lịch học toàn bộ.',
            { ma_tai_lieu, missingPages: missing },
          );
      }
      sources.push(
        ...chunks.map((ch) => mapRetrievedSource({ ...ch, ten_tai_lieu: doc.ten_tai_lieu })),
      );
    }
    const nodes = await outlines.resolve(ma_nguoi_dung, goal.ma_mon_hoc, goal);
    const scoped = goal.pageRange
      ? sources
          .map((source) =>
            clipSessionSource(source, [
              {
                ma_tai_lieu: goal.danh_sach_ma_tai_lieu[0],
                trang_bat_dau: goal.pageRange.from,
                trang_ket_thuc: goal.pageRange.to,
              },
            ]),
          )
          .filter(Boolean)
      : selectedCalendarSources(sources, nodes);
    if (!scoped.length)
      throw new AppError(422, 'INVALID_STUDY_SCOPE', 'Chưa có nội dung trong phạm vi đã chọn.');
    return scoped;
  }
  async function prepareSession(ma_nguoi_dung, input, editing = false) {
    if (!input.studyScope) return input;
    if (!editing) {
      const id = stableId(ma_nguoi_dung, input.requestId);
      const [rows] = await sessionRepository.findRequestedSessions(pool, [id, ma_nguoi_dung], [id]);
      if (rows.length) {
        const row = decorate(rows[0]);
        const saved = json(row.dieu_kien_hoc)?.sessions?.[id];
        if (
          String(row.ma_mon_hoc) !== input.ma_mon_hoc ||
          JSON.stringify(saved?.studyScope) !== JSON.stringify(input.studyScope)
        )
          throw new AppError(409, 'REQUEST_CONFLICT', 'Mã yêu cầu đã dùng cho phạm vi học khác.');
        return {
          ...input,
          ma_tai_lieu: String(row.ma_tai_lieu),
          trang_bat_dau: saved.trang_bat_dau,
          trang_ket_thuc: saved.trang_ket_thuc,
          lesson: row.lesson,
        };
      }
    }
    if (!editing && new Date(input.bat_dau_luc) <= clock())
      throw new AppError(422, 'PAST_SESSION', 'Chọn thời gian tương lai.');
    const goal = {
      ...input.studyScope,
      ma_mon_hoc: input.ma_mon_hoc,
      noi_dung_can_hoc: input.noi_dung_can_hoc,
    };
    const sources = await planSources(pool, ma_nguoi_dung, goal);
    const prepared = await scopedSession(input, sources, planLessons);
    const current = await planSources(pool, ma_nguoi_dung, goal);
    if (JSON.stringify(current) !== JSON.stringify(sources))
      throw new AppError(409, 'SOURCE_CHANGED', 'Tài liệu đã thay đổi. Hãy chọn lại nội dung học.');
    return prepared;
  }
  async function scope(db, ma_nguoi_dung, input) {
    if (!input.ma_tai_lieu)
      throw new AppError(422, 'DOCUMENT_REQUIRED', 'Chọn tài liệu và khoảng trang cần học.');
    const d = await studyAssistantRepository(db).document(ma_nguoi_dung, input.ma_tai_lieu, true);
    if (input.ma_mon_hoc && String(d.ma_mon_hoc) !== String(input.ma_mon_hoc))
      throw new AppError(422, 'INVALID_COURSE', 'Tài liệu không thuộc môn đã chọn.');
    const from = input.trang_bat_dau,
      to = input.trang_ket_thuc;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 1 ||
      to < from ||
      to > d.so_trang
    )
      throw new AppError(422, 'INVALID_PAGES', 'Chọn khoảng trang hợp lệ trong tài liệu.');
    return d;
  }
  async function collision(db, ma_nguoi_dung, slots, exclude) {
    const from = new Date(Math.min(...slots.map((s) => +new Date(s.bat_dau_luc)))),
      to = new Date(Math.max(...slots.map((s) => +new Date(s.ket_thuc_luc))));
    const existing = (await range(db, ma_nguoi_dung, from, to))
      .filter((b) => b.trang_thai !== 'cancelled' && String(b.ma_buoi_hoc) !== exclude)
      .map(dto);
    if (
      slots.some(
        (s, i) =>
          existing.some((o) => overlap(s, o)) || slots.slice(0, i).some((o) => overlap(s, o)),
      )
    )
      throw new AppError(409, 'CALENDAR_CONFLICT', 'Buổi học bị trùng giờ.');
  }
  async function checkLesson(db, ma_nguoi_dung, s) {
    if (!s.lesson) return;
    if (
      !s.lesson.resources.some(
        (r) =>
          r.ma_tai_lieu === s.ma_tai_lieu &&
          r.trang_bat_dau === s.trang_bat_dau &&
          r.trang_ket_thuc === s.trang_ket_thuc,
      )
    )
      throw new AppError(422, 'LESSON_SCOPE', 'Nguồn chính phải thuộc nội dung buổi học.');
    if (
      s.lesson.activities.reduce((n, a) => n + a.minutes, 0) !==
      Math.round((new Date(s.ket_thuc_luc) - new Date(s.bat_dau_luc)) / 60000)
    )
      throw new AppError(
        422,
        'LESSON_DURATION',
        'Tổng thời lượng hoạt động phải bằng thời lượng buổi học.',
      );
    for (const resource of s.lesson.resources) {
      await scope(db, ma_nguoi_dung, { ...resource, ma_mon_hoc: s.ma_mon_hoc });
      const chunks = await studyAssistantRepository(db).chunks(
        ma_nguoi_dung,
        resource.ma_tai_lieu,
        resource.trang_bat_dau,
        resource.trang_ket_thuc,
      );
      if (resource.chunkIds.some((id) => !chunks.some((ch) => String(ch.ma_doan_tai_lieu) === id)))
        throw new AppError(422, 'INVALID_CITATION', 'Đoạn nguồn buổi học không còn hợp lệ.');
    }
    const corpus = [];
    for (const id of new Set(s.lesson.resources.map((r) => r.ma_tai_lieu))) {
      const snapshot = await documentSourceSnapshot(db, ma_nguoi_dung, s.ma_mon_hoc, id);
      corpus.push(...snapshot.sources);
    }
    const gaps = lessonTopicGaps(s.lesson, corpus);
    if (gaps.length)
      throw new AppError(
        422,
        'LESSON_TOPIC_SCOPE',
        'Phạm vi tài liệu chưa bao phủ đủ chủ đề của buổi học. Hãy tạo lại nội dung hoặc điều chỉnh phạm vi đọc.',
        { topics: gaps },
      );
  }
  async function mutate(actor, work) {
    return withOwnerLock(pool, actor.user.ma_nguoi_dung, (db) =>
      atomicConnection(db, async () => {
        await assertActiveActor(db, config, actor, 'student');
        await notificationInboxForDb(db, actor.user.ma_nguoi_dung, clock());
        const result = await work(db);
        await notificationInboxForDb(db, actor.user.ma_nguoi_dung, clock());
        return result;
      }),
    );
  }
  async function atomicConnection(db, work) {
    await db.beginTransaction();
    try {
      const r = await work();
      await db.commit();
      return r;
    } catch (e) {
      await db.rollback();
      throw e;
    }
  }
  function checkVersion(row, version) {
    if (revision(row) !== version)
      throw new AppError(409, 'STALE_VERSION', 'Lịch đã thay đổi, tải lại trước khi chỉnh.');
  }
  async function get(ma_nguoi_dung, id, db = pool) {
    const b = await studyAssistantRepository(db).session(ma_nguoi_dung, id);
    const [p] = await sessionRepository.planConditions(db, [b.ma_ke_hoach]);
    return decorate({ ...b, dieu_kien_hoc: p[0].dieu_kien_hoc });
  }
  async function createPlan(db, ma_nguoi_dung, ma_mon_hoc, slots, constraints = {}, existingId) {
    const first = slots[0],
      localDate = (s) => new Date(+new Date(s) + 7 * 3600000).toISOString().slice(0, 10);
    const conditions = {
      schemaVersion: 16,
      constraints: translate(constraints),
      timezone: 'Asia/Ho_Chi_Minh',
      requestIds: Object.fromEntries(
        slots.map((s) => [existingId || stableId(ma_nguoi_dung, s.requestId), s.requestId]),
      ),
      sessions: Object.fromEntries(
        slots.map((s) => [
          existingId || stableId(ma_nguoi_dung, s.requestId),
          {
            trang_bat_dau: s.trang_bat_dau,
            trang_ket_thuc: s.trang_ket_thuc,
            ...(s.lesson ? { lesson: s.lesson } : {}),
            ...(s.studyScope ? { studyScope: s.studyScope } : {}),
          },
        ]),
      ),
    };
    const starts = slots.map((s) => s.bat_dau_luc).sort(),
      ends = slots.map((s) => s.ket_thuc_luc).sort();
    const [r] = await sessionRepository.insertPlan(db, [
      ma_nguoi_dung,
      ma_mon_hoc,
      first.tieu_de,
      first.noi_dung_can_hoc,
      localDate(starts[0]),
      localDate(ends.at(-1)),
      slots.length,
      JSON.stringify(conditions),
    ]);
    return String(r.insertId);
  }
  async function sync(actor, id, intent = 'sync', expectedVersion) {
    if (!googleConfigured(config))
      throw new AppError(503, 'GOOGLE_NOT_CONFIGURED', 'Google Calendar chưa được cấu hình.');
    return withOwnerLock(pool, actor.user.ma_nguoi_dung, async (db) => {
      await assertActiveActor(db, config, actor, 'student');
      const b = await get(actor.user.ma_nguoi_dung, id, db),
        connection = await studyAssistantRepository(db).connection(actor.user.ma_nguoi_dung);
      if (expectedVersion !== undefined) checkVersion(b, expectedVersion);
      if (connection?.trang_thai !== 'connected')
        throw new AppError(409, 'GOOGLE_RECONNECT_REQUIRED', 'Cần kết nối Google Calendar.');
      const deleting = intent === 'delete' || b.trang_thai === 'cancelled',
        session = { ...dto(b), sessionStatus: b.trang_thai };
      let dinh_danh_su_kien_google = b.dinh_danh_su_kien_google;
      // Deterministic provider ID makes an insert retry safe after a lost response.
      if (!dinh_danh_su_kien_google && !deleting) {
        dinh_danh_su_kien_google = createHash('sha256')
          .update(
            config.STUDY_CALENDAR_INSTANCE_ID +
              ':study-assistant:' +
              actor.user.ma_nguoi_dung +
              ':' +
              id,
          )
          .digest('hex')
          .slice(0, 40);
        await sessionRepository.setGoogleEvent(db, [dinh_danh_su_kien_google, id]);
      }
      const signal = AbortSignal.timeout(20000);
      let event;
      try {
        if (dinh_danh_su_kien_google)
          try {
            event = await adapter.get(
              actor.user.ma_nguoi_dung,
              connection,
              dinh_danh_su_kien_google,
              signal,
            );
          } catch (e) {
            if (![404, 410].includes(googleFailure(e).status)) throw e;
          }
        if (event && !ownedEvent(event, session, config))
          throw new AppError(409, 'GOOGLE_EVENT_OWNERSHIP', 'Sự kiện không thuộc ứng dụng.');
        if (deleting) {
          if (event)
            await adapter.delete(
              actor.user.ma_nguoi_dung,
              connection,
              dinh_danh_su_kien_google,
              signal,
            );
          await sessionRepository.clearGoogleEvent(db, [id]);
          return {
            ...dto(await get(actor.user.ma_nguoi_dung, id, db)),
            syncStatus: 'local',
            googleConfirmed: true,
          };
        }
        const payload = eventPayload(session, config);
        let written;
        if (event)
          written = await adapter.patch(
            actor.user.ma_nguoi_dung,
            connection,
            dinh_danh_su_kien_google,
            payload,
            signal,
          );
        else
          try {
            written = await adapter.insert(
              actor.user.ma_nguoi_dung,
              connection,
              dinh_danh_su_kien_google,
              payload,
              signal,
            );
          } catch (e) {
            if (googleFailure(e).status !== 409) throw e;
            const found = await adapter.get(
              actor.user.ma_nguoi_dung,
              connection,
              dinh_danh_su_kien_google,
              signal,
            );
            if (!ownedEvent(found, session, config))
              throw new AppError(409, 'GOOGLE_EVENT_OWNERSHIP', 'Không thể xác minh sự kiện.');
            written = await adapter.patch(
              actor.user.ma_nguoi_dung,
              connection,
              dinh_danh_su_kien_google,
              payload,
              signal,
            );
          }
        if (
          written?.id !== dinh_danh_su_kien_google ||
          !ownedEvent(written, session, config) ||
          written.extendedProperties?.private?.studyRevision !== String(session.version)
        )
          throw new AppError(502, 'GOOGLE_RESPONSE_MISMATCH', 'Google chưa xác nhận đúng sự kiện.');
        await atomicConnection(db, async () => {
          await assertActiveActor(db, config, actor, 'student');
          const conditions = json(b.dieu_kien_hoc);
          conditions.googleSync ||= {};
          conditions.googleSync[id] = {
            phien_ban: session.version,
            trang_thai: 'đã đồng bộ',
            thoi_diem: new Date().toISOString(),
          };
          await sessionRepository.saveSyncConditions(db, [
            JSON.stringify(conditions),
            b.ma_ke_hoach,
          ]);
          await sessionRepository.saveGoogleEvent(db, [dinh_danh_su_kien_google, id]);
        });
        return {
          ...dto(await get(actor.user.ma_nguoi_dung, id, db)),
          syncStatus: 'synced',
          googleConfirmed: true,
        };
      } catch (e) {
        if (googleFailure(e).reconnect)
          await sessionRepository.requireReconnect(db, [actor.user.ma_nguoi_dung]);
        throw e instanceof AppError
          ? e
          : new AppError(
              502,
              'GOOGLE_SYNC_FAILED',
              'Google chưa xác nhận đồng bộ. Bạn có thể thử lại; lịch nội bộ vẫn được giữ.',
            );
      }
    });
  }
  return {
    sync,
    async overdue(ma_nguoi_dung, filters) {
      const now = clock();
      const [rows] = await sessionRepository.overdue(pool, ma_nguoi_dung, now, filters);
      return {
        sessions: rows.slice(0, 50).map(decorate).map(dto),
        hasMore: rows.length > 50,
        serverNow: now.toISOString(),
      };
    },
    async recover(actor, id, version, intent) {
      return mutate(actor, async (db) => {
        const row = await get(actor.user.ma_nguoi_dung, id, db);
        checkVersion(row, version);
        const conditions = json(row.dieu_kien_hoc);
        conditions.sessions ||= {};
        conditions.sessions[id] = recoveryMetadata(
          row,
          conditions.sessions[id] || {},
          intent,
          clock(),
        );
        await sessionRepository.savePlanConditions(db, [
          JSON.stringify(conditions),
          row.ma_ke_hoach,
        ]);
        if (intent === 'missed') await sessionRepository.setStatus(db, [toDb('cancelled'), id]);
        return dto(await get(actor.user.ma_nguoi_dung, id, db));
      });
    },
    async syncCandidates(ma_nguoi_dung) {
      const [rows] = await sessionRepository.syncCandidateSessions(pool, ma_nguoi_dung);
      if (rows.length > 500)
        throw new AppError(
          422,
          'RANGE_TOO_DENSE',
          'Có hơn 500 buổi đã lưu. Hãy đồng bộ theo từng khoảng lịch đang xem.',
        );
      return {
        sessions: rows
          .map(decorate)
          .map(dto)
          .filter((s) => s.trang_thai !== 'cancelled' && s.syncStatus !== 'synced'),
      };
    },
    async list(ma_nguoi_dung, filters) {
      const rows = await range(pool, ma_nguoi_dung, filters.from, filters.to, filters);
      return {
        sessions: rows.map(dto),
        summary: {
          total: rows.filter((b) => b.trang_thai !== 'cancelled' || b.missedAt).length,
          completed: rows.filter((b) => b.trang_thai === 'completed').length,
        },
        serverNow: clock().toISOString(),
        limit: 500,
      };
    },
    async detail(ma_nguoi_dung, id) {
      return dto(await get(ma_nguoi_dung, id));
    },
    async checkAvailability(ma_nguoi_dung, plan) {
      const bounds = weekBounds(plan.week);
      const existing = (await range(pool, ma_nguoi_dung, bounds.from, bounds.to)).map(dto);
      const now = clock();
      const report = availabilityReport(plan, existing, now);
      if (!report.alternatives.some((option) => option.kind === 'next-week')) return report;
      const next = weekBounds(addDays(plan.week, 7));
      const upcoming = (await range(pool, ma_nguoi_dung, next.from, next.to)).map(dto);
      return availabilityReport(plan, [...existing, ...upcoming], now);
    },
    async propose(ma_nguoi_dung, plan) {
      const proposal = await scheduleProposal(ma_nguoi_dung, plan);
      if (!proposal.slots.length) return proposal;
      const partitions = new Map();
      for (const goal of plan.goals) {
        if (goal.danh_sach_ma_tai_lieu?.length) {
          const sources = await planSources(pool, ma_nguoi_dung, goal);
          partitions.set(
            goal,
            await planLessons(
              { ...goal, fullCoverageRequired: Boolean(goal.unitIds?.length || goal.pageRange) },
              sources,
            ),
          );
          continue;
        }
        const d = await scope(pool, ma_nguoi_dung, goal);
        const chunks = await studyAssistantRepository(pool).chunks(
          ma_nguoi_dung,
          goal.ma_tai_lieu,
          goal.trang_bat_dau,
          goal.trang_ket_thuc,
        );
        try {
          partitions.set(
            goal,
            splitStudyPages(chunks, goal.trang_bat_dau, goal.trang_ket_thuc, goal.sessions),
          );
        } catch {
          throw new AppError(
            422,
            'TOO_MANY_SESSIONS',
            'Số buổi phải phù hợp với khoảng trang đã chọn.',
          );
        }
        partitions.get(goal).documentName = d.ten_tai_lieu;
      }
      const used = new Map();
      proposal.slots = proposal.slots.map((slot) => {
        const goal = plan.goals.find((g) => g.ma_mon_hoc === slot.ma_mon_hoc);
        const at = used.get(goal) || 0;
        used.set(goal, at + 1);
        if (slot.locked) return slot;
        const part = partitions.get(goal)[at];
        if (part?.lesson) {
          const primary = part.lesson.resources[0];
          return {
            ...slot,
            tieu_de: part.tieu_de,
            lesson: part.lesson,
            ma_tai_lieu: primary.ma_tai_lieu,
            trang_bat_dau: primary.trang_bat_dau,
            trang_ket_thuc: primary.trang_ket_thuc,
            noi_dung_can_hoc: part.lesson.objectives.join('\n'),
            reason:
              'AI chia theo chủ đề và độ khó; giờ học được kiểm tra với lịch rảnh và các buổi đã lưu.',
          };
        }
        return {
          ...slot,
          ma_tai_lieu: goal.ma_tai_lieu,
          ...part,
          noi_dung_can_hoc: `${goal.noi_dung_can_hoc} · ${partitions.get(goal).documentName}, trang ${part.trang_bat_dau}–${part.trang_ket_thuc}`,
        };
      });
      proposal.coverage = [];
      for (const goal of plan.goals.filter(
        (g) =>
          g.danh_sach_ma_tai_lieu?.length &&
          (g.unitIds?.length || g.pageRange || isFullStudyGoal(g.noi_dung_can_hoc)),
      )) {
        const sources = await planSources(pool, ma_nguoi_dung, goal);
        const lessons = proposal.slots
          .filter((s) => s.ma_mon_hoc === goal.ma_mon_hoc && s.lesson)
          .map((s) => ({ lesson: s.lesson }));
        const report = coverageReport(lessons, sources);
        if (!report.complete || lessons.length !== goal.sessions)
          throw new AppError(
            422,
            'INCOMPLETE_LESSON_COVERAGE',
            'Chưa đủ giờ để xếp toàn bộ nội dung vào số buổi đã yêu cầu. Hãy bổ sung giờ rảnh; hệ thống không tự bỏ chương.',
            { coverage: report },
          );
        proposal.coverage.push({
          ...report,
          ma_mon_hoc: goal.ma_mon_hoc,
          selectedParts: Boolean(goal.unitIds?.length || goal.pageRange),
        });
      }
      proposal.unscheduledLessons = plan.goals.flatMap((goal) =>
        (partitions.get(goal) || [])
          .slice(used.get(goal) || 0)
          .filter((part) => part.lesson)
          .map((part) => ({
            ma_mon_hoc: goal.ma_mon_hoc,
            tieu_de: part.tieu_de,
            objectives: part.lesson.objectives,
          })),
      );
      return proposal;
    },
    async move(ma_nguoi_dung, id, input) {
      const b = await get(ma_nguoi_dung, id);
      if (b.trang_thai !== 'planned')
        throw new AppError(409, 'SESSION_LOCKED', 'Chỉ dời buổi chưa hoàn thành/hủy.');
      const plan = {
        ...input.constraints,
        locked: [],
        goals: [
          {
            ma_mon_hoc: String(b.ma_mon_hoc),
            noi_dung_can_hoc: b.noi_dung_can_hoc,
            sessions: 3,
            duration: input.duration,
            priority: 'normal',
            ma_tai_lieu: String(b.ma_tai_lieu),
            trang_bat_dau: b.trang_bat_dau,
            trang_ket_thuc: b.trang_ket_thuc,
          },
        ],
      };
      const bounds = weekBounds(plan.week),
        existing = (await range(pool, ma_nguoi_dung, bounds.from, bounds.to))
          .filter((r) => String(r.ma_buoi_hoc) !== id)
          .filter((r) => r.trang_thai !== 'cancelled')
          .map((r) => ({ ...dto(r), trang_thai: 'planned' }));
      return { ...suggest(plan, existing, clock()), version: revision(b) };
    },
    async confirm(actor, input) {
      input = { ...input, slots: input.slots.map(normalize) };
      return mutate(actor, async (db) => {
        for (const goal of (input.constraints.goals || []).filter(
          (g) =>
            g.danh_sach_ma_tai_lieu?.length &&
            (g.unitIds?.length || g.pageRange || isFullStudyGoal(g.noi_dung_can_hoc)),
        )) {
          const sources = await planSources(db, actor.user.ma_nguoi_dung, goal);
          const slots = input.slots.filter((s) => s.ma_mon_hoc === goal.ma_mon_hoc);
          const report = coverageReport(
            slots.filter((s) => s.lesson).map((s) => ({ lesson: s.lesson })),
            sources,
          );
          if (
            slots.length !== goal.sessions ||
            !report.complete ||
            slots.some((slot) => !lessonWithinSelectedSources(slot.lesson, sources))
          )
            throw new AppError(
              422,
              'INCOMPLETE_LESSON_COVERAGE',
              'Bản nháp đã thay đổi và không còn đủ số buổi hoặc thiếu nội dung tài liệu. Hãy giữ đủ các buổi cho yêu cầu học toàn bộ.',
              { coverage: report },
            );
        }
        for (const s of input.slots) {
          if (s.studyScope) {
            const sources = await planSources(db, actor.user.ma_nguoi_dung, {
              ...s.studyScope,
              ma_mon_hoc: s.ma_mon_hoc,
              noi_dung_can_hoc: s.noi_dung_can_hoc,
            });
            if (
              !lessonWithinSelectedSources(s.lesson, sources) ||
              !coverageReport([{ lesson: s.lesson }], sources).complete
            )
              throw new AppError(
                422,
                'LESSON_SCOPE',
                'Nội dung buổi học chưa khớp các phần đã chọn.',
              );
          }
          const document = await scope(db, actor.user.ma_nguoi_dung, s);
          s.ma_mon_hoc = String(document.ma_mon_hoc);
          await checkLesson(db, actor.user.ma_nguoi_dung, s);
          if (new Date(s.ket_thuc_luc) <= new Date(s.bat_dau_luc))
            throw new AppError(422, 'INVALID_TIME', 'Buổi học phải dài hơn 0 giây.');
          if (new Date(s.bat_dau_luc) <= clock())
            throw new AppError(422, 'PAST_SESSION', 'Chọn thời gian tương lai.');
        }
        const ids = input.slots.map((s) => stableId(actor.user.ma_nguoi_dung, s.requestId));
        for (const id of ids) {
          const [deleted] = await sessionRepository.findDeletedSessionRequest(
            db,
            actor.user.ma_nguoi_dung,
            id,
          );
          if (deleted.length)
            throw new AppError(
              410,
              'SESSION_DELETED',
              'Buổi học thuộc yêu cầu này đã bị xóa. Hãy tạo bản nháp mới.',
            );
        }
        if (new Set(ids).size !== ids.length)
          throw new AppError(422, 'DUPLICATE_REQUEST', 'Không lặp mã yêu cầu trong bản nháp.');
        const [found] = await sessionRepository.findRequestedSessions(
          db,
          [...ids, actor.user.ma_nguoi_dung],
          ids,
        );
        const old = found.map(decorate);
        if (old.length) {
          if (old.length !== ids.length)
            throw new AppError(409, 'REQUEST_CONFLICT', 'Batch yêu cầu bị trùng một phần.');
          for (const s of input.slots) {
            const b = old.find(
              (b) => String(b.ma_buoi_hoc) === stableId(actor.user.ma_nguoi_dung, s.requestId),
            );
            if (
              !b ||
              b.tieu_de !== s.tieu_de ||
              +new Date(b.bat_dau_luc) !== +new Date(s.bat_dau_luc) ||
              +new Date(b.ket_thuc_luc) !== +new Date(s.ket_thuc_luc) ||
              String(b.ma_tai_lieu) !== s.ma_tai_lieu ||
              b.trang_bat_dau !== s.trang_bat_dau ||
              b.trang_ket_thuc !== s.trang_ket_thuc ||
              b.noi_dung_can_hoc !== s.noi_dung_can_hoc ||
              b.nhac_truoc_phut !== s.nhac_truoc_phut ||
              JSON.stringify(b.lesson || null) !== JSON.stringify(s.lesson || null)
            )
              throw new AppError(409, 'REQUEST_CONFLICT', 'UUID có nội dung khác.');
          }
          return { sessions: old.map(dto), replayed: true };
        }
        await collision(db, actor.user.ma_nguoi_dung, input.slots);
        const groups = Map.groupBy(input.slots, (s) => s.ma_mon_hoc);
        for (const [course, slots] of groups) {
          const ma_ke_hoach = await createPlan(
            db,
            actor.user.ma_nguoi_dung,
            course,
            slots,
            input.constraints,
          );
          for (const s of slots)
            await sessionRepository.insertSession(db, [
              stableId(actor.user.ma_nguoi_dung, s.requestId),
              ma_ke_hoach,
              s.ma_tai_lieu,
              s.tieu_de,
              s.noi_dung_can_hoc,
              new Date(s.bat_dau_luc),
              new Date(s.ket_thuc_luc),
              s.nhac_truoc_phut,
            ]);
        }
        return {
          sessions: await Promise.all(
            ids.map(async (id) => dto(await get(actor.user.ma_nguoi_dung, id, db))),
          ),
          replayed: false,
        };
      });
    },
    async remove(actor, id, version) {
      const row = await get(actor.user.ma_nguoi_dung, id);
      assertDeletableSession(row, version);
      if (row.dinh_danh_su_kien_google) {
        try {
          await sync(actor, id, 'delete', version);
        } catch {
          await sessionRepository.clearGoogleEvent(pool, [id]);
        }
      }
      return mutate(actor, async (db) =>
        deleteCancelledSession(
          db,
          actor.user.ma_nguoi_dung,
          await get(actor.user.ma_nguoi_dung, id, db),
          version,
        ),
      );
    },
    async conversation(actor, id, newConversation = false) {
      return mutate(actor, async (db) => {
        const row = await get(actor.user.ma_nguoi_dung, id, db),
          conditions = json(row.dieu_kien_hoc),
          scope = conditions.sessions?.[id];
        if (!scope) throw new AppError(422, 'LESSON_SCOPE', 'Buổi học chưa có phạm vi tài liệu.');
        if (scope.chatConversationId && !newConversation) {
          try {
            const h = await studyAssistantRepository(db).conversation(
              actor.user.ma_nguoi_dung,
              scope.chatConversationId,
            );
            if (String(h.ma_mon_hoc) === String(row.ma_mon_hoc)) return conversationDto(h);
          } catch (e) {
            if (e.status !== 404) throw e;
          }
        }
        const [created] = await conversationRepository.insertConversation(db, [
          row.ma_mon_hoc,
          `Hỏi buổi: ${row.tieu_de}`.slice(0, 150),
        ]);
        scope.chatConversationId = String(created.insertId);
        await sessionRepository.savePlanConditions(db, [
          JSON.stringify(conditions),
          row.ma_ke_hoach,
        ]);
        return conversationDto(
          await studyAssistantRepository(db).conversation(
            actor.user.ma_nguoi_dung,
            scope.chatConversationId,
          ),
        );
      });
    },
    async create(actor, input) {
      input = await prepareSession(actor.user.ma_nguoi_dung, input);
      const r = await this.confirm(actor, { slots: [input], constraints: {} });
      return r.sessions[0];
    },
    async patch(actor, id, { session: s, version }) {
      if (s.studyScope) {
        const current = await get(actor.user.ma_nguoi_dung, id);
        checkVersion(current, version);
        s = await prepareSession(actor.user.ma_nguoi_dung, s, true);
      }
      s = normalize(s);
      return mutate(actor, async (db) => {
        const b = await get(actor.user.ma_nguoi_dung, id, db);
        checkVersion(b, version);
        if (b.trang_thai !== 'planned')
          throw new AppError(409, 'SESSION_LOCKED', 'Chỉ sửa buổi chưa hoàn thành/hủy.');
        const doc = await scope(db, actor.user.ma_nguoi_dung, s);
        s.ma_mon_hoc = String(doc.ma_mon_hoc);
        await checkLesson(db, actor.user.ma_nguoi_dung, s);
        if (
          +new Date(s.bat_dau_luc) !== +new Date(b.bat_dau_luc) &&
          new Date(s.bat_dau_luc) <= clock()
        )
          throw new AppError(422, 'PAST_SESSION', 'Chọn thời gian tương lai.');
        await collision(db, actor.user.ma_nguoi_dung, [s], id);
        let ma_ke_hoach = b.ma_ke_hoach;
        const movement = moveMetadata(b, s, json(b.dieu_kien_hoc)?.sessions?.[id], clock());
        const retainsAttendance =
          b.attendance &&
          +new Date(s.bat_dau_luc) === +new Date(b.bat_dau_luc) &&
          +new Date(s.ket_thuc_luc) === +new Date(b.ket_thuc_luc) &&
          s.ma_tai_lieu === String(b.ma_tai_lieu) &&
          s.trang_bat_dau === b.trang_bat_dau &&
          s.trang_ket_thuc === b.trang_ket_thuc &&
          s.noi_dung_can_hoc === b.noi_dung_can_hoc &&
          JSON.stringify(s.lesson || null) === JSON.stringify(b.lesson || null);
        if (String(doc.ma_mon_hoc) !== String(b.ma_mon_hoc)) {
          ma_ke_hoach = await createPlan(
            db,
            actor.user.ma_nguoi_dung,
            String(doc.ma_mon_hoc),
            [s],
            {},
            id,
          );
        }
        {
          const c =
            ma_ke_hoach === b.ma_ke_hoach
              ? json(b.dieu_kien_hoc)
              : json(
                  (await sessionRepository.planConditions(db, [ma_ke_hoach]))[0][0].dieu_kien_hoc,
                );
          c.sessions[id] = {
            trang_bat_dau: s.trang_bat_dau,
            trang_ket_thuc: s.trang_ket_thuc,
            ...(s.lesson ? { lesson: s.lesson } : {}),
            ...(s.studyScope ? { studyScope: s.studyScope } : {}),
            ...(ma_ke_hoach === b.ma_ke_hoach &&
            json(b.dieu_kien_hoc)?.sessions?.[id]?.chatConversationId
              ? { chatConversationId: json(b.dieu_kien_hoc).sessions[id].chatConversationId }
              : {}),
            ...movement,
            ...(retainsAttendance ? { attendance: b.attendance } : {}),
          };
          await sessionRepository.savePlanConditions(db, [JSON.stringify(c), ma_ke_hoach]);
        }
        await sessionRepository.updateSession(db, [
          ma_ke_hoach,
          s.ma_tai_lieu,
          s.tieu_de,
          s.noi_dung_can_hoc,
          new Date(s.bat_dau_luc),
          new Date(s.ket_thuc_luc),
          s.nhac_truoc_phut,
          id,
        ]);
        return dto(await get(actor.user.ma_nguoi_dung, id, db));
      });
    },
    async status(actor, id, version, status) {
      return mutate(actor, async (db) => {
        const b = await get(actor.user.ma_nguoi_dung, id, db);
        checkVersion(b, version);
        if (status === 'completed' && b.trang_thai !== 'completed') {
          const [rows] = await sessionRepository.bestQuizScore(db, [
            actor.user.ma_nguoi_dung,
            String(id),
            sessionScopeFingerprint(b.lesson?.resources),
          ]);
          const diem_cao_nhat =
            rows[0]?.diem_cao_nhat == null ? null : Number(rows[0].diem_cao_nhat);
          if (diem_cao_nhat === null) {
            throw new AppError(
              422,
              'SESSION_QUIZ_REQUIRED',
              `Cần hoàn thành bài Quiz của buổi học với tối thiểu ${SESSION_COMPLETION_MIN_SCORE}% (${SESSION_COMPLETION_MIN_SCORE}/100 điểm) để hoàn thành buổi học.`,
              { diem_cao_nhat: null, requiredScore: SESSION_COMPLETION_MIN_SCORE },
            );
          }
          if (diem_cao_nhat < SESSION_COMPLETION_MIN_SCORE) {
            throw new AppError(
              422,
              'SESSION_SCORE_TOO_LOW',
              `Điểm Quiz cao nhất của buổi học hiện là ${Math.round(diem_cao_nhat)}% (cần tối thiểu ${SESSION_COMPLETION_MIN_SCORE}%) để hoàn thành buổi học.`,
              { diem_cao_nhat, requiredScore: SESSION_COMPLETION_MIN_SCORE },
            );
          }
        }
        if (b.trang_thai !== status) await sessionRepository.setStatus(db, [toDb(status), id]);
        return dto(await get(actor.user.ma_nguoi_dung, id, db));
      });
    },
    async retry(actor, id, input) {
      const b = await get(actor.user.ma_nguoi_dung, id);
      checkVersion(b, input.version);
      return sync(actor, id, input.intent || 'sync', input.version);
    },
    async stopSync(actor, id, version) {
      return this.retry(actor, id, { version, intent: 'delete' });
    },
    async inbox(ma_nguoi_dung, cursor) {
      return notificationInbox(pool, ma_nguoi_dung, clock(), undefined, cursor);
    },
    async read(actor, id) {
      return mutate(actor, (db) =>
        notificationInboxForDb(db, actor.user.ma_nguoi_dung, clock(), id ?? null),
      );
    },
  };
}
