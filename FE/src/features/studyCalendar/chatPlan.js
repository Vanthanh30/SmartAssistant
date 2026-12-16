import { DateTime } from 'luxon';
import { localNow, ZONE } from './dates.js';

// Deliberately bounded parsing: ask again instead of guessing missing times.
export const plain = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase();
export const isScheduleIntent = (text) =>
  /\b(len|lap|xep|tao)\s+(ke hoach\s+)?lich\s+hoc\b|\blap ke hoach hoc\b/.test(plain(text));
export const WORKLOAD_LIMITS = { sessions: { min: 1, max: 29 }, duration: { min: 15, max: 180 } };
export function workload({ sessions, duration, goal = 'Học toàn bộ tài liệu' }) {
  const count = Number(sessions),
    minutes = Number(duration);
  if (
    !Number.isInteger(count) ||
    count < WORKLOAD_LIMITS.sessions.min ||
    count > WORKLOAD_LIMITS.sessions.max
  )
    throw Error('Số buổi phải là số nguyên từ 1 đến 29.');
  if (
    !Number.isInteger(minutes) ||
    minutes < WORKLOAD_LIMITS.duration.min ||
    minutes > WORKLOAD_LIMITS.duration.max
  )
    throw Error('Mỗi buổi phải dài từ 15 đến 180 phút, nhập số phút nguyên.');
  return { sessions: count, duration: minutes, noi_dung_can_hoc: goal.trim() || 'Học toàn bộ tài liệu' };
}
export const WEEKDAYS = [
  { value: 1, label: 'T2', name: 'Thứ 2' },
  { value: 2, label: 'T3', name: 'Thứ 3' },
  { value: 3, label: 'T4', name: 'Thứ 4' },
  { value: 4, label: 'T5', name: 'Thứ 5' },
  { value: 5, label: 'T6', name: 'Thứ 6' },
  { value: 6, label: 'T7', name: 'Thứ 7' },
  { value: 7, label: 'CN', name: 'Chủ nhật' },
];

export function selectedWindows({ days, bat_dau_luc: start, ket_thuc_luc: end }) {
  if (
    !Array.isArray(days) ||
    !days.length ||
    days.some((day) => !WEEKDAYS.some((d) => d.value === day))
  )
    throw Error('Chọn ít nhất một ngày hợp lệ.');
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!clock.test(start) || !clock.test(end) || start === end)
    throw Error('Chọn giờ bắt đầu và kết thúc hợp lệ, hai mốc giờ phải khác nhau.');
  return [...new Set(days)].sort((a, b) => a - b).map((day) => ({ day, bat_dau_luc: start, ket_thuc_luc: end }));
}

// This chat allows one session per calendar day. Count only future portions
// long enough for a session, splitting overnight windows at local midnight.
// Existing sessions and busy windows are still checked by the server.
export function availableStudyDays(week, window, duration, now = localNow()) {
  const monday = DateTime.fromISO(week, { zone: ZONE }).startOf('week');
  if (!monday.isValid) return [];
  const weekEnd = +monday.plus({ weeks: 1 });
  const days = new Set();
  for (const interval of selectedWindows(window)) {
    const day = monday.plus({ days: interval.day - 1 });
    const start = DateTime.fromISO(`${day.toISODate()}T${interval.bat_dau_luc}`, { zone: ZONE });
    let end = DateTime.fromISO(`${day.toISODate()}T${interval.ket_thuc_luc}`, { zone: ZONE });
    if (+end <= +start) end = end.plus({ days: 1 });
    for (let segment = day; +segment < Math.min(+end, weekEnd); segment = segment.plus({ days: 1 })) {
      const first = Math.ceil(Math.max(+start, +segment, +now) / 60000) * 60000;
      const last = Math.min(+end, +segment.plus({ days: 1 }), weekEnd);
      if (first + duration * 60000 <= last) days.add(segment.weekday);
    }
  }
  return [...days].sort((a, b) => a - b);
}

export function suggestedStudyDays(week, sessions, window, duration, now = localNow()) {
  return availableStudyDays(week, { ...window, days: WEEKDAYS.map(day => day.value) }, duration, now)
    .slice(0, sessions);
}

export function studyWeekLabel(week) {
  const from = DateTime.fromISO(week, { zone: ZONE }).startOf('week');
  return `${from.toFormat('dd/MM/yyyy')} – ${from.plus({ days: 6 }).toFormat('dd/MM/yyyy')}`;
}

export function selectedStudyWeek(date, now = localNow()) {
  const chosen = /^\d{4}-\d{2}-\d{2}$/u.test(date)
    ? DateTime.fromISO(date, { zone: ZONE }) : null;
  if (!chosen?.isValid || !chosen.startOf('week').plus({ days: 6 }).isValid)
    throw Error('Chọn một ngày hợp lệ trong tuần muốn học.');
  const monday = chosen.startOf('week');
  const currentWeek = DateTime.fromMillis(+now, { zone: ZONE }).startOf('week');
  if (+monday < +currentWeek)
    throw Error('Tuần đã chọn đã qua. Hãy chọn tuần này hoặc một tuần trong tương lai.');
  return { week: monday.toISODate(), label: studyWeekLabel(monday.toISODate()) };
}
