export const sessionStates = {
  planned: { state: "planned", label: "Chưa học", color: "#315fa5" },
  overdue: { state: "overdue", label: "Quá hạn · chờ xác nhận", color: "#7c3aed" },
  awaiting_quiz: { state: "awaiting_quiz", label: "Đã xác nhận học", color: "#167b85" },
  completed: { state: "completed", label: "Đã hoàn thành", color: "#227a52" },
  moved: { state: "moved", label: "Đã dời lịch", color: "#a85c0a" },
  missed: { state: "missed", label: "Đã bỏ lỡ", color: "#6b6475" },
  cancelled: { state: "cancelled", label: "Đã hủy", color: "#c73b46" },
};

export function isOverdue(session, now = Date.now()) {
  return session.trang_thai === "planned" && !session.attendance &&
    new Date(session.ket_thuc_luc).getTime() <= new Date(now).getTime();
}

export function sessionAppearance(session, now = Date.now()) {
  if (session.trang_thai === "cancelled" && session.missedAt)
    return sessionStates.missed;
  if (session.trang_thai === "cancelled")
    return sessionStates.cancelled;
  if (session.trang_thai === "completed")
    return sessionStates.completed;
  if (session.attendance)
    return sessionStates.awaiting_quiz;
  if (isOverdue(session, now))
    return sessionStates.overdue;
  if (session.movedAt)
    return sessionStates.moved;
  return sessionStates.planned;
}
