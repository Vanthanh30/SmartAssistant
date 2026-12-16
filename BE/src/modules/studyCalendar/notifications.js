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
    .update(
      JSON.stringify([
        s.ma_buoi_hoc,
        s.tieu_de,
        s.noi_dung_can_hoc,
        s.bat_dau_luc,
        s.ket_thuc_luc,
        s.nhac_truoc_phut,
      ]),
    )
    .digest('hex')
    .slice(0, 24);

export function reconcileNotifications(previous = {}, sessions, now) {
  const items = (previous.items || []).filter((n) => +new Date(n.dueAt) >= +now - retention);
  const snapshots = {};
  for (const session of sessions) {
    const contentKey = reminderKey(session),
      old = previous.sessions?.[session.ma_buoi_hoc];
    const changed = old && old.key !== contentKey;
    const generation =
      (old?.generation || 0) +
      (changed || (old && old.trang_thai !== 'planned' && session.trang_thai === 'planned')
        ? 1
        : 0);
    const key = generation
      ? createHash('sha256').update(`${contentKey}:${generation}`).digest('hex').slice(0, 24)
      : contentKey;
    snapshots[session.ma_buoi_hoc] = {
      key: contentKey,
      generation,
      trang_thai: session.trang_thai,
    };
    for (const item of items.filter((n) => n.session.ma_buoi_hoc === session.ma_buoi_hoc)) {
      if (
        (changed || session.trang_thai !== 'planned' || session.attendance) &&
        ['before', 'start', 'missed', 'moved'].includes(item.kind)
      ) {
        item.read = true;
        item.withdrawn = true;
      }
    }
    const add = (kind, dueAt) => {
      if (+dueAt > +now || +dueAt < +now - retention) return;
      const id = `${session.ma_buoi_hoc}:${key}:${kind}`;
      if (!items.some((n) => n.id === id))
        items.push({
          id,
          kind,
          tieu_de: session.tieu_de,
          session: {
            ma_buoi_hoc: session.ma_buoi_hoc,
            ma_mon_hoc: session.ma_mon_hoc,
            tieu_de: session.tieu_de,
            bat_dau_luc: session.bat_dau_luc,
            ket_thuc_luc: session.ket_thuc_luc,
            trang_thai: session.trang_thai,
            version: session.version,
          },
          dueAt: new Date(dueAt).toISOString(),
          ngay_tao: now.toISOString(),
          read: false,
        });
    };
    if (
      old &&
      session.trang_thai === 'cancelled' &&
      old.trang_thai !== 'cancelled' &&
      !session.missedAt
    )
      add('cancelled', now);
    if (changed && session.trang_thai === 'planned') add('moved', now);
    if (session.trang_thai !== 'planned' || session.attendance) continue;
    const start = +new Date(session.bat_dau_luc),
      end = +new Date(session.ket_thuc_luc);
    // Do not create stale start toasts when catching up on missed sessions.
    if (end <= +now) {
      for (const item of items.filter(
        (n) =>
          n.session.ma_buoi_hoc === session.ma_buoi_hoc && ['before', 'start'].includes(n.kind),
      )) {
        item.read = true;
        item.withdrawn = true;
      }
      add('missed', new Date(end));
    } else {
      if (session.nhac_truoc_phut > 0)
        add('before', new Date(start - session.nhac_truoc_phut * 60000));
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
export async function notificationInbox(pool, ma_nguoi_dung, now = new Date(), readId, cursor) {
  return withOwnerLock(pool, ma_nguoi_dung, (db) =>
    transaction(db, () => notificationInboxForDb(db, ma_nguoi_dung, now, readId, cursor)),
  );
}

export async function notificationInboxForDb(db, ma_nguoi_dung, now, readId, cursor) {
  const [plans] = await sessionRepository.planNotificationState(db, ma_nguoi_dung);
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
      sessions.filter((s) => s.ten_mon_hoc).map((s) => [s.ma_buoi_hoc, s.ten_mon_hoc]),
    );
    const titleBySessionId = new Map(sessions.map((s) => [s.ma_buoi_hoc, s.tieu_de]));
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
        const ten_mon_hoc =
          item.session?.ten_mon_hoc || courseBySessionId.get(item.session?.ma_buoi_hoc);
        const latestTitle = titleBySessionId.get(item.session?.ma_buoi_hoc) || item.tieu_de;
        return {
          ...item,
          tieu_de: latestTitle,
          session: {
            ...item.session,
            tieu_de: latestTitle,
            ...(ten_mon_hoc ? { ten_mon_hoc } : {}),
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
