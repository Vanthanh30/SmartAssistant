import { PlanDocuments } from "./PlanDocuments.jsx";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/Button.jsx";
import { calendarWrite, calendarKey, toSession } from "./api.js";
import { initialPlan } from "./draft.js";
import { localNow } from "./dates.js";
import { ChatDraftPreview } from "./ChatDraftPreview.jsx";
import { workload, selectedWindows, availableStudyDays, suggestedStudyDays, selectedStudyWeek, studyWeekLabel, WEEKDAYS, WORKLOAD_LIMITS } from "./chatPlan.js";
import { SchedulingWindowForm } from "./SchedulingWindowForm.jsx";
import { SchedulingWeekPicker } from "./SchedulingWeekPicker.jsx";
import { AvailabilityAlternatives } from "./AvailabilityAlternatives.jsx";

const prompts = {
  course: "Bạn muốn lên lịch cho môn nào?",
  work: "Chọn tài liệu cần học, nhập số buổi và thời lượng mỗi buổi bên dưới để tiếp tục.",
  week: "Bạn muốn bắt đầu học vào tuần nào?",
  free: "Chọn ngày rảnh và khung giờ học bên dưới.",
  busy: "Có giờ bận nào cần loại khỏi lịch học không? Chọn Không có hoặc Chọn giờ bận.",
  reminder:
    "Bạn muốn nhắc trước bao lâu? Chọn bên dưới để tôi tạo bản nháp cho bạn xem trước. Chỉ khi bạn bấm xác nhận, lịch mới được lưu.",
};
function QuickReplies({ options, onChoose }) {
  return options.map((v) => (
    <Button key={String(v.value)} onClick={() => onChoose(v.value)}>
      {v.label}
    </Button>
  ));
}
export function SchedulingChat({
  ma_mon_hoc = null,
  courses = [],
  auth,
  onClose,
  onPendingChange = () => {},
}) {
  const navigate = useNavigate(),
    client = useQueryClient(),
    lock = useRef(false),
    freeEdited = useRef(false),
    bottom = useRef(null);
  const [attempt, setAttempt] = useState(null);
  const [capacity, setCapacity] = useState(null);
  const [step, setStep] = useState(ma_mon_hoc ? "work" : "course"),
    [stepHistory, setStepHistory] = useState([]),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [proposal, setProposal] = useState(null);
  const [quickSessions, setQuickSessions] = useState(3);
  const [quickDuration, setQuickDuration] = useState(60);
  const [weekDate, setWeekDate] = useState(() => localNow().toISODate());
  const [freeWindow, setFreeWindow] = useState({ days: [], bat_dau_luc: "19:00", ket_thuc_luc: "21:00" });
  const [busyWindow, setBusyWindow] = useState({ days: [1], bat_dau_luc: "19:00", ket_thuc_luc: "20:00" });
  const [showBusyWindow, setShowBusyWindow] = useState(false);
  const [plan, setPlan] = useState(() => ({
    ...initialPlan(),
    goals: [
      {
        ma_mon_hoc,
        noi_dung_can_hoc: "Ôn tập",
        sessions: 3,
        duration: 60,
        priority: "normal",
      },
    ],
    maxSessionsPerDay: 1,
    maxMinutesPerDay: 180,
  }));
  const [messages, setMessages] = useState([
    { role: "user", text: "Lên lịch học" },
    { role: "assistant", text: prompts[ma_mon_hoc ? "work" : "course"] },
  ]);
  useEffect(() => {
    if (bottom.current) bottom.current.scrollTop = bottom.current.scrollHeight;
  }, [messages, pending]);
  function next(answer, key, patch = {}) {
    setCapacity(null);
    setStepHistory((prev) => [
      ...prev,
      { step, plan: structuredClone(plan), messagesLen: messages.length },
    ]);
    setMessages((m) => [
      ...m,
      { role: "user", text: answer },
      { role: "assistant", text: prompts[key] },
    ]);
    setPlan((p) => ({ ...p, ...patch }));
    setStep(key);
    setError("");
  }
  function goBack() {
    if (pending || !stepHistory.length) return;
    const last = stepHistory[stepHistory.length - 1];
    setStepHistory((prev) => prev.slice(0, -1));
    setProposal(null);
    setCapacity(null);
    setAttempt(null);
    setPlan(last.plan);
    setStep(last.step);
    setMessages((m) => m.slice(0, last.messagesLen));
    setError("");
  }
  async function save(payload) {
    await calendarWrite(
      "/lich-hoc/xac-nhan",
      { constraints: payload.constraints, slots: payload.slots },
      auth.csrfToken,
    );
    await client.invalidateQueries({ queryKey: calendarKey(auth.user.ma_nguoi_dung) });
    navigate(`/app/study-calendar?date=${payload.constraints.week}`);
    onClose(payload.constraints.week);
  }
  async function generate(minutes) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    onPendingChange(true);
    setError("");
    try {
      const constraints = { ...plan, nhac_truoc_phut: minutes };
      const data = await calendarWrite("/lich-hoc/goi-y", constraints, auth.csrfToken);
      const slots = data.slots.map((s) => ({
        ...toSession(s),
        requestId: crypto.randomUUID(),
        locked: false,
        exceptionConfirmed: false,
      }));
      const payload = {
        constraints,
        slots,
        unscheduledLessons: data.unscheduledLessons || [],
        coverage: data.coverage || [],
      };
      setAttempt(null);
      if (data.errors.length || !slots.length) {
        setAttempt(null);
        throw Error(
          "Chưa tìm được giờ phù hợp. Hãy đổi hoặc mở rộng giờ rảnh; hệ thống không tự giảm thời lượng hay xếp ngoài giờ bạn chọn.",
        );
      }
      setStepHistory((prev) => [
        ...prev,
        { step, plan: structuredClone(plan), messagesLen: messages.length },
      ]);
      setProposal(payload);
      setStep("preview");
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          text: `Đã tạo bản nháp ${slots.length}/${constraints.goals[0].sessions} buổi${data.summary.some((s) => s.missing) ? "; còn thiếu giờ rảnh để xếp đủ" : ""}. Bạn xem và chỉnh bên dưới. Chưa lưu lịch; cần bấm Xác nhận.`,
        },
      ]);
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setPending(false);
      onPendingChange(false);
    }
  }
  async function retrySave() {
    if (lock.current) return;
    const payload = attempt || proposal;
    if (!payload) return;
    lock.current = true;
    setAttempt(payload);
    setPending(true);
    onPendingChange(true);
    setError("");
    try {
      await save(payload);
    } catch (e) {
      setError(e.message);
      if (e.status >= 400 && e.status < 500 && e.status !== 408) setAttempt(null);
    } finally {
      lock.current = false;
      setPending(false);
      onPendingChange(false);
    }
  }
  function continueWork(event) {
    event.preventDefault();
    if (pending) return;
    try {
      if (auth.schemaVersion === 16 && !plan.goals[0].ma_tai_lieu)
        throw Error("Chọn tài liệu trước khi tiếp tục.");
      if (plan.goals[0].unitIds?.length === 0)
        throw Error("Chọn ít nhất một phần kiến thức muốn học.");
      const goal = workload({ sessions: quickSessions, duration: quickDuration });
      next(`${goal.sessions} buổi, ${goal.duration} phút/buổi`, "week", {
        goals: [{ ...plan.goals[0], ...goal }],
      });
    } catch (e) {
      setError(e.message);
    }
  }
  function chooseWeek(date, label) {
    if (pending) return;
    try {
      const now = localNow();
      const selected = selectedStudyWeek(date, now);
      if (!freeEdited.current) setFreeWindow(value => ({ ...value,
        days: suggestedStudyDays(selected.week, plan.goals[0].sessions, value, plan.goals[0].duration, now) }));
      setWeekDate(date);
      next(`${label ? `${label}: ` : "Tuần đã chọn: "}${selected.label}`, "free", { week: selected.week });
    } catch (e) {
      setError(e.message);
    }
  }
  function chooseWindow(value) {
    if (pending) return;
    try {
      const intervals = selectedWindows(value);
      if (step === "free") {
        const available = availableStudyDays(plan.week, value, plan.goals[0].duration).length;
        if (available < plan.goals[0].sessions)
          throw Error(`Bạn yêu cầu ${plan.goals[0].sessions} buổi nhưng khung giờ rảnh hiện chỉ đủ tối đa ${available} buổi (1 buổi/ngày). Hãy chọn thêm ngày, mở rộng khung giờ hoặc quay lại đổi tuần/số buổi.`);
      }
      const days =
        intervals.length === WEEKDAYS.length
          ? "Cả tuần"
          : intervals
              .map((window) => WEEKDAYS.find((day) => day.value === window.day).name)
              .join(", ");
      const answer = `${days}, ${value.bat_dau_luc}–${value.ket_thuc_luc}`;
      if (step === "busy") {
        checkBusy(intervals, answer);
      } else next(answer, "busy", { free: intervals });
    } catch (e) {
      setError(e.message);
    }
  }
  async function checkBusy(busy, answer, patch = {}) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    onPendingChange(true);
    setError("");
    setCapacity(null);
    // Keep the submitted windows even when capacity is insufficient.
    const constraints = { ...plan, ...patch, busy };
    setPlan(constraints);
    try {
      const result = await calendarWrite(
        "/lich-hoc/kiem-tra-khung-gio", constraints, auth.csrfToken,
      );
      if (result.errors.length) throw Error(result.errors[0].message);
      if (result.summary.some((goal) => goal.missing > 0)) {
        setCapacity(result);
        return;
      }
      next(answer, "reminder", { ...patch, busy });
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setPending(false);
      onPendingChange(false);
    }
  }
  function editConstraints(key, label) {
    if (pending) return;
    next(label, key);
    if (key === "busy") setShowBusyWindow(true);
  }
  function acceptAlternative(option) {
    setWeekDate(option.week);
    checkBusy(plan.busy,
      option.kind === "next-week"
        ? `Đồng ý chuyển toàn bộ kế hoạch sang tuần ${studyWeekLabel(option.week)}`
        : "Đồng ý bổ sung các buổi học được đề xuất trong cùng tuần",
      { week: option.week, free: option.free });
  }
  const capacitySummary = capacity?.summary || [];
  const uncertain = !!attempt && !!error;
  return (
    <section className="scheduling-chat" aria-label="Trò chuyện lên lịch học">
      <header>
        <strong>Lên lịch cùng trợ lý</strong>
        <div className="actions">
          {stepHistory.length > 0 && (
            <Button disabled={pending} onClick={goBack}>
              ← Quay lại bước trước
            </Button>
          )}
          <Button disabled={pending} onClick={() => onClose()}>
            Đóng
          </Button>
        </div>
      </header>
      <div ref={bottom} className="scheduling-messages" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`scheduling-message ${m.role}`}>
            <span>{m.role === "user" ? "Bạn" : "Trợ lý"}</span>
            <p>{m.text}</p>
          </div>
        ))}
      </div>
      {["free", "busy", "reminder", "preview"].includes(step) && (
        <p className="hint">Tuần học: {studyWeekLabel(plan.week)}</p>
      )}
      {auth.schemaVersion === 16 && step === "work" && (
        <PlanDocuments
          value={plan.goals[0]}
          onChange={(value) => setPlan((p) => ({ ...p, goals: [value] }))}
        />
      )}
      {step === "course" && (
        <div className="scheduling-options">
          {courses.map((c) => (
            <Button
              key={c.ma_mon_hoc}
              onClick={() =>
                next(c.ten_mon_hoc, "work", {
                  goals: [{ ma_mon_hoc: c.ma_mon_hoc, noi_dung_can_hoc: plan.goals[0].noi_dung_can_hoc, sessions: plan.goals[0].sessions, duration: plan.goals[0].duration, priority: plan.goals[0].priority }],
                })
              }
            >
              {c.ten_mon_hoc}
            </Button>
          ))}
          {!(auth.schemaVersion === 16) && (
            <Button onClick={() => next("Học tự do", "work")}>Học tự do</Button>
          )}
        </div>
      )}
      {!pending && !uncertain && (
        <div className="scheduling-options">
          {step === "work" && (
            <form className="scheduling-visual-box" onSubmit={continueWork}>
              <div className="scheduling-workload-fields">
                <label htmlFor="scheduling-sessions">
                  Số buổi
                  <input
                    id="scheduling-sessions"
                    type="number"
                    required
                    step={1}
                    min={WORKLOAD_LIMITS.sessions.min}
                    max={WORKLOAD_LIMITS.sessions.max}
                    value={quickSessions}
                    onChange={(e) => {
                      setQuickSessions(e.target.value);
                      setError("");
                    }}
                  />
                </label>
                <label htmlFor="scheduling-duration">
                  Mỗi buổi (phút)
                  <input
                    id="scheduling-duration"
                    type="number"
                    required
                    step={1}
                    min={WORKLOAD_LIMITS.duration.min}
                    max={WORKLOAD_LIMITS.duration.max}
                    value={quickDuration}
                    onChange={(e) => {
                      setQuickDuration(e.target.value);
                      setError("");
                    }}
                  />
                </label>
              </div>
              <Button type="submit" variant="primary">
                Tiếp tục: {quickSessions || "—"} buổi · {quickDuration || "—"} phút/buổi →
              </Button>
            </form>
          )}
          {step === "week" && (
            <SchedulingWeekPicker date={weekDate}
              onChange={(date) => { setWeekDate(date); setError(""); }} onChoose={chooseWeek} />
          )}
          {step === "free" && (
            <>
            <p className="hint">Bạn yêu cầu {plan.goals[0].sessions} buổi · {plan.goals[0].duration} phút/buổi, tối đa 1 buổi/ngày. Kiểm tra và điều chỉnh các ngày gợi ý theo thời gian rảnh của bạn.</p>
            <SchedulingWindowForm
              label="Ngày rảnh"
              action="Áp dụng khung giờ rảnh đã chọn →"
              value={freeWindow}
              onChange={(value) => { freeEdited.current = true; setFreeWindow(value); setError(""); }}
              onSubmit={() => chooseWindow(freeWindow)}
            />
            </>
          )}
          {step === "busy" && (
            <>
              <Button onClick={() => checkBusy([], "Không có giờ bận")}>
                Không có
              </Button>
              <Button
                aria-expanded={showBusyWindow}
                onClick={() => setShowBusyWindow((value) => !value)}
              >
                {showBusyWindow ? "Ẩn chọn giờ bận" : "Chọn giờ bận"}
              </Button>
              {showBusyWindow && (
                <SchedulingWindowForm
                  label="Ngày bận"
                  action="Áp dụng khung giờ bận →"
                  value={busyWindow}
                  onChange={setBusyWindow}
                  onSubmit={() => chooseWindow(busyWindow)}
                />
              )}
            </>
          )}
          {step === "reminder" && (
            <QuickReplies
              options={[null, 10, 15, 30, 60].map((n) => ({
                value: n,
                label: n === null ? "Không nhắc trước" : `${n} phút`,
              }))}
              onChoose={generate}
            />
          )}
        </div>
      )}
      {proposal && (
        <ChatDraftPreview
          proposal={proposal}
          onChange={setProposal}
          disabled={pending || uncertain}
          onConfirm={retrySave}
          onRestart={() => {
            setAttempt(null);
            setProposal(null);
            setError("");
            next("Đổi giờ rảnh", "free");
          }}
        />
      )}
      {capacity && !pending && (
        <div className="scheduling-visual-box" role="alert">
          <p>
            Sau khi trừ giờ bận và các buổi học đã lưu, hiện chỉ xếp được{" "}
            <strong>{capacitySummary.reduce((n, goal) => n + goal.scheduled, 0)}/{capacitySummary.reduce((n, goal) => n + goal.requested, 0)} buổi</strong>.
            {capacitySummary.filter((goal) => goal.missing > 0).map((goal) => (
              <span key={goal.ma_mon_hoc || "free"}> Còn thiếu {goal.missing} buổi × {plan.goals.find((item) => item.ma_mon_hoc === goal.ma_mon_hoc)?.duration} phút.</span>
            ))}
          </p>
          <AvailabilityAlternatives alternatives={capacity.alternatives} onAccept={acceptAlternative} />
          <p>Hãy điều chỉnh lựa chọn bên dưới. Hệ thống giữ nguyên tài liệu và số buổi đã yêu cầu, không tự xếp ngoài giờ rảnh.</p>
          <div className="actions">
            <Button onClick={() => editConstraints("free", "Sửa giờ rảnh")}>Sửa giờ rảnh</Button>
            <Button onClick={() => editConstraints("busy", "Sửa giờ bận")}>Sửa giờ bận</Button>
            <Button onClick={() => editConstraints("week", "Đổi tuần học")}>Đổi tuần học</Button>
            <Button onClick={() => editConstraints("work", "Đổi số buổi / thời lượng")}>Đổi số buổi / thời lượng</Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {uncertain && (
        <Button disabled={pending} onClick={retrySave}>
          Kiểm tra / lưu lại cùng yêu cầu
        </Button>
      )}
      {pending && <p role="status">Đang xử lý yêu cầu…</p>}
      {error && !attempt && !proposal && (
        <Button onClick={() => next("Đổi giờ rảnh", "free")}>Khai báo lại giờ rảnh</Button>
      )}
      <p className="hint">
        Gợi ý ban đầu tối đa 1 buổi/ngày, nghỉ 10 phút giữa buổi. Bạn được sửa giờ tùy ý; khi xác
        nhận hệ thống kiểm tra thời gian hợp lệ và tránh trùng lịch.
      </p>
    </section>
  );
}
