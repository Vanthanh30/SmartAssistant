import { lazy, Suspense, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Layers,
  Target,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/useAuth.js";
import { api } from "../../lib/api.js";
import { Button } from "../../components/ui/Button.jsx";
import { StatusPanel } from "../../components/StatusPanel.jsx";
import { when, localNow } from "./dates.js";
import { getDocument } from "../documents/api.js";
import { createSet, listAttempts } from "../learning/api.js";
import { calendarWrite, toSession } from "./api.js";
import { StudySessionForm } from "./StudySessionForm.jsx";
import { sessionStudyModel } from "./sessionStudyModel.js";
import { LessonTopics } from "./LessonTopics.jsx";
const PdfViewer = lazy(() =>
  import("../documents/PdfViewer.jsx").then((m) => ({ default: m.PdfViewer })),
);
const StudyContent = lazy(() =>
  import("../learning/StudyPage.jsx").then((m) => ({
    default: m.StudyContent,
  })),
);
const SessionChat = lazy(() =>
  import("./SessionChat.jsx").then((m) => ({ default: m.SessionChat })),
);
const steps = [
  { id: "overview", label: "Nội dung buổi học", icon: Target },
  { id: "read", label: "Đọc tài liệu", icon: BookOpen },
  { id: "practice", label: "Luyện tập", icon: Layers },
];
export function SessionStudyPage() {
  const { sessionId } = useParams();
  return <Classroom key={sessionId} sessionId={sessionId} />;
}

function Classroom({ sessionId }) {
  const { data: auth } = useAuth(),
    client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("overview"),
    [resourceIndex, setResourceIndex] = useState(0),
    [activeSet, setActiveSet] = useState(null),
    [review, setReview] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [readingPage, setReadingPage] = useState(null);
  const [presetChatQuestion, setPresetChatQuestion] = useState(null);
  const [customCounts, setCustomCounts] = useState({});
  const [requests] = useState(() => ({
    quiz: crypto.randomUUID(),
    flashcards: crypto.randomUUID(),
  }));
  const session = useQuery({
    queryKey: ["study-session", auth.user.id, sessionId],
    queryFn: ({ signal }) => api(`/lich-hoc/${sessionId}`, { signal }),
    retry: false,
  });
  const data = session.data,
    lesson = data ? sessionStudyModel(data) : null,
    resource = lesson?.resources[resourceIndex];
  const document = useQuery({
    queryKey: ["session-document", auth.user.id, resource?.documentId],
    enabled: tab === "read" && !!resource,
    queryFn: ({ signal }) => getDocument(resource.documentId, signal),
    retry: false,
    staleTime: 60000,
  });
  const practiceKey = ["session-practice", auth.user.id, sessionId];
  const practice = useQuery({
    queryKey: practiceKey,
    enabled: !!data,
    queryFn: async ({ signal }) => {
      const sets = [];
      for (let page = 1; page <= 100; page++) {
        const result = await api(
          `/courses/${data.courseId}/learning-sets?page=${page}&pageSize=100`,
          { signal, envelope: true },
        );
        sets.push(...result.data.filter((s) => s.sessionId === sessionId));
        if (page * 100 >= result.meta.total) break;
      }
      return Promise.all(
        sets.map(async (set) => ({
          ...set,
          attempts: await listAttempts(set.id, signal),
        })),
      );
    },
    retry: false,
  });
  function openSet(id) {
    const next = new URLSearchParams(params);
    next.delete("studyAttempt");
    setParams(next, { replace: true });
    setActiveSet(id);
    setTab("practice");
  }
  const clampCount = (val, fallback) => {
    const n = Number.parseInt(val, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(2, Math.min(20, n));
  };
  const selectedQuizCount = clampCount(customCounts.quiz, lesson?.quizCount ?? 6);
  const selectedFlashcardCount = clampCount(
    customCounts.flashcards,
    lesson?.flashcardCount ?? 6,
  );
  const generate = useMutation({
    mutationFn: ({ kind, forceNew = false }) => {
      const sameKindSets = (practice.data || []).filter((s) => s.kind === kind);
      const existing = sameKindSets[0];
      if (!forceNew && existing) return existing;
      const label = kind === "quiz" ? "Quiz" : "Flashcard";
      const suffix =
        sameKindSets.length > 0 ? ` · ${label} #${sameKindSets.length + 1}` : ` · ${label}`;
      const count = kind === "quiz" ? selectedQuizCount : selectedFlashcardCount;
      return createSet(
        data.courseId,
        {
          requestId: forceNew ? crypto.randomUUID() : requests[kind],
          kind,
          title: `${data.title}${suffix}`.slice(0, 150),
          count,
          documentIds: [
            ...new Set(lesson.resources.map((r) => r.documentId)),
          ],
          sessionId,
          generationMode: "ai",
          forceNew,
        },
        auth.csrfToken,
      );
    },
    onSuccess: (result) => {
      openSet(result.id);
      client.invalidateQueries({ queryKey: practiceKey });
    },
  });
  const complete = useMutation({
    mutationFn: () =>
      calendarWrite(
        `/lich-hoc/${sessionId}/hoan-thanh`,
        { version: data.version },
        auth.csrfToken,
      ),
    onSuccess: () => {
      session.refetch();
      client.invalidateQueries({ queryKey: ["study-calendar"] });
    },
  });
  const quickMoveTomorrow = useMutation({
    mutationFn: () => {
      const origStart = localNow().set({
        hour: new Date(data.start).getHours(),
        minute: new Date(data.start).getMinutes(),
        second: 0,
        millisecond: 0,
      });
      const nextStart = origStart.plus({ days: 1 });
      const durMin = Math.max(
        1,
        Math.round((new Date(data.end) - new Date(data.start)) / 60000),
      );
      return calendarWrite(
        `/lich-hoc/${sessionId}`,
        {
          version: data.version,
          session: {
            ...toSession(data),
            start: nextStart.toUTC().toISO(),
            end: nextStart.plus({ minutes: durMin }).toUTC().toISO(),
          },
        },
        auth.csrfToken,
        "PATCH",
      );
    },
    onSuccess: () => {
      session.refetch();
      client.invalidateQueries({ queryKey: ["study-calendar"] });
    },
  });
  if (session.isPending) return <StatusPanel title="Đang mở buổi học…" />;
  if (session.isError)
    return (
      <StatusPanel
        title="Chưa mở được buổi học"
        retry={() => session.refetch()}
      >
        <p>{session.error.message}</p>
        <Link to="/app/study-calendar">Quay lại lịch học</Link>
      </StatusPanel>
    );
  const completedQuizAttempts = (practice.data || [])
    .filter((s) => s.kind === "quiz")
    .flatMap((s) => s.attempts || [])
    .filter((a) => a.completedAt && a.score !== null)
    .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
  const latest = completedQuizAttempts[0];
  const bestQuizScore = completedQuizAttempts.length
    ? Math.max(...completedQuizAttempts.map((a) => Number(a.score)))
    : null;
  const minCompletionScore = data.completionThreshold ?? 70;
  const meetsCompletion =
    bestQuizScore !== null && bestQuizScore >= minCompletionScore;
  const missed = data.status === "planned" && new Date(data.end) < new Date(),
    minutes = Math.max(
      1,
      Math.round((new Date(data.end) - new Date(data.start)) / 60000),
    );
  const start = localNow()
    .plus({ days: 1 })
    .set({ hour: 19, minute: 0, second: 0, millisecond: 0 });
  const disabled = data.status === "cancelled" || !lesson.resources.length;
  return (
    <section className={`session-classroom ${chatOpen ? "with-chat" : ""}`}>
      <Link className="session-back" to="/app/study-calendar">
        <ArrowLeft size={16} /> Quay lại lịch học
      </Link>
      <header className="session-classroom-heading">
        <div>
          <span className="session-eyebrow">BUỔI HỌC CỦA BẠN</span>
          <h1>{data.title}</h1>
          <p>
            {when(data.start)} · {minutes} phút
          </p>
        </div>
        <Button
          variant="primary"
          disabled={!lesson.resources.length}
          onClick={() => {
            setChatOpen((v) => !v);
            if (!chatOpen && window.innerWidth < 1100)
              setTimeout(
                () =>
                  document
                    .getElementById("session-chat")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" }),
                100,
              );
          }}
        >
          <MessageSquare size={18} />
          {chatOpen ? "Ẩn hỏi đáp" : "Hỏi trợ lý"}
        </Button>
        <span className={`session-status ${data.status}`}>
          {data.status === "completed"
            ? "Đã hoàn thành"
            : data.status === "cancelled"
              ? "Đã hủy"
              : "Chưa hoàn thành"}
        </span>
      </header>
      {data.status === "cancelled" && (
        <p className="session-notice">
          Buổi đã hủy. Bạn vẫn có thể xem nội dung và tài liệu đã lưu.
        </p>
      )}
      <div className="session-classroom-grid">
        <aside className="session-sidebar">
          <nav aria-label="Các bước học trong buổi">
            {steps.map(({ id, label, icon: Icon }, i) => (
              <button
                type="button"
                key={id}
                className={tab === id ? "active" : ""}
                aria-current={tab === id ? "step" : undefined}
                onClick={() => setTab(id)}
              >
                <Icon size={19} />
                <span>
                  <small>BƯỚC {i + 1}</small>
                  {label}
                </span>
              </button>
            ))}
          </nav>
          <div className="session-sidebar-summary">
            <strong>Phạm vi buổi học</strong>
            <p>
              {lesson.resources.length} phần tài liệu · {lesson.quizCount} câu
              quiz · {lesson.flashcardCount} flashcard
            </p>
            <div
              className={`session-completion-criterion ${meetsCompletion ? "is-passed" : "is-pending"}`}
            >
              <strong>Điều kiện hoàn thành: Quiz ≥ {minCompletionScore}%</strong>
              {bestQuizScore !== null ? (
                <p>
                  Điểm cao nhất: <strong>{Math.round(bestQuizScore)}%</strong>
                  {latest && Math.round(latest.score) !== Math.round(bestQuizScore)
                    ? ` (gần nhất: ${Math.round(latest.score)}%)`
                    : ""}
                  {" · "}
                  {meetsCompletion
                    ? "Đã đạt yêu cầu"
                    : `Cần thêm ${Math.ceil(minCompletionScore - bestQuizScore)}%`}
                </p>
              ) : (
                <p>Chưa nộp bài Quiz nào trong buổi học này.</p>
              )}
            </div>
          </div>
          {data.status === "planned" && (
            <Button
              className="session-complete"
              variant={meetsCompletion ? "primary" : undefined}
              disabled={complete.isPending || !meetsCompletion}
              title={
                meetsCompletion
                  ? "Xác nhận hoàn thành buổi học"
                  : `Cần đạt tối thiểu ${minCompletionScore}% ở bài Quiz của buổi học`
              }
              onClick={() => complete.mutate()}
            >
              <CheckCircle2 size={17} />
              {complete.isPending
                ? "Đang lưu…"
                : meetsCompletion
                  ? "Hoàn thành buổi học"
                  : `Đạt Quiz ≥ ${minCompletionScore}% để hoàn thành`}
            </Button>
          )}
          {complete.isError && <p role="alert">{complete.error.message}</p>}
        </aside>
        <main className="session-workspace">
          {tab === "overview" && (
            <>
              <div className="session-panel-heading">
                <div>
                  <h2>Hôm nay học gì?</h2>
                  <p>Xem mục tiêu và bắt đầu theo các bước bên dưới.</p>
                </div>
                <Button
                  variant="primary"
                  disabled={!lesson.resources.length}
                  onClick={() => setTab("read")}
                >
                  Bắt đầu đọc <ArrowRight size={17} />
                </Button>
              </div>
              <section className="session-objectives">
                <h3>Mục tiêu buổi học</h3>
                <ul>
                  {lesson.objectives.map((text, i) => (
                    <li key={i}>{text}</li>
                  ))}
                </ul>
              </section>
              {lesson.prepared ? (
                <section>
                  <h3>Kiến thức cần nắm</h3>
                  <LessonTopics topics={lesson.topics} />
                </section>
              ) : (
                <p className="session-notice">
                  Buổi này được lưu theo khoảng trang. Bạn có thể đọc tài liệu
                  và làm bài luyện ngay trong buổi học.
                </p>
              )}
              <section>
                <h3>Lộ trình trong buổi</h3>
                <ol className="session-activity-list">
                  {lesson.activities.map((a, i) => (
                    <li key={i}>
                      <span>{a.minutes} phút</span>
                      <div>
                        <strong>
                          {
                            {
                              read: "Đọc và tìm hiểu",
                              practice: "Luyện tập",
                              review: "Ôn và tự kiểm tra",
                            }[a.kind]
                          }
                        </strong>
                        <p>{a.instruction}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
              <section>
                <h3>Tài liệu cần học</h3>
                <div className="session-resource-list">
                  {lesson.resources.map((r, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setResourceIndex(i);
                        setTab("read");
                      }}
                    >
                      <BookOpen size={19} />
                      <span>
                        {r.fileName}
                        <small>
                          Trang {r.pageFrom}–{r.pageTo}
                        </small>
                      </span>
                      <ArrowRight size={17} />
                    </button>
                  ))}
                </div>
                {!lesson.resources.length && (
                  <p role="alert">
                    Chưa có phạm vi tài liệu hợp lệ. Hãy quay lại lịch để chọn
                    nguồn.
                  </p>
                )}
              </section>
            </>
          )}
          {tab === "read" && (
            <>
              <div className="session-panel-heading">
                <div>
                  <h2>Đọc tài liệu của buổi học</h2>
                  <p>
                    Đọc các trang được giao, ghi lại ý chính rồi chuyển sang
                    luyện tập.
                  </p>
                </div>
                <div className="session-practice-actions">
                  {resource && (
                    <Button
                      onClick={() => {
                        const pageNum = readingPage || resource.pageFrom;
                        setPresetChatQuestion(
                          `Giải thích ngắn gọn nội dung trọng tâm của trang ${pageNum} trong tài liệu buổi học này`,
                        );
                        setChatOpen(true);
                      }}
                    >
                      <MessageSquare size={16} />
                      Hỏi trang {readingPage || resource.pageFrom}
                    </Button>
                  )}
                  <Button variant="primary" onClick={() => setTab("practice")}>
                    Sang luyện tập <ArrowRight size={17} />
                  </Button>
                </div>
              </div>
              {!!lesson.resources.length && (
                <label className="session-resource-picker">
                  Chọn phần tài liệu
                  <select
                    value={resourceIndex}
                    onChange={(e) => setResourceIndex(Number(e.target.value))}
                  >
                    {lesson.resources.map((r, i) => (
                      <option key={i} value={i}>
                        {r.fileName} · trang {r.pageFrom}–{r.pageTo}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!resource ? (
                <p>Chưa có tài liệu để mở.</p>
              ) : document.isPending ? (
                <p role="status">Đang mở tài liệu…</p>
              ) : document.isError ? (
                <StatusPanel
                  title="Chưa tải được tài liệu"
                  retry={() => document.refetch()}
                >
                  <p>{document.error.message}</p>
                </StatusPanel>
              ) : (
                <div className="session-pdf-region">
                  <p>
                    <strong>{document.data.fileName}</strong> · Phạm vi học:
                    trang {resource.pageFrom}–{resource.pageTo}
                  </p>
                  <Suspense fallback={<p>Đang chuẩn bị trình đọc PDF…</p>}>
                    <PdfViewer
                      key={`${resource.documentId}:${resource.pageFrom}:${resource.pageTo}`}
                      document={document.data}
                      initialPage={resource.pageFrom}
                      pageFrom={resource.pageFrom}
                      pageTo={resource.pageTo}
                      compact
                      onPageChange={setReadingPage}
                    />
                  </Suspense>
                </div>
              )}
            </>
          )}
          {tab === "practice" && (
            <>
              <div className="session-panel-heading">
                <div>
                  <h2>Luyện tập theo buổi học</h2>
                  <p>Câu hỏi từ đúng tài liệu và khoảng trang của buổi này.</p>
                </div>
              </div>
              <div className="session-practice-grid">
                {[
                  {
                    kind: "quiz",
                    title: "Quiz trắc nghiệm",
                    recommended: lesson.quizCount,
                    count: selectedQuizCount,
                    unit: "câu",
                  },
                  {
                    kind: "flashcards",
                    title: "Thẻ ghi nhớ",
                    recommended: lesson.flashcardCount,
                    count: selectedFlashcardCount,
                    unit: "thẻ",
                  },
                ].map((item) => (
                  <article key={item.kind}>
                    <Layers size={23} />
                    <h3>{item.title}</h3>
                    <p>
                      {item.kind === "quiz"
                        ? `Gồm 2 phần: lý thuyết cốt lõi và bài tập vận dụng (cần đạt ≥ ${minCompletionScore}% để hoàn thành buổi học).`
                        : "Thẻ lý thuyết cốt lõi từ tài liệu để ghi nhớ nhanh khái niệm, công thức, quy tắc."}
                    </p>
                    <label className="session-practice-count">
                      <span>
                        Số {item.unit} muốn tạo{" "}
                        <small>(gợi ý theo tài liệu: {item.recommended})</small>
                      </span>
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={customCounts[item.kind] ?? item.recommended}
                        disabled={disabled || generate.isPending}
                        onChange={(e) =>
                          setCustomCounts((prev) => ({
                            ...prev,
                            [item.kind]: e.target.value,
                          }))
                        }
                        onBlur={() =>
                          setCustomCounts((prev) => ({
                            ...prev,
                            [item.kind]: clampCount(
                              prev[item.kind],
                              item.recommended,
                            ),
                          }))
                        }
                      />
                    </label>
                    <div className="session-practice-actions">
                      <Button
                        variant="primary"
                        disabled={
                          disabled || generate.isPending || practice.isPending
                        }
                        onClick={() =>
                          generate.mutate({ kind: item.kind, forceNew: false })
                        }
                      >
                        {practice.data?.some((s) => s.kind === item.kind)
                          ? "Mở bài gần nhất"
                          : "Bắt đầu luyện"}
                      </Button>
                      {practice.data?.some((s) => s.kind === item.kind) && (
                        <Button
                          disabled={
                            disabled || generate.isPending || practice.isPending
                          }
                          onClick={() =>
                            generate.mutate({ kind: item.kind, forceNew: true })
                          }
                        >
                          <RefreshCw size={15} />
                          Tạo bộ mới
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              {generate.isPending && (
                <p role="status" className="session-notice">
                  Đang tạo bài luyện từ tài liệu. Bạn không cần bấm lại.
                </p>
              )}
              {generate.isError && <p role="alert">{generate.error.message}</p>}
              {practice.isError && (
                <p role="alert">
                  Chưa tải được bài luyện đã lưu.{" "}
                  <Button onClick={() => practice.refetch()}>Thử lại</Button>
                </p>
              )}
              {activeSet && (() => {
                const activeMeta = practice.data?.find((s) => s.id === activeSet);
                return (
                  <section className="session-active-practice">
                    <div className="session-panel-heading">
                      <h3>Bài luyện đang mở</h3>
                      <div className="session-active-practice-actions">
                        {activeMeta && (
                          <Button
                            disabled={disabled || generate.isPending}
                            onClick={() =>
                              generate.mutate({
                                kind: activeMeta.kind,
                                forceNew: true,
                              })
                            }
                          >
                            <RefreshCw size={15} />
                            Tạo bộ mới
                          </Button>
                        )}
                        <Button onClick={() => setActiveSet(null)}>
                          Thu gọn bài luyện
                        </Button>
                      </div>
                    </div>
                    <Suspense fallback={<p>Đang mở bài luyện…</p>}>
                      <StudyContent key={activeSet} setId={activeSet} embedded />
                    </Suspense>
                  </section>
                );
              })()}
              {!!practice.data?.length && (
                <details className="session-saved-practice">
                  <summary>
                    <span>Bài luyện đã lưu trong buổi</span>
                    <span className="session-saved-count">{practice.data.length} bộ</span>
                  </summary>
                  <ul className="session-saved-list">
                    {practice.data.map((s) => {
                      const isActive = activeSet === s.id;
                      const completedAttempts = (s.attempts || []).filter(
                        (a) => a.completedAt && a.score !== null,
                      );
                      const bestScore = completedAttempts.length
                        ? Math.max(...completedAttempts.map((a) => Number(a.score)))
                        : null;
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            className={`session-saved-item ${isActive ? "is-active" : ""}`}
                            onClick={() => openSet(s.id)}
                          >
                            <div className="session-saved-item-main">
                              <div className="session-saved-item-top">
                                <span
                                  className={`session-saved-kind ${s.kind === "quiz" ? "is-quiz" : "is-flashcards"}`}
                                >
                                  {s.kind === "quiz" ? "Quiz" : "Flashcard"}
                                </span>
                                <strong className="session-saved-title">{s.title}</strong>
                              </div>
                              <div className="session-saved-meta">
                                <span>
                                  {s.itemCount} {s.kind === "quiz" ? "câu" : "thẻ"}
                                </span>
                                <span>·</span>
                                <span>{s.attempts?.length || 0} lượt học</span>
                                {s.kind === "quiz" && bestScore !== null && (
                                  <>
                                    <span>·</span>
                                    <span
                                      className={`session-saved-score ${bestScore >= minCompletionScore ? "is-pass" : ""}`}
                                    >
                                      Cao nhất {Math.round(bestScore)}%
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <span className="session-saved-action">
                              {isActive ? "Đang mở" : "Mở"}
                              {!isActive && <ArrowRight size={14} />}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
            </>
          )}
          {(missed || (latest && latest.score < minCompletionScore)) && (
            <section className="session-adjustment">
              <h3>Điều chỉnh việc học</h3>
              {missed && (
                <p>
                  Buổi này đã qua giờ dự kiến. Bạn có thể học ngay hoặc quay lại
                  lịch chọn giờ thay thế.
                </p>
              )}
              {latest && latest.score < minCompletionScore && (
                <p>
                  Quiz gần nhất dưới {minCompletionScore}% ({Math.round(latest.score)}/100). Bạn nên ôn lại nội dung chưa nắm và làm lại Quiz đạt tối thiểu {minCompletionScore}% để hoàn thành buổi học.
                </p>
              )}
              <div className="session-practice-actions">
                {missed && (
                  <Button
                    variant="primary"
                    disabled={quickMoveTomorrow.isPending}
                    onClick={() => quickMoveTomorrow.mutate()}
                  >
                    {quickMoveTomorrow.isPending
                      ? "Đang dời lịch…"
                      : "Dời nhanh sang ngày mai (cùng giờ)"}
                  </Button>
                )}
                <Button onClick={() => setReview(true)}>
                  Thêm buổi ôn bổ sung
                </Button>
                <Link to="/app/study-calendar">Mở lịch học</Link>
              </div>
              {quickMoveTomorrow.isError && (
                <p role="alert" className="field-error">
                  {quickMoveTomorrow.error.message}
                </p>
              )}
            </section>
          )}
        </main>
        {chatOpen && (
          <Suspense fallback={<p role="status">Đang mở khung hỏi đáp…</p>}>
            <SessionChat
              session={data}
              lesson={lesson}
              auth={auth}
              readingPage={tab === "read" ? readingPage || resource?.pageFrom : null}
              externalQuestion={presetChatQuestion}
              onExternalQuestionHandled={() => setPresetChatQuestion(null)}
              onClose={() => setChatOpen(false)}
            />
          </Suspense>
        )}
      </div>
      {review && (
        <StudySessionForm
          initialSlot={{
            ...data,
            title: `Ôn lại: ${data.title}`.slice(0, 200),
            start: start.toUTC().toISO(),
            end: start.plus({ minutes }).toUTC().toISO(),
            googleSync: false,
          }}
          courses={[{ id: data.courseId, name: "Môn học của buổi này" }]}
          csrfToken={auth.csrfToken}
          onClose={() => setReview(false)}
          onSaved={() =>
            client.invalidateQueries({ queryKey: ["study-calendar"] })
          }
        />
      )}
    </section>
  );
}
