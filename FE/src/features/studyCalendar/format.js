// Global reminder UI does not need to load the calendar's Luxon dependency.
const TZ = "Asia/Ho_Chi_Minh";

const formatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TZ,
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeOnlyFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dayMonthFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TZ,
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});

export const when = (value) => formatter.format(new Date(value));

export function friendlySessionTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const time = timeOnlyFormatter.format(date);
  const now = new Date();
  const todayKey = dateKeyFormatter.format(now);
  const tomorrowKey = dateKeyFormatter.format(
    new Date(now.getTime() + 86400000),
  );
  const yesterdayKey = dateKeyFormatter.format(
    new Date(now.getTime() - 86400000),
  );
  const targetKey = dateKeyFormatter.format(date);

  if (targetKey === todayKey) return `${time} hôm nay`;
  if (targetKey === tomorrowKey) return `${time} ngày mai`;
  if (targetKey === yesterdayKey) return `${time} hôm qua`;
  return `${time} ${dayMonthFormatter.format(date)}`;
}

export function relativeTime(value) {
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();
  if (!Number.isFinite(diffMs)) return "";
  if (diffMs < 0) {
    const mins = Math.max(1, Math.round(-diffMs / 60000));
    if (mins < 60) return `Còn ${mins} phút`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `Còn ${hours} giờ`;
    return `Còn ${Math.round(hours / 24)} ngày`;
  }
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Vừa xong";
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Hôm qua";
  if (days < 7) return `${days} ngày trước`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} tuần trước`;
  return `${Math.max(1, Math.floor(days / 30))} tháng trước`;
}
