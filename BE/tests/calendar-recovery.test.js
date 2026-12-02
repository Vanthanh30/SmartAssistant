import test from 'node:test';
import assert from 'node:assert/strict';
import { recoveryMetadata } from '../src/modules/studyCalendar/recovery.js';
import { decorate, dto, revision } from '../src/modules/studyCalendar/sessionMapper.js';
import { moveMetadata } from '../src/modules/studyCalendar/moveHistory.js';
import { reconcileNotifications } from '../src/modules/studyCalendar/notifications.js';
import { overdueInput } from '../src/modules/studyCalendar/schema.js';
import { studyCalendarService } from '../src/modules/studyCalendar/service.js';
import { sessionRepository } from '../src/modules/studyCalendar/sessionRepository.js';
import { authRepository } from '../src/modules/auth/repository.js';

const now = new Date('2026-12-02T13:00:00Z');
const row = {
  ma_buoi_hoc: '12', ma_ke_hoach: '2', ma_mon_hoc: '3', ma_tai_lieu: '4',
  tieu_de: 'Buổi nền tảng', noi_dung_can_hoc: 'Học các khái niệm',
  bat_dau_luc: new Date('2026-12-01T12:00:00Z'),
  ket_thuc_luc: new Date('2026-12-01T13:00:00Z'),
  trang_thai: 'planned', nhac_truoc_phut: 10,
};

test('recovery preserves source scope and distinguishes self report from completion', () => {
  const previous = { pageFrom: 1, pageTo: 5, lesson: { topics: [] }, chatConversationId: '99' };
  const metadata = recoveryMetadata(row, previous, 'attended', now);
  assert.deepEqual(metadata.lesson, previous.lesson);
  assert.equal(metadata.chatConversationId, '99');
  assert.equal(metadata.attendance.source, 'self_report');
  assert.equal(row.trang_thai, 'planned');
  assert.equal(previous.attendance, undefined);
  const decorated = decorate({ ...row, dieu_kien_hoc: { sessions: { 12: metadata } } });
  assert.equal(dto(decorated).attendance.reportedAt, now.toISOString());
  assert.notEqual(revision(decorated), revision(row));
});

test('future and already resolved sessions cannot be marked missed or attended', () => {
  for (const intent of ['attended', 'missed']) {
    for (const candidate of [
      { ...row, trang_thai: 'completed' }, { ...row, trang_thai: 'cancelled' },
      { ...row, ket_thuc_luc: new Date('2026-12-03T13:00:00Z') },
    ]) assert.throws(() => recoveryMetadata(candidate, {}, intent, now), { code: 'SESSION_NOT_OVERDUE' });
  }
});

test('attendance and missed confirmations withdraw obsolete reminders', () => {
  const session = dto(row);
  const before = reconcileNotifications({}, [session], now);
  assert.equal(before.items.some((item) => item.kind === 'missed' && !item.read), true);
  for (const next of [
    { ...session, attendance: { reportedAt: now.toISOString() } },
    { ...session, status: 'cancelled', missedAt: now.toISOString() },
  ]) {
    const after = reconcileNotifications(structuredClone(before), [next], now);
    assert.equal(after.items.every((item) => item.withdrawn && item.read), true);
  }
});

test('makeup keeps original timestamps and previous movement history', () => {
  const next = { start: '2026-12-03T12:00:00Z', end: '2026-12-03T13:00:00Z' };
  const movement = moveMetadata(row, next, {}, now);
  assert.equal(movement.moveHistory[0].reason, 'makeup');
  assert.equal(movement.moveHistory[0].from.start, row.bat_dau_luc.toISOString());
  assert.equal(movement.moveHistory[0].to.start, next.start);
});

test('overdue paging validates input and scopes lookup to the owner', async () => {
  assert.equal(overdueInput.safeParse({ page: '0' }).success, false);
  assert.equal(overdueInput.safeParse({ courseId: '1 OR 1=1' }).success, false);
  const db = { execute: async (sql, parameters) => {
    assert.deepEqual(parameters, ['7', '7', now, '3']);
    assert.match(sql, /LIMIT 51 OFFSET 50/);
    assert.match(sql, /attendance/);
    return [[]];
  } };
  await sessionRepository.overdue(db, '7', now, overdueInput.parse({ page: '2', courseId: '3' }));
});

