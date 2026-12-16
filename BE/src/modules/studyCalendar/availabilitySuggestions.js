import { addDays, dayAt } from '../../helpers/time.js';
import { suggest } from './scheduler.js';

const complete = (result) => !result.errors.length && result.summary.every((goal) => !goal.missing);
const clockAt = (value) => new Date(+new Date(value) + 7 * 60 * 60000).toISOString().slice(11, 16);
const slotWindow = (slot) => ({
  day: new Date(`${dayAt(slot.bat_dau_luc)}T00:00:00Z`).getUTCDay() || 7,
  bat_dau_luc: clockAt(slot.bat_dau_luc),
  ket_thuc_luc: clockAt(slot.ket_thuc_luc),
});

// Suggestions extend availability only after the user accepts them. Reuse the
// scheduler so busy hours, saved sessions, breaks and daily limits stay identical.
export function availabilityReport(plan, existing, now = new Date()) {
  const current = suggest(plan, existing, now);
  const { summary, errors, serverNow } = current;
  const alternatives = [];
  if (complete(current) || errors.length) return { summary, errors, serverNow, alternatives };

  const patterns = [
    ...new Map(plan.free.map(({ start, end }) => [`${start}:${end}`, { start, end }])).values(),
  ];
  const expanded = {
    ...plan,
    free: patterns.flatMap((pattern) =>
      Array.from({ length: 7 }, (_, i) => ({ ...pattern, day: i + 1 })),
    ),
    locked: current.slots,
  };
  const replacement = suggest(expanded, existing, now);
  if (complete(replacement)) {
    const additions = replacement.slots.slice(current.slots.length);
    const free = [...plan.free, ...additions.map(slotWindow)];
    if (free.length <= 42 && complete(suggest({ ...plan, free }, existing, now))) {
      alternatives.push({ kind: 'additional-days', week: plan.week, free, slots: additions });
    }
  }

  // This flow creates one week's plan. Moving to another week therefore moves
  // the whole draft, explicitly; it must not silently split it across weeks.
  if (!alternatives.length && !plan.locked.length && !plan.studyFrom && !plan.studyTo) {
    const week = addDays(plan.week, 7);
    const free = plan.free;
    let moved = suggest({ ...plan, week, free }, existing, now);
    let proposedFree = free;
    if (!complete(moved)) {
      moved = suggest({ ...expanded, week, locked: [] }, existing, now);
      proposedFree = moved.slots.map(slotWindow);
    }
    if (complete(moved) && proposedFree.length <= 42)
      alternatives.push({ kind: 'next-week', week, free: proposedFree, slots: moved.slots });
  }
  return { summary, errors, serverNow, alternatives };
}
