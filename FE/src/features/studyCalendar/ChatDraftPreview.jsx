import { LessonContent } from "./LessonContent.jsx";
import { DateTime } from "luxon";
import { Button } from "../../components/ui/Button.jsx";
import { ZONE } from "./dates.js";

export function ChatDraftPreview({
  proposal,
  onChange,
  disabled,
  onConfirm,
  onRestart,
}) {
  const patch = (id, key, value) =>
    onChange({
      ...proposal,
      slots: proposal.slots.map((s) =>
        s.requestId === id ? { ...s, [key]: value } : s,
      ),
    });
  const time = (value) =>
    DateTime.fromISO(value, { zone: ZONE }).toFormat("yyyy-MM-dd'T'HH:mm");
  const requested = proposal.constraints.goals.reduce((total, goal) => total + goal.sessions, 0);
  const missing = Math.max(0, requested - proposal.slots.length);
  return (
    <section className="chat-draft-preview" aria-label="Bản nháp lịch học">
      <h3>Bản nháp · {proposal.slots.length}/{requested} buổi</h3>
      {missing > 0 && <p role="status">Còn thiếu {missing} buổi so với yêu cầu {requested} buổi. Hãy điều chỉnh giờ rảnh để xếp đủ; số buổi yêu cầu chưa bị giảm.</p>}
      {proposal.unscheduledLessons?.length > 0 && (
        <p role="status">
          Chưa xếp được giờ cho:{" "}
          {proposal.unscheduledLessons.map((s) => s.tieu_de).join("; ")}. Hãy thêm
          giờ rảnh hoặc dành nội dung này cho tuần sau.
        </p>
      )}
      {proposal.coverage?.map((report) => (
        <div className="session-notice" key={report.ma_mon_hoc}>
          <strong>
            Đã phân bổ {report.selectedParts ? 'các phần đã chọn từ' : 'toàn bộ nguồn của'} {report.documents.length} tài liệu vào{" "}
            {proposal.slots.length} buổi.
          </strong>
          <ul>
            {report.documents.map((d) => (
              <li key={d.ma_tai_lieu}>
                {d.ten_tai_lieu}: {d.covered}/{d.total} phần nội dung đã phân bổ
              </li>
            ))}
          </ul>
          <p>
            Đây là độ bao phủ nguồn đã xử lý, không phải cam kết thành thạo mọi
            kiến thức trong thời lượng đã chọn.
          </p>
        </div>
      ))}
      <p className="hint">
        Chưa lưu vào lịch học, chưa tạo nhắc hay sự kiện Google. Xem và chỉnh
        giờ bên dưới, rồi bấm xác nhận. Bạn có thể chọn giờ tùy ý, không cần
        khai báo lại giờ rảnh. Chỉ tránh trùng các buổi trong bản nháp và lịch
        đã có.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
      >
        <fieldset disabled={disabled}>
          {proposal.slots.map((s, i) => (
            <div className="chat-draft-slot" key={s.requestId}>
              <label>
                Nội dung buổi {i + 1}
                <input
                  required
                  maxLength={200}
                  value={s.tieu_de}
                  onChange={(e) => patch(s.requestId, "title", e.target.value)}
                />
              </label>
              <label>
                Bắt đầu buổi {i + 1}
                <input
                  required
                  type="datetime-local"
                  value={time(s.bat_dau_luc)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const durMin = Math.max(
                      15,
                      Math.round((new Date(s.ket_thuc_luc) - new Date(s.bat_dau_luc)) / 60000),
                    );
                    const nextStartDt = DateTime.fromISO(e.target.value, {
                      zone: ZONE,
                    });
                    if (!nextStartDt.isValid) return;
                    const nextStartIso = nextStartDt.toUTC().toISO();
                    const nextEndIso = nextStartDt
                      .plus({ minutes: durMin })
                      .toUTC()
                      .toISO();
                    onChange({
                      ...proposal,
                      slots: proposal.slots.map((v) =>
                        v.requestId === s.requestId
                          ? { ...v, bat_dau_luc: nextStartIso, ket_thuc_luc: nextEndIso }
                          : v,
                      ),
                    });
                  }}
                />
              </label>
              <label>
                Kết thúc buổi {i + 1}
                <input
                  required
                  type="datetime-local"
                  value={time(s.ket_thuc_luc)}
                  onChange={(e) => {
                    if (e.target.value)
                      patch(
                        s.requestId,
                        "ket_thuc_luc",
                        DateTime.fromISO(e.target.value, { zone: ZONE })
                          .toUTC()
                          .toISO(),
                      );
                  }}
                />
              </label>
              <details>
                <summary>Kiến thức, hoạt động và nguồn buổi học</summary>
                <LessonContent
                  lesson={s.lesson}
                  onChange={(lesson) =>
                    onChange({
                      ...proposal,
                      slots: proposal.slots.map((v) =>
                        v.requestId === s.requestId
                          ? { ...v, lesson, noi_dung_can_hoc: lesson.objectives.join("\n") }
                          : v,
                      ),
                    })
                  }
                />
              </details>
              <Button
                disabled={proposal.slots.length === 1}
                onClick={() =>
                  onChange({
                    ...proposal,
                    slots: proposal.slots.filter(
                      (v) => v.requestId !== s.requestId,
                    ),
                  })
                }
              >
                Bỏ buổi {i + 1}
              </Button>
            </div>
          ))}
        </fieldset>
        <div className="actions">
          <Button type="submit" variant="primary" disabled={disabled}>
            Xác nhận lưu {proposal.slots.length} buổi
          </Button>
          <Button disabled={disabled} onClick={onRestart}>
            Đổi giờ rảnh
          </Button>
        </div>
      </form>
      <p className="hint">
        Sau khi lưu, bấm Đồng bộ Google Calendar trên trang Lịch học để gửi tất
        cả buổi đã chọn một lần. Việc lưu kế hoạch không tự kết nối Google.
      </p>
    </section>
  );
}
