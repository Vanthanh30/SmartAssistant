import { PlanDocuments } from "./PlanDocuments.jsx";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/Button.jsx";
import { calendarWrite, calendarKey, toSession } from "./api.js";
import { initialPlan } from "./draft.js";
import { localNow } from "./dates.js";
import { ChatDraftPreview } from "./ChatDraftPreview.jsx";
import { workload, selectedWindows, WEEKDAYS, WORKLOAD_LIMITS } from "./chatPlan.js";
import { SchedulingWindowForm } from "./SchedulingWindowForm.jsx";

const prompts = {
  course: "Bạn muốn lên lịch cho môn nào?",
  work: "Chọn tài liệu cần học, nhập số buổi và thời lượng mỗi buổi bên dưới để tiếp tục.",
  week: "Bạn muốn học tuần này hay tuần sau?",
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
  courseId = null,
  courses = [],
  auth,
  onClose,
  onPendingChange = () => {},
}) {
  const navigate = useNavigate(),
    client = useQueryClient(),
    lock = useRef(false),
    bottom = useRef(null);
  const [attempt, setAttempt] = useState(null);
  const [step, setStep] = useState(courseId ? "work" : "course"),
    [stepHistory, setStepHistory] = useState([]),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [proposal, setProposal] = useState(null);
  const [quickSessions, setQuickSessions] = useState(3);
  const [quickDuration, setQuickDuration] = useState(60);
  const [freeWindow, setFreeWindow] = useState({ days: [1, 3, 5], start: "19:00", end: "21:00" });
  const [busyWindow, setBusyWindow] = useState({ days: [1], start: "19:00", end: "20:00" });
  const [showBusyWindow, setShowBusyWindow] = useState(false);
  const [plan, setPlan] = useState(() => ({
    ...initialPlan(),
    goals: [
      {
        courseId,
        goal: "Ôn tập",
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
    { role: "assistant", text: prompts[courseId ? "work" : "course"] },
  ]);
  useEffect(() => {
    if (bottom.current) bottom.current.scrollTop = bottom.current.scrollHeight;
  }, [messages, pending]);
  function next(answer, key, patch = {}) {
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
    await client.invalidateQueries({ queryKey: calendarKey(auth.user.id) });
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
      const constraints = { ...plan, reminderMinutes: minutes };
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
      if (auth.schemaVersion === 16 && !plan.goals[0].documentId)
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
  function chooseWeek(offset) {
    next(offset ? "Tuần sau" : "Tuần này", "free", {
      week: localNow().startOf("week").plus({ weeks: offset }).toISODate(),
    });
  }
  function chooseWindow(value) {
    if (pending) return;
    try {
      const intervals = selectedWindows(value);
      const days =
        intervals.length === WEEKDAYS.length
          ? "Cả tuần"
          : intervals
              .map((window) => WEEKDAYS.find((day) => day.value === window.day).name)
              .join(", ");
      next(`${days}, ${value.start}–${value.end}`, step === "free" ? "busy" : "reminder", {
        [step]: intervals,
      });
    } catch (e) {
      setError(e.message);
    }
  }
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
              key={c.id}
              onClick={() =>
                next(c.name, "work", {
                  goals: [{ courseId: c.id, goal: plan.goals[0].goal, sessions: plan.goals[0].sessions, duration: plan.goals[0].duration, priority: plan.goals[0].priority }],
                })
              }
            >
              {c.name}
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
            <QuickReplies
              options={[
                { label: "Tuần này", value: 0 },
                { label: "Tuần sau", value: 1 },
              ]}
              onChoose={chooseWeek}
            />
          )}
          {step === "free" && (
            <SchedulingWindowForm
              label="Ngày rảnh"
              action="Áp dụng khung giờ rảnh đã chọn →"
              value={freeWindow}
              onChange={setFreeWindow}
              onSubmit={() => chooseWindow(freeWindow)}
            />
          )}
          {step === "busy" && (
            <>
              <Button onClick={() => next("Không có giờ bận", "reminder", { busy: [] })}>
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
