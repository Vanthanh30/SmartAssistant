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
import {
  QUIZ_ANSWER_MODES,
  quizModePresentation,
} from "../learning/quizPresentation.js";
import { calendarWrite, toSession } from "./api.js";
import { StudySessionForm } from "./StudySessionForm.jsx";
import { sessionStudyModel } from "./sessionStudyModel.js";
import { LessonTopics } from "./LessonTopics.jsx";
import { isCurrentSessionPractice } from "./sessionPracticeScope.js";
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
  const { ma_buoi_hoc } = useParams();
  return <Classroom key={ma_buoi_hoc} ma_buoi_hoc={ma_buoi_hoc} />;
}

function Classroom({ ma_buoi_hoc }) {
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
  const [quizAnswerMode, setQuizAnswerMode] = useState("choice");
  const quizPresentation = quizModePresentation(quizAnswerMode);
  const [requests] = useState(() => new Map());
  const session = useQuery({
    queryKey: ["study-session", auth.user.ma_nguoi_dung, ma_buoi_hoc],
    queryFn: ({ signal }) => api(`/lich-hoc/${ma_buoi_hoc}`, { signal }),
    retry: false,
  });
  const data = session.data,
    lesson = data ? sessionStudyModel(data) : null,
    resource = lesson?.resources[resourceIndex];
  const document = useQuery({
    queryKey: [
      "session-document",
      auth.user.ma_nguoi_dung,
      resource?.ma_tai_lieu,
    ],
    enabled: tab === "read" && !!resource,
    queryFn: ({ signal }) => getDocument(resource.ma_tai_lieu, signal),
    retry: false,
    staleTime: 60000,
  });
  const practiceKey = [
    "session-practice",
    auth.user.ma_nguoi_dung,
    ma_buoi_hoc,
    data?.sessionScopeHash,
  ];
  const practice = useQuery({
    queryKey: practiceKey,
    enabled: !!data,
    queryFn: async ({ signal }) => {
      const sets = [];
      for (let page = 1; page <= 100; page++) {
        const result = await api(
          `/courses/${data.ma_mon_hoc}/learning-sets?page=${page}&pageSize=100`,
          { signal, envelope: true },
        );
        sets.push(...result.data.filter((s) => s.ma_buoi_hoc === ma_buoi_hoc));
        if (page * 100 >= result.meta.total) break;
      }
      return Promise.all(
        sets.map(async (set) => ({
          ...set,
          attempts: await listAttempts(set.ma_bai_on_tap, signal),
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
  const selectedQuizCount = clampCount(
    customCounts.quiz,
    lesson?.quizCount ?? 6,
  );
  const selectedFlashcardCount = clampCount(
    customCounts.flashcards,
    lesson?.flashcardCount ?? 6,
  );
  const generate = useMutation({
    mutationFn: ({ kind, forceNew = false }) => {
      const sameKindSets = (practice.data || []).filter(
        (s) =>
          isCurrentSessionPractice(s, data) &&
          s.loai_bai === kind &&
          (kind !== "quiz" ||
            (s.quizAnswerMode || "choice") === quizAnswerMode),
      );
      const existing = sameKindSets[0];
      if (!forceNew && existing) return existing;
      const label = kind === "quiz" ? quizPresentation.label : "Flashcard";
      const suffix =
        sameKindSets.length > 0
          ? ` · ${label} #${sameKindSets.length + 1}`
          : ` · ${label}`;
      const count =
        kind === "quiz" ? selectedQuizCount : selectedFlashcardCount;
      const requestKey = JSON.stringify([
        data.sessionScopeHash,
        kind,
        quizAnswerMode,
        count,
      ]);
      if (!forceNew && !requests.has(requestKey))
        requests.set(requestKey, crypto.randomUUID());
      return createSet(
        data.ma_mon_hoc,
        {
          requestId: forceNew ? crypto.randomUUID() : requests.get(requestKey),
          loai_bai: kind,
          quizAnswerMode: kind === "quiz" ? quizAnswerMode : "choice",
          ten_bai_on_tap: `${data.tieu_de}${suffix}`.slice(0, 150),
          count,
          danh_sach_ma_tai_lieu: [
            ...new Set(lesson.resources.map((r) => r.ma_tai_lieu)),
          ],
          ma_buoi_hoc,
          generationMode: "ai",
          forceNew,
        },
        auth.csrfToken,
      );
    },
    onSuccess: (result) => {
      openSet(result.ma_bai_on_tap);
      client.invalidateQueries({ queryKey: practiceKey });
    },
  });
  const complete = useMutation({
    mutationFn: () =>
      calendarWrite(
        `/lich-hoc/${ma_buoi_hoc}/hoan-thanh`,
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
        hour: new Date(data.bat_dau_luc).getHours(),
        minute: new Date(data.bat_dau_luc).getMinutes(),
        second: 0,
        millisecond: 0,
      });
      const nextStart = origStart.plus({ days: 1 });
      const durMin = Math.max(
        1,
        Math.round(
          (new Date(data.ket_thuc_luc) - new Date(data.bat_dau_luc)) / 60000,
        ),
      );
      return calendarWrite(
        `/lich-hoc/${ma_buoi_hoc}`,
        {
          version: data.version,
          session: {
            ...toSession(data),
            bat_dau_luc: nextStart.toUTC().toISO(),
            ket_thuc_luc: nextStart.plus({ minutes: durMin }).toUTC().toISO(),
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
    .filter((s) => s.loai_bai === "quiz" && isCurrentSessionPractice(s, data))
    .flatMap((s) => s.attempts || [])
    .filter(
      (a) =>
        a.hoan_thanh_luc && a.diem != null && Number.isFinite(Number(a.diem)),
    )
    .sort((a, b) => new Date(b.hoan_thanh_luc) - new Date(a.hoan_thanh_luc));
  const latest = completedQuizAttempts[0];
  const bestQuizScore = completedQuizAttempts.length
    ? Math.max(...completedQuizAttempts.map((a) => Number(a.diem)))
    : null;
  const minCompletionScore = data.completionThreshold ?? 70;
  const meetsCompletion =
    bestQuizScore !== null && bestQuizScore >= minCompletionScore;
  const missed =
      data.trang_thai === "planned" && new Date(data.ket_thuc_luc) < new Date(),
    minutes = Math.max(
      1,
      Math.round(
        (new Date(data.ket_thuc_luc) - new Date(data.bat_dau_luc)) / 60000,
      ),
    );
  const start = localNow()
    .plus({ days: 1 })
    .set({ hour: 19, minute: 0, second: 0, millisecond: 0 });
  const disabled = data.trang_thai === "cancelled" || !lesson.resources.length;
  return (
    <section className={`session-classroom ${chatOpen ? "with-chat" : ""}`}>
      <Link className="session-back" to="/app/study-calendar">
        <ArrowLeft size={16} /> Quay lại lịch học
      </Link>
      <header className="session-classroom-heading">
        <div>
          <span className="session-eyebrow">BUỔI HỌC CỦA BẠN</span>
          <h1>{data.tieu_de}</h1>
          <p>
            {when(data.bat_dau_luc)} · {minutes} phút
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
                    ?.scrollIntoView({
                      behavior: "smooth",
                      block: "bat_dau_luc",
                    }),
                100,
              );
          }}
        >
          <MessageSquare size={18} />
          {chatOpen ? "Ẩn hỏi đáp" : "Hỏi trợ lý"}
        </Button>
        <span className={`session-status ${data.trang_thai}`}>
          {data.trang_thai === "completed"
            ? "Đã hoàn thành"
            : data.trang_thai === "cancelled"
              ? "Đã hủy"
              : "Chưa hoàn thành"}
        </span>
      </header>
      {data.trang_thai === "cancelled" && (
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
              <strong>
                Điều kiện hoàn thành: Quiz ≥ {minCompletionScore}%
              </strong>
              {bestQuizScore !== null ? (
                <p>
                  Điểm cao nhất: <strong>{Math.round(bestQuizScore)}%</strong>
                  {latest &&
                  Math.round(latest.diem) !== Math.round(bestQuizScore)
                    ? ` (gần nhất: ${Math.round(latest.diem)}%)`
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
          {data.trang_thai === "planned" && (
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
                        {r.ten_tai_lieu}
                        <small>
                          Trang {r.trang_bat_dau}–{r.trang_ket_thuc}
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
                        const pageNum = readingPage || resource.trang_bat_dau;
                        setPresetChatQuestion(
                          `Giải thích ngắn gọn nội dung trọng tâm của trang ${pageNum} trong tài liệu buổi học này`,
                        );
                        setChatOpen(true);
                      }}
                    >
                      <MessageSquare size={16} />
                      Hỏi trang {readingPage || resource.trang_bat_dau}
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
                        {r.ten_tai_lieu} · trang {r.trang_bat_dau}–
                        {r.trang_ket_thuc}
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
                    <strong>{document.data.ten_tai_lieu}</strong> · Phạm vi học:
                    trang {resource.trang_bat_dau}–{resource.trang_ket_thuc}
                  </p>
                  <Suspense fallback={<p>Đang chuẩn bị trình đọc PDF…</p>}>
                    <PdfViewer
                      key={`${resource.ma_tai_lieu}:${resource.trang_bat_dau}:${resource.trang_ket_thuc}`}
                      document={document.data}
                      initialPage={resource.trang_bat_dau}
                      trang_bat_dau={resource.trang_bat_dau}
                      trang_ket_thuc={resource.trang_ket_thuc}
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
                    title: quizPresentation.pageLabel,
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
                    {item.kind === "quiz" && (
                      <label className="session-practice-count">
                        <span>Cách trả lời</span>
                        <select
                          value={quizAnswerMode}
                          disabled={disabled || generate.isPending}
                          onChange={(e) => setQuizAnswerMode(e.target.value)}
                        >
                          {QUIZ_ANSWER_MODES.map((mode) => (
                            <option key={mode.value} value={mode.value}>
                              {mode.optionLabel}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {item.kind === "quiz" && quizPresentation.hint && (
                      <p className="hint">{quizPresentation.hint}</p>
                    )}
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
                        {practice.data?.some(
                          (s) =>
                            isCurrentSessionPractice(s, data) &&
                            s.loai_bai === item.kind &&
                            (item.kind !== "quiz" ||
                              (s.quizAnswerMode || "choice") ===
                                quizAnswerMode),
                        )
                          ? "Mở bài gần nhất"
                          : "Bắt đầu luyện"}
                      </Button>
                      {practice.data?.some(
                        (s) =>
                          isCurrentSessionPractice(s, data) &&
                          s.loai_bai === item.kind &&
                          (item.kind !== "quiz" ||
                            (s.quizAnswerMode || "choice") === quizAnswerMode),
                      ) && (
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
              {activeSet &&
                (() => {
                  const activeMeta = practice.data?.find(
                    (s) => s.ma_bai_on_tap === activeSet,
                  );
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
                                  kind: activeMeta.loai_bai,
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
                      {activeMeta &&
                        !isCurrentSessionPractice(activeMeta, data) && (
                          <p role="status" className="session-notice">
                            Bộ này được tạo từ phạm vi cũ, có thể chứa kiến thức
                            ngoài buổi học. Bài làm được giữ để xem lại; hãy tạo
                            bộ mới để luyện và hoàn thành buổi học theo phạm vi
                            hiện tại.
                          </p>
                        )}
                      <Suspense fallback={<p>Đang mở bài luyện…</p>}>
                        <StudyContent
                          key={activeSet}
                          ma_bai_on_tap={activeSet}
                          embedded
                        />
                      </Suspense>
                    </section>
                  );
                })()}
              {!!practice.data?.length && (
                <details className="session-saved-practice">
                  <summary>
                    <span>Bài luyện đã lưu trong buổi</span>
                    <span className="session-saved-count">
                      {practice.data.length} bộ
                    </span>
                  </summary>
                  <ul className="session-saved-list">
                    {practice.data.map((s) => {
                      const isActive = activeSet === s.ma_bai_on_tap;
                      const so_lan_hoan_thanh = (s.attempts || []).filter(
                        (a) =>
                          a.hoan_thanh_luc &&
                          a.diem != null &&
                          Number.isFinite(Number(a.diem)),
                      );
                      const diem_cao_nhat = so_lan_hoan_thanh.length
                        ? Math.max(
                            ...so_lan_hoan_thanh.map((a) => Number(a.diem)),
                          )
                        : null;
                      return (
                        <li key={s.ma_bai_on_tap}>
                          <button
                            type="button"
                            className={`session-saved-item ${isActive ? "is-active" : ""}`}
                            onClick={() => openSet(s.ma_bai_on_tap)}
                          >
                            <div className="session-saved-item-main">
                              <div className="session-saved-item-top">
                                <span
                                  className={`session-saved-kind ${s.loai_bai === "quiz" ? "is-quiz" : "is-flashcards"}`}
                                >
                                  {s.loai_bai === "quiz" ? "Quiz" : "Flashcard"}
                                </span>
                                <strong className="session-saved-title">
                                  {s.ten_bai_on_tap}
                                </strong>
                              </div>
                              <div className="session-saved-meta">
                                {!isCurrentSessionPractice(s, data) && (
                                  <span>
                                    Phạm vi cũ · Không tính hoàn thành buổi hiện
                                    tại
                                  </span>
                                )}
                                <span>
                                  {s.so_cau_hoi}{" "}
                                  {s.loai_bai === "quiz" ? "câu" : "thẻ"}
                                </span>
                                <span>·</span>
                                <span>{s.attempts?.length || 0} lượt học</span>
                                {s.loai_bai === "quiz" &&
                                  diem_cao_nhat !== null && (
                                    <>
                                      <span>·</span>
                                      <span
                                        className={`session-saved-score ${diem_cao_nhat >= minCompletionScore ? "is-pass" : ""}`}
                                      >
                                        Cao nhất {Math.round(diem_cao_nhat)}%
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
          {(missed || (latest && latest.diem < minCompletionScore)) && (
            <section className="session-adjustment">
              <h3>Điều chỉnh việc học</h3>
              {missed && (
                <p>
                  Buổi này đã qua giờ dự kiến. Bạn có thể học ngay hoặc quay lại
                  lịch chọn giờ thay thế.
                </p>
              )}
              {latest && latest.diem < minCompletionScore && (
                <p>
                  Quiz gần nhất dưới {minCompletionScore}% (
                  {Math.round(latest.diem)}/100). Bạn nên ôn lại nội dung chưa
                  nắm và làm lại Quiz đạt tối thiểu {minCompletionScore}% để
                  hoàn thành buổi học.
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
              readingPage={
                tab === "read" ? readingPage || resource?.trang_bat_dau : null
              }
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
            tieu_de: `Ôn lại: ${data.tieu_de}`.slice(0, 200),
            bat_dau_luc: start.toUTC().toISO(),
            ket_thuc_luc: start.plus({ minutes }).toUTC().toISO(),
            googleSync: false,
          }}
          courses={[
            { ma_mon_hoc: data.ma_mon_hoc, name: "Môn học của buổi này" },
          ]}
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
