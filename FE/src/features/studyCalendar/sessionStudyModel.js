export const sessionStudyPath = (id) =>
  `/app/study-calendar/sessions/${encodeURIComponent(String(id))}`;

// Older saved sessions already carry an authorized PDF range. They can be read
// and practised without claiming that an AI lesson was generated for them.
export function sessionStudyModel(session) {
  if (session.lesson?.resources?.length)
    return { ...session.lesson, prepared: true };
  const duration = Math.max(
    1,
    Math.round((new Date(session.ket_thuc_luc) - new Date(session.bat_dau_luc)) / 60000),
  );
  const from = Number(session.trang_bat_dau),
    to = Number(session.trang_ket_thuc);
  const validScope =
    session.ma_tai_lieu &&
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from > 0 &&
    to >= from;
  const pageSpan = validScope ? Math.max(1, to - from + 1) : 1;
  return {
    prepared: false,
    objectives: [session.noi_dung_can_hoc || session.tieu_de || "Học nội dung đã lên lịch."],
    topics: [],
    activities: [
      {
        kind: "read",
        minutes: duration,
        instruction:
          "Đọc và ghi lại các ý chính trong phạm vi tài liệu của buổi học. Sau đó dùng quiz hoặc flashcard để tự kiểm tra.",
      },
    ],
    resources: validScope
      ? [
          {
            ma_tai_lieu: String(session.ma_tai_lieu),
            trang_bat_dau: from,
            trang_ket_thuc: to,
            ten_tai_lieu: "Tài liệu của buổi học",
            chunkIds: [],
          },
        ]
      : [],
    quizCount: Math.max(4, Math.min(20, Math.round(pageSpan * 2))),
    flashcardCount: Math.max(4, Math.min(20, Math.round(pageSpan * 2.5))),
  };
}
