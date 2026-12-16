import { createHash } from 'node:crypto';
import {
  at,
  addDays,
  dayAt,
  weekBounds,
  windows,
  overlap,
  minute,
  iso,
} from '../../helpers/time.js';
const priority = { high: 0, normal: 1, low: 2 };
function idFor(value) {
  const h = createHash('sha256').update(value).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export function availability(plan) {
  const free = windows(plan.week, plan.free).filter(
    (range) =>
      (!plan.studyFrom || range.bat_dau_luc >= at(plan.studyFrom)) &&
      (!plan.studyTo || range.ket_thuc_luc <= at(addDays(plan.studyTo, 1))),
  );
  const busy = windows(plan.week, plan.busy);
  for (const ex of plan.exceptions)
    busy.push(
      ...(ex.allDay
        ? [{ bat_dau_luc: at(ex.date), ket_thuc_luc: at(addDays(ex.date, 1)) }]
        : windows(plan.week, [ex])),
    );
  return { free, busy };
}
export function dailyUsage(sessions, day) {
  const frame = { bat_dau_luc: at(day), ket_thuc_luc: at(addDays(day, 1)) };
  const active = sessions.filter(
    (s) => s.trang_thai !== 'cancelled' && s.trang_thai !== 'completed' && overlap(s, frame),
  );
  return {
    count: active.length,
    minutes: active.reduce(
      (sum, s) =>
        sum +
        (Math.min(+new Date(s.ket_thuc_luc), +frame.ket_thuc_luc) -
          Math.max(+new Date(s.bat_dau_luc), +frame.bat_dau_luc)) /
          minute,
      0,
    ),
  };
}
export function validateDraft(plan, slots, existing, now = new Date()) {
  const { from, to } = weekBounds(plan.week);
  const { free, busy } = availability(plan);
  const errors = [];
  const all = [...existing.filter((s) => s.trang_thai === 'planned'), ...slots];
  for (const slot of slots) {
    const bad = (code, message) => errors.push({ requestId: slot.requestId, code, message });
    if (
      +new Date(slot.bat_dau_luc) < +now ||
      +new Date(slot.bat_dau_luc) < +from ||
      +new Date(slot.ket_thuc_luc) > +to
    )
      bad('TIME', 'Buổi phải ở tương lai và trong tuần đã chọn.');
    if (all.some((other) => other !== slot && overlap(slot, other)))
      bad('CONFLICT', 'Trùng với một buổi học khác.');
    const outside =
      !free.some(
        (range) =>
          +new Date(slot.bat_dau_luc) >= +range.bat_dau_luc &&
          +new Date(slot.ket_thuc_luc) <= +range.ket_thuc_luc,
      ) || busy.some((range) => overlap(slot, range));
    if (outside && !slot.exceptionConfirmed)
      bad('AVAILABILITY', 'Ngoài giờ rảnh hoặc trùng giờ bận; cần xác nhận ngoại lệ.');
    for (
      let day = dayAt(slot.bat_dau_luc);
      at(day) < new Date(slot.ket_thuc_luc);
      day = addDays(day, 1)
    ) {
      const usage = dailyUsage(all, day);
      if (usage.count > plan.maxSessionsPerDay || usage.minutes > plan.maxMinutesPerDay)
        bad('DAILY_LIMIT', 'Vượt giới hạn số buổi/phút trong ngày.');
    }
    if (
      all.some(
        (other) =>
          other !== slot &&
          !overlap(slot, other) &&
          Math.min(
            Math.abs(+new Date(slot.bat_dau_luc) - +new Date(other.ket_thuc_luc)),
            Math.abs(+new Date(other.bat_dau_luc) - +new Date(slot.ket_thuc_luc)),
          ) <
            plan.breakMinutes * minute,
      )
    )
      bad('BREAK', 'Chưa đủ thời gian nghỉ giữa hai buổi.');
  }
  return errors;
}
export function suggest(plan, existing = [], now = new Date()) {
  const { from, to } = weekBounds(plan.week);
  const { free, busy } = availability(plan);
  const locked = plan.locked.map((s) => ({ ...s }));
  const slots = [...locked];
  const lockedErrors = validateDraft(plan, locked, existing, now);
  const counts = new Map(
    plan.goals.map((g) => [
      g.ma_mon_hoc,
      locked.filter((s) => s.ma_mon_hoc === g.ma_mon_hoc).length,
    ]),
  );
  const taken = [...existing.filter((s) => s.trang_thai === 'planned'), ...slots];
  let lastCourse = null;
  while (slots.length < 60) {
    const options = [];
    for (const [goalIndex, goal] of plan.goals.entries()) {
      if ((counts.get(goal.ma_mon_hoc) || 0) >= goal.sessions) continue;
      for (const range of free) {
        const first = Math.ceil(Math.max(+range.bat_dau_luc, +from, +now) / minute) * minute;
        const last = Math.min(+range.ket_thuc_luc, +to);
        for (let start = first; start + goal.duration * minute <= last; start += 5 * minute) {
          const day = dayAt(start);
          const end = start + goal.duration * minute;
          if (end > +at(addDays(day, 1))) continue;
          const candidate = { bat_dau_luc: new Date(start), ket_thuc_luc: new Date(end) };
          if (
            busy.some((b) => overlap(candidate, b)) ||
            taken.some(
              (b) =>
                start < +new Date(b.ket_thuc_luc) + plan.breakMinutes * minute &&
                end > +new Date(b.bat_dau_luc) - plan.breakMinutes * minute,
            )
          )
            continue;
          const usage = dailyUsage(taken, day);
          if (
            usage.count >= plan.maxSessionsPerDay ||
            usage.minutes + goal.duration > plan.maxMinutesPerDay
          )
            continue;
          const hour = Number(new Date(start + 7 * 60 * minute).toISOString().slice(11, 13));
          const preferred =
            plan.preferred === 'none' ||
            (plan.preferred === 'morning'
              ? hour >= 6 && hour < 12
              : plan.preferred === 'afternoon'
                ? hour >= 12 && hour < 18
                : hour >= 18);
          options.push({
            goalConfig: goal,
            goalIndex,
            bat_dau_luc: start,
            ket_thuc_luc: end,
            score:
              priority[goal.priority] * 100 +
              usage.count * 10 +
              (preferred ? 0 : 3) +
              (plan.alternate && lastCourse === goal.ma_mon_hoc ? 2 : 0),
          });
          if (preferred) break;
          // Also consider the preferred band inside a continuous free window;
          // choosing only its first minute would ignore the user's preference.
          const target = +at(
            day,
            { morning: '06:00', afternoon: '12:00', evening: '18:00' }[plan.preferred],
          );
          if (start < target) {
            start = target - 5 * minute;
            continue;
          }
          break;
        }
      }
    }
    options.sort(
      (a, b) => a.score - b.score || a.bat_dau_luc - b.bat_dau_luc || a.goalIndex - b.goalIndex,
    );
    const best = options[0];
    if (!best) break;
    const slot = {
      requestId: idFor(`${plan.week}:${best.goalIndex}:${best.bat_dau_luc}:${best.ket_thuc_luc}`),
      ma_mon_hoc: best.goalConfig.ma_mon_hoc,
      tieu_de: best.goalConfig.noi_dung_can_hoc.slice(0, 200) || 'Buổi học',
      noi_dung_can_hoc: best.goalConfig.noi_dung_can_hoc,
      bat_dau_luc: iso(best.bat_dau_luc),
      ket_thuc_luc: iso(best.ket_thuc_luc),
      nhac_truoc_phut: plan.nhac_truoc_phut,
      googleSync: plan.googleSync,
      locked: false,
      exceptionConfirmed: false,
      reason:
        'Trong giờ rảnh đã khai báo, không trùng giờ bận/lịch thật; ưu tiên và cân bằng số buổi theo ngày.',
    };
    slots.push(slot);
    taken.push(slot);
    lastCourse = slot.ma_mon_hoc;
    counts.set(slot.ma_mon_hoc, (counts.get(slot.ma_mon_hoc) || 0) + 1);
  }
  const summary = plan.goals.map((goal) => ({
    ma_mon_hoc: goal.ma_mon_hoc,
    requested: goal.sessions,
    scheduled: counts.get(goal.ma_mon_hoc) || 0,
    missing: Math.max(0, goal.sessions - (counts.get(goal.ma_mon_hoc) || 0)),
    missingMinutes: Math.max(0, goal.sessions - (counts.get(goal.ma_mon_hoc) || 0)) * goal.duration,
  }));
  return { slots, summary, errors: lockedErrors, serverNow: iso(now) };
}