test('service persists recovery atomically, checks versions and retains Quiz completion rule', async (t) => {
  let stored = { ...row, trang_thai: 'đã lên lịch' };
  let conditions = { sessions: { 12: { pageFrom: 1, pageTo: 5 } } };
  const transactions = [];
  const db = {
    execute: async (sql, parameters) => {
      if (sql.includes('GET_LOCK')) return [[{ acquired: 1 }]];
      if (sql.includes('RELEASE_LOCK')) return [[{}]];
      if (sql.includes('WHERE b.ma_buoi_hoc = ?')) {
        assert.deepEqual(parameters, ['12', '7', '7']);
        return [[{ ...stored, dieu_kien_hoc: conditions }]];
      }
      if (sql.includes('SELECT d.*')) return [[{ ma_tai_lieu: '4', ma_mon_hoc: '3', so_trang: 5 }]];
      throw new Error('Unexpected database operation');
    },
    beginTransaction: async () => transactions.push('begin'),
    commit: async () => transactions.push('commit'),
    rollback: async () => transactions.push('rollback'),
    release() {},
  };
  t.mock.method(authRepository, 'lockActor', async () => [[{ trang_thai: 'hoạt động', vai_tro: 'học sinh' }]]);
  t.mock.method(sessionRepository, 'planNotificationState', async () => [[]]);
  t.mock.method(sessionRepository, 'planConditions', async () => [[{ dieu_kien_hoc: conditions }]]);
  t.mock.method(sessionRepository, 'savePlanConditions', async (_, [value]) => { conditions = JSON.parse(value); });
  t.mock.method(sessionRepository, 'setStatus', async (_, [value]) => { stored.trang_thai = value; });
  t.mock.method(sessionRepository, 'bestQuizScore', async () => [[{ best_score: 60 }]]);
  const service = studyCalendarService({ getConnection: async () => db }, { DB_NAME: 'calendar_recovery_fixture' }, {
    adapter: {}, clock: () => now, planLessons: async () => [], outlines: {},
  });
  const actor = { user: { id: '7' }, tokenExpiresAt: Date.now() + 60000, tokenIssuedAt: Date.now(), sessionNonce: 'fixture' };
  const version = revision(decorate({ ...stored, dieu_kien_hoc: conditions }));
  await assert.rejects(() => service.recover(actor, '12', version + 1, 'attended'), { code: 'STALE_VERSION' });
  const attended = await service.recover(actor, '12', version, 'attended');
  assert.equal(attended.status, 'planned');
  assert.equal(attended.attendance.source, 'self_report');
  assert.equal(conditions.sessions[12].pageTo, 5);
  await assert.rejects(() => service.status(actor, '12', attended.version, 'completed'), { code: 'SESSION_SCORE_TOO_LOW' });
  const missed = await service.recover(actor, '12', attended.version, 'missed');
  assert.equal(missed.status, 'cancelled');
  assert.equal(missed.missedAt, now.toISOString());
  assert.deepEqual(transactions, ['begin', 'rollback', 'begin', 'commit', 'begin', 'rollback', 'begin', 'commit']);

  // Makeup edits the same row, rechecks collisions and retains source/chat scope.
  stored = { ...row, trang_thai: 'đã lên lịch' };
  conditions = { sessions: { 12: { pageFrom: 1, pageTo: 5, chatConversationId: '99', attendance: attended.attendance } } };
  const editVersion = revision(decorate({ ...stored, dieu_kien_hoc: conditions }));
  const next = { requestId: 'a28bfd79-fce0-4bd0-9df8-f214ff63f230', courseId: '3',
    documentId: '4', pageFrom: 1, pageTo: 5, title: row.tieu_de, goal: row.noi_dung_can_hoc,
    start: '2026-12-03T12:00:00Z', end: '2026-12-03T13:00:00Z', reminderMinutes: 10 };
  const occupied = t.mock.method(sessionRepository, 'range', async () => [[{
    ...stored, ma_buoi_hoc: '14', trang_thai: 'hoàn thành', bat_dau_luc: new Date(next.start), ket_thuc_luc: new Date(next.end),
  }]]);
  await assert.rejects(() => service.patch(actor, '12', { version: editVersion, session: next }), { code: 'CALENDAR_CONFLICT' });
  occupied.mock.mockImplementation(async () => [[]]);
  t.mock.method(sessionRepository, 'updateSession', async (_, values) => {
    assert.equal(values.at(-1), '12');
    stored = { ...stored, bat_dau_luc: values[4], ket_thuc_luc: values[5] };
  });
  const makeup = await service.patch(actor, '12', { version: editVersion, session: next });
  assert.equal(makeup.id, '12');
  assert.equal(makeup.documentId, '4');
  assert.equal(makeup.attendance, null);
  assert.equal(conditions.sessions[12].chatConversationId, '99');
  assert.equal(makeup.moveHistory[0].reason, 'makeup');
  assert.equal(makeup.moveHistory[0].from.start, row.bat_dau_luc.toISOString());
});
