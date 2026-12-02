import { deliverStudyPush } from './push.js';
import { createHash } from 'node:crypto';
import { withOwnerLock, transaction } from './locks.js';
import { json, missing } from '../../shared/repository.js';
import { decorate, dto } from './sessionMapper.js';
import { sessionRepository } from './sessionRepository.js';
import { tables } from '../../shared/baseRepository.js';

const retention = 30 * 86400000;
// Keep reminderKey identical across API and worker processes so snapshots never diverge.
export const reminderKey = (s) =>
  createHash('sha256')
    .update(JSON.stringify([s.id, s.title, s.goal, s.start, s.end, s.reminderMinutes]))
    .digest('hex')
    .slice(0, 24);

export function reconcileNotifications(previous = {}, sessions, now) {
  const items = (previous.items || []).filter((n) => +new Date(n.dueAt) >= +now - retention);
  const snapshots = {};
  for (const session of sessions) {
    const contentKey = reminderKey(session),
      old = previous.sessions?.[session.id];
    const changed = old && old.key !== contentKey;
    const generation =
      (old?.generation || 0) +
      (changed || (old && old.status !== 'planned' && session.status === 'planned') ? 1 : 0);
    const key = generation
      ? createHash('sha256').update(`${contentKey}:${generation}`).digest('hex').slice(0, 24)
      : contentKey;
    snapshots[session.id] = { key: contentKey, generation, status: session.status };
    for (const item of items.filter((n) => n.session.id === session.id)) {
      if (
        (changed || session.status !== 'planned' || session.attendance) &&
        ['before', 'start', 'missed', 'moved'].includes(item.kind)
      ) {
        item.read = true;
        item.withdrawn = true;
      }
    }
    const add = (kind, dueAt) => {
      if (+dueAt > +now || +dueAt < +now - retention) return;
      const id = `${session.id}:${key}:${kind}`;
      if (!items.some((n) => n.id === id))
        items.push({
          id,
          kind,
          title: session.title,
          session: {
            id: session.id,
            courseId: session.courseId,
            title: session.title,
            start: session.start,
            end: session.end,
            status: session.status,
            version: session.version,
          },
          dueAt: new Date(dueAt).toISOString(),
          createdAt: now.toISOString(),
          read: false,
        });
    };
    if (old && session.status === 'cancelled' && old.status !== 'cancelled' && !session.missedAt) add('cancelled', now);
    if (changed && session.status === 'planned') add('moved', now);
    if (session.status !== 'planned' || session.attendance) continue;
    const start = +new Date(session.start),
      end = +new Date(session.end);
    // Do not create stale start toasts when catching up on missed sessions.
    if (end <= +now) {
      for (const item of items.filter(
        (n) => n.session.id === session.id && ['before', 'start'].includes(n.kind),
      )) {
        item.read = true;
        item.withdrawn = true;
      }
      add('missed', new Date(end));
    } else {
      if (session.reminderMinutes > 0)
        add('before', new Date(start - session.reminderMinutes * 60000));
      add('start', new Date(start));
    }
  }
  return {
    sessions: snapshots,
    items: items
      .sort((a, b) => b.dueAt.localeCompare(a.dueAt) || a.id.localeCompare(b.id))
      .slice(0, 200),
  };
}

// Keep the ERD unchanged: each plan owns its durable notification log.
// Calendar mutations and this worker share the same owner lock and row locks.
export async function notificationInbox(pool, owner, now = new Date(), readId, cursor) {
  return withOwnerLock(pool, owner, (db) =>
    transaction(db, () => notificationInboxForDb(db, owner, now, readId, cursor)),
  );
}

export async function notificationInboxForDb(db, owner, now, readId, cursor) {
  const [plans] = await sessionRepository.planNotificationState(db, owner);
  const all = [];
  let found = false;
  for (const plan of plans) {
    const conditions = json(plan.dieu_kien_hoc) || {};
    const [rows] = await sessionRepository.planSessionsForNotifications(
      db,
      plan.ma_ke_hoach,
      new Date(+now - retention),
    );
    const sessions = rows.map((b) => dto(decorate({ ...b, dieu_kien_hoc: conditions })));
    const courseBySessionId = new Map(
      sessions.filter((s) => s.courseName).map((s) => [s.id, s.courseName]),
    );
    const titleBySessionId = new Map(sessions.map((s) => [s.id, s.title]));
    const state = reconcileNotifications(
      structuredClone(conditions.notifications || {}),
      sessions,
      now,
    );
    for (const item of state.items) {
      if (readId === null || item.id === readId) {
        item.read = true;
        found = true;
      }
    }
    if (JSON.stringify(state) !== JSON.stringify(conditions.notifications)) {
      conditions.notifications = state;
      await tables.plans.updateById(db, plan.ma_ke_hoach, {
        dieu_kien_hoc: JSON.stringify(conditions),
      });
    }
    all.push(
      ...state.items.map((item) => {
        const courseName = item.session?.courseName || courseBySessionId.get(item.session?.id);
        const latestTitle = titleBySessionId.get(item.session?.id) || item.title;
        return {
          ...item,
          title: latestTitle,
          session: {
            ...item.session,
            title: latestTitle,
            ...(courseName ? { courseName } : {}),
          },
        };
      }),
    );
  }
  if (readId && !found) throw missing();
  all.sort((a, b) => b.dueAt.localeCompare(a.dueAt) || a.id.localeCompare(b.id));
  const unreadCount = all.filter((n) => !n.read).length;
  const offset = cursor ? all.findIndex((n) => n.id === cursor) + 1 : 0;
  const notifications = all.slice(offset, offset + 20);
  return {
    mode: 'persistent',
    notifications,
    unreadCount,
    nextCursor: offset + 20 < all.length ? notifications.at(-1)?.id : null,
    serverNow: now.toISOString(),
  };
}

export async function generateStudyNotifications(pool, config = {}) {
  let after = '0';
  for (;;) {
    const [owners] = await sessionRepository.distinctPlanOwnersAfter(pool, after);
    if (!owners.length) break;
    for (const { ma_nguoi_dung: owner } of owners) {
      try {
        const inbox = await notificationInbox(pool, String(owner));
        await withOwnerLock(pool, `${owner}:push`, () =>
          deliverStudyPush(pool, String(owner), inbox, config),
        );
      } catch (error) {
        if (error.code !== 'CALENDAR_BUSY') throw error;
      }
    }
    after = String(owners.at(-1).ma_nguoi_dung);
  }
}
