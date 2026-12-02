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
  return { sessions: count, duration: minutes, goal: goal.trim() || 'Học toàn bộ tài liệu' };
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

export function selectedWindows({ days, start, end }) {
  if (
    !Array.isArray(days) ||
    !days.length ||
    days.some((day) => !WEEKDAYS.some((d) => d.value === day))
  )
    throw Error('Chọn ít nhất một ngày hợp lệ.');
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!clock.test(start) || !clock.test(end) || start === end)
    throw Error('Chọn giờ bắt đầu và kết thúc hợp lệ, hai mốc giờ phải khác nhau.');
  return [...new Set(days)].sort((a, b) => a - b).map((day) => ({ day, start, end }));
}
