export const sessionStates = {
  planned: { state: "planned", label: "Chưa học", color: "#315fa5", description: "Chưa có xác nhận đã học." },
  overdue: { state: "overdue", label: "Quá hạn · chờ xác nhận", color: "#7c3aed", description: "Đã qua giờ kết thúc, chưa cập nhật việc học." },
  awaiting_quiz: { state: "awaiting_quiz", label: "Đã xác nhận học", color: "#167b85", description: "Bạn xác nhận đã học; cần Quiz đạt ít nhất 70% để hoàn thành." },
  completed: { state: "completed", label: "Đã hoàn thành", color: "#227a52", description: "Đã được ghi nhận hoàn thành buổi học." },
  moved: { state: "moved", label: "Đã dời lịch", color: "#a85c0a", description: "Đã đổi giờ; buổi học vẫn cần hoàn thành." },
  missed: { state: "missed", label: "Đã bỏ lỡ", color: "#6b6475", description: "Bạn xác nhận bỏ qua buổi đã quá hạn." },
  cancelled: { state: "cancelled", label: "Đã hủy", color: "#c73b46", description: "Buổi đã hủy, không còn trong kế hoạch học." },
};

export function isOverdue(session, now = Date.now()) {
  return session.status === "planned" && !session.attendance &&
    new Date(session.end).getTime() <= new Date(now).getTime();
}

export function sessionAppearance(session, now = Date.now()) {
  if (session.status === "cancelled" && session.missedAt)
    return sessionStates.missed;
  if (session.status === "cancelled")
    return sessionStates.cancelled;
  if (session.status === "completed")
    return sessionStates.completed;
  if (session.attendance)
    return sessionStates.awaiting_quiz;
  if (isOverdue(session, now))
    return sessionStates.overdue;
  if (session.movedAt)
    return sessionStates.moved;
  return sessionStates.planned;
}
