import { api } from "../../lib/api.js";
import {
  Layers,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Quote,
  RotateCcw,
  Target,
} from "lucide-react";
import { SectionHeading } from "../../components/SectionHeading.jsx";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/useAuth.js";
import { Button } from "../../components/ui/Button.jsx";
import { StatusPanel } from "../../components/StatusPanel.jsx";
import { CitationSource } from "../chat/CitationSource.jsx";
import {
  getSet,
  getAttempt,
  listAttempts,
  startAttempt,
  submitAttempt,
} from "./api.js";

function formatQuestionParts(rawPrompt = "") {
  const cleaned = rawPrompt.replace(/^Theo tài liệu,\s*/iu, "").trim();
  const newlineIdx = cleaned.indexOf("\n");
  let instruction = cleaned;
  let statement = "";
  if (newlineIdx > 0) {
    instruction = cleaned.slice(0, newlineIdx).trim();
    statement = cleaned.slice(newlineIdx + 1).trim();
  } else {
    const colonQuote = cleaned.match(/^(.+?:\s*)["'“‘](.+?)["'”’]([.?!]?)$/u);
    if (colonQuote) {
      instruction = colonQuote[1].trim();
      statement = colonQuote[2].trim();
    } else {
      const colonFormula = cleaned.match(/^(Áp dụng\s+[^:]+:\s*)(.+)$/iu);
      if (colonFormula) {
        instruction = colonFormula[1].trim();
        statement = colonFormula[2].trim();
      }
    }
  }
  if (statement) {
    statement = statement
      .replace(/^["'“‘]|["'”’]$/gu, "")
      .replace(/(?<!_\s*)\(([a-zA-Z\s/]+)\)/g, "___ ($1)");
  } else {
    instruction = instruction.replace(
      /(?<!_\s*)\(([a-zA-Z]+)\)(?=\s+[a-zA-Z])/g,
      "___ ($1)",
    );
  }
  return { instruction, statement };
}

function ProgressReport({ progress, kind, onSelectItem, onStartWeakDrill }) {
  if (!progress || progress.completedAttempts < 1) return null;
  const label = kind === "quiz" ? "điểm" : "%";
  const delta = progress.scoreDelta;
  const prevDelta = progress.deltaFromPrevious;
  return (
    <div
      className="study-progress-report"
      role="region"
      aria-label="Đo lường độ tiến bộ"
    >
      <div className="study-progress-header">
        <h4>
          Đo lường độ tiến bộ ({progress.completedAttempts} lượt hoàn thành)
        </h4>
        {delta != null && (
          <span
            className={`study-progress-badge ${delta > 0 ? "is-positive" : delta < 0 ? "is-negative" : "is-neutral"}`}
          >
            {delta > 0
              ? `Tiến bộ +${delta}% so với lần đầu`
              : delta < 0
                ? `Giảm ${delta}% so với lần đầu`
                : "Giữ nguyên mức điểm so với lần đầu"}
          </span>
        )}
      </div>
      <div className="study-progress-metrics">
        <div className="study-metric-card">
          <small>Lần đầu</small>
          <strong>
            {progress.firstScore ?? 0} {label}
          </strong>
        </div>
        <div className="study-metric-card">
          <small>Gần nhất</small>
          <strong>
            {progress.latestScore ?? 0} {label}
          </strong>
          {prevDelta != null && prevDelta !== 0 && (
            <span className="study-metric-change">
              {prevDelta > 0 ? "+" : ""}{prevDelta}%
            </span>
          )}
        </div>
        <div className="study-metric-card">
          <small>Cao nhất</small>
          <strong>
            {progress.bestScore ?? 0} {label}
          </strong>
        </div>
        <div className="study-metric-card">
          <small>Nắm vững</small>
          <strong>
            {progress.masteredCount}/{progress.totalItems} mục
          </strong>
        </div>
      </div>
      {progress.trend?.length > 1 && (
        <div className="study-progress-trend">
          <small>Biểu đồ tiến trình qua các lần làm:</small>
          <div className="study-trend-bars">
            {progress.trend.map((t) => (
              <div key={t.id} className="study-trend-item">
                <div className="study-trend-bar-track">
                  <div
                    className="study-trend-bar-fill"
                    style={{
                      height: `${Math.max(8, Math.min(100, t.score))}%`,
                    }}
                  />
                </div>
                <strong>{Math.round(t.score)}%</strong>
                <span>Lần {t.attemptNumber}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {progress.improvedItems?.length > 0 && (
        <div className="study-progress-group is-improved">
          <h5>
            Các câu/thẻ đã khắc phục & tiến bộ ở lượt này (
            {progress.improvedItems.length})
          </h5>
          <ul>
            {progress.improvedItems.map((item) => (
              <li key={item.itemId}>
                <button
                  type="button"
                  className="study-progress-jump"
                  onClick={() => onSelectItem(item.position - 1)}
                >
                  <span className="study-progress-jump-badge">
                    Mục {item.position}
                  </span>
                  <span className="study-progress-jump-text">
                    {item.prompt}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {progress.weakItems?.length > 0 && (
        <div className="study-progress-group is-weak">
          <div className="study-weak-group-head">
            <h5>Các câu/thẻ cần ôn kỹ thêm ({progress.weakItems.length})</h5>
            {onStartWeakDrill && (
              <Button variant="primary" onClick={onStartWeakDrill}>
                <Target size={15} />
                Ôn riêng {progress.weakItems.length}{" "}
                {kind === "quiz" ? "câu sai" : "thẻ chưa thuộc"}
              </Button>
            )}
          </div>
          <ul tabIndex={0} aria-label="Các câu hoặc thẻ cần ôn kỹ thêm">
            {progress.weakItems.map((item) => (
              <li key={item.itemId}>
                <button
                  type="button"
                  className="study-progress-jump"
                  onClick={() => onSelectItem(item.position - 1)}
                >
                  <span className="study-progress-jump-badge">
                    Mục {item.position}
                    {item.failCount >= 2
                      ? ` · Chưa đạt ${item.failCount} lần`
                      : ""}
                  </span>
                  <span className="study-progress-jump-text">
                    {item.prompt}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function StudyPage() {
  const { setId } = useParams();
  const [params] = useSearchParams();
  return (
    <StudyContent key={`${setId}:${params.get("attempt") ?? ""}`} setId={setId} />
  );
}

export function StudyContent({ setId, embedded = false }) {
  const { data: auth } = useAuth();
  const supportsLearningAttempts = auth.schemaVersion === 16;
  const client = useQueryClient();
  const [params, updateParams] = useSearchParams();
  const attemptParam = embedded ? "studyAttempt" : "attempt";
  const attemptId = params.get(attemptParam);
  const draftStorageKey = attemptId
    ? `study-draft:${auth.user.id}:${attemptId}`
    : null;

  function setParams(value) {
    updateParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value.attempt) next.set(attemptParam, value.attempt);
      else next.delete(attemptParam);
      return next;
    });
  }

  const [citationItem, setCitationItem] = useState(null);
  const [summaryGroup, setSummaryGroup] = useState(null);
  const [index, setIndex] = useState(() => {
    if (!draftStorageKey) return 0;
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftStorageKey) || "{}");
      return Number.isInteger(saved.index) && saved.index >= 0 ? saved.index : 0;
    } catch {
      return 0;
    }
  });
  const [flipped, setFlipped] = useState(false);
  const [citation, setCitation] = useState(null);
  const [answers, setAnswers] = useState(() => {
    if (!draftStorageKey) return {};
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftStorageKey) || "{}");
      return saved.answers && typeof saved.answers === "object"
        ? saved.answers
        : {};
    } catch {
      return {};
    }
  });
  const [weakDrill, setWeakDrill] = useState(null);
  const flashcardRef = useRef(null);
  const startRequest = useRef(null);
  const submission = useRef(null);
  const [submissionLocked, setSubmissionLocked] = useState(false);

  const set = useQuery({
    queryKey: ["learning", "set", auth.user.id, setId],
    queryFn: ({ signal }) => getSet(setId, signal),
    retry: false,
  });
  const attemptKey = ["learning", "attempt", auth.user.id, attemptId];
  const attempt = useQuery({
    queryKey: attemptKey,
    queryFn: ({ signal }) => getAttempt(attemptId, signal),
    enabled: !!attemptId,
    retry: false,
  });
  const historyKey = ["learning", "attempts", auth.user.id, setId];
  const history = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) => listAttempts(setId, signal),
    enabled: set.data?.kind === "quiz" || supportsLearningAttempts,
    retry: false,
  });

  const data = set.data;
  const activeAttempt = attempt.data?.setId === setId ? attempt.data : null;
  const completed = !!activeAttempt?.completedAt;
  const items = activeAttempt?.set.items ?? data?.items ?? [];

  useEffect(() => {
    if (!draftStorageKey || completed) return;
    try {
      sessionStorage.setItem(
        draftStorageKey,
        JSON.stringify({ answers, index }),
      );
    } catch {
      /* storage full or private mode */
    }
  }, [draftStorageKey, answers, index, completed]);

  const start = useMutation({
    mutationFn: () => {
      startRequest.current ??= crypto.randomUUID();
      return startAttempt(setId, startRequest.current, auth.csrfToken);
    },
    retry: false,
    onSuccess: (result) => {
      client.setQueryData(
        ["learning", "attempt", auth.user.id, result.id],
        result,
      );
      setParams({ attempt: result.id });
      setIndex(0);
      setAnswers({});
      setWeakDrill(null);
      submission.current = null;
      setSubmissionLocked(false);
      setCitation(null);
      setSummaryGroup(null);
      setFlipped(false);
      confirm.reset();
      submit.reset();
      requestAnimationFrame(() => {
        flashcardRef.current?.focus({ preventScroll: true });
        flashcardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      client.invalidateQueries({ queryKey: historyKey });
    },
  });

  const submit = useMutation({
    mutationFn: (payload) => submitAttempt(attemptId, payload, auth.csrfToken),
    retry: false,
    onSuccess: (result) => {
      if (draftStorageKey) {
        try {
          sessionStorage.removeItem(draftStorageKey);
        } catch {
          /* ignore */
        }
      }
      client.setQueryData(
        ["learning", "attempt", auth.user.id, result.id],
        result,
      );
      client.invalidateQueries({ queryKey: historyKey });
      client.invalidateQueries({ queryKey: ["session-practice", auth.user.id] });
    },
    onError: () => client.invalidateQueries({ queryKey: attemptKey }),
  });

  const confirm = useMutation({
    mutationFn: (body) =>
      api(`/learning-attempts/${attemptId}/confirm-answer`, {
        method: "POST",
        body,
        csrfToken: auth.csrfToken,
      }),
    onSuccess: (result, body) => {
      client.setQueryData(
        ["learning", "attempt", auth.user.id, result.id],
        result,
      );
      if (body.memory) {
        const nextIndex = items.findIndex(
          (item, itemIndex) =>
            itemIndex > index &&
            !result.answers.some((answer) => answer.itemId === item.id),
        );
        if (nextIndex >= 0) {
          setIndex(nextIndex);
          setFlipped(false);
          setCitation(null);
        } else if (result.answers.length === items.length) {
          submit.mutate([]);
        }
      }
    },
  });

  useEffect(() => {
    if (!data || !items.length || weakDrill) return;
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        document.activeElement?.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (data.kind === "flashcards") {
        const currentCard = items[index];
        if (!currentCard) return;
        if (e.code === "Space") {
          e.preventDefault();
          if (supportsLearningAttempts && !activeAttempt && !start.isPending) {
            start.mutate();
          }
          setFlipped((v) => !v);
        } else if (e.key === "ArrowLeft" && index > 0) {
          e.preventDefault();
          setIndex((i) => i - 1);
          setFlipped(false);
          setCitation(null);
        } else if (e.key === "ArrowRight" && index < items.length - 1) {
          e.preventDefault();
          setIndex((i) => i + 1);
          setFlipped(false);
          setCitation(null);
        } else if (
          supportsLearningAttempts &&
          flipped &&
          activeAttempt &&
          !completed &&
          !confirm.isPending &&
          !activeAttempt.answers.some((a) => a.itemId === currentCard.id) &&
          ["1", "2", "3", "4"].includes(e.key)
        ) {
          e.preventDefault();
          const mem = ["again", "hard", "good", "easy"][Number(e.key) - 1];
          confirm.mutate({ itemId: currentCard.id, memory: mem });
        }
        return;
      }

      if (!attemptId || !activeAttempt) return;
      const currentItem = items[index];
      if (!currentItem) return;
      const savedAns = activeAttempt.answers.find(
        (a) => a.itemId === currentItem.id,
      );
      const revealed = completed || !!savedAns?.locked;
      const locked =
        revealed || submit.isPending || submissionLocked || confirm.isPending;

      const keyUpper = e.key.toUpperCase();
      const choiceMap = { "1": 0, "2": 1, "3": 2, "4": 3, A: 0, B: 1, C: 2, D: 3 };
      if (!locked && Object.hasOwn(choiceMap, keyUpper)) {
        const choiceIdx = choiceMap[keyUpper];
        if (choiceIdx < (currentItem.choices?.length || 0)) {
          e.preventDefault();
          setAnswers((v) => ({ ...v, [currentItem.id]: choiceIdx }));
        }
      } else if (e.key === "ArrowLeft" && index > 0 && !submit.isPending) {
        e.preventDefault();
        setIndex((i) => i - 1);
        setCitation(null);
      } else if (
        e.key === "ArrowRight" &&
        index < items.length - 1 &&
        !submit.isPending &&
        (completed ||
          answers[currentItem.id] !== undefined ||
          savedAns?.locked)
      ) {
        e.preventDefault();
        setIndex((i) => i + 1);
        setCitation(null);
      } else if (e.key === "Enter") {
        if (
          !locked &&
          supportsLearningAttempts &&
          answers[currentItem.id] !== undefined
        ) {
          e.preventDefault();
          confirm.mutate({
            itemId: currentItem.id,
            choice: answers[currentItem.id] ?? null,
          });
        } else if (revealed && index < items.length - 1) {
          e.preventDefault();
          setIndex((i) => i + 1);
          setCitation(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    data,
    items,
    index,
    flipped,
    activeAttempt,
    completed,
    attemptId,
    answers,
    weakDrill,
    confirm.isPending,
    submit.isPending,
    submissionLocked,
  ]);

  function selectAttempt(id) {
    setParams({ attempt: id });
    setIndex(0);
    setAnswers({});
    setWeakDrill(null);
    submission.current = null;
    setSubmissionLocked(false);
    setCitation(null);
    submit.reset();
  }

  function launchWeakDrill() {
    const weakIds = new Set(
      (activeAttempt?.progress?.weakItems || []).map((w) => String(w.itemId)),
    );
    const subset = items.filter((it) => weakIds.has(String(it.id)));
    if (!subset.length) return;
    setWeakDrill({
      items: subset,
      index: 0,
      flipped: false,
      choices: {},
      checked: {},
    });
    setCitation(null);
  }

  if (set.isPending) return <StatusPanel title="Đang tải bộ học…" />;
  if (set.isError)
    return (
      <StatusPanel title="Không thể mở bộ học" retry={() => set.refetch()}>
        <p>{set.error.message}</p>
        <Link to="/app/courses">Môn học của tôi</Link>
      </StatusPanel>
    );

  const card = items[index];
  function sources(item) {
    return (
      <div className="study-actions study-answer-sources">
        {item.citations.map((source, i) => (
          <Button
            key={i}
            onClick={() => {
              setCitation(source);
              setCitationItem(item.id);
            }}
          >
            <Quote size={15} aria-hidden="true" />
            {source.fileName} · tr. {source.pageFrom}
            {source.pageTo !== source.pageFrom ? `–${source.pageTo}` : ""}
            {source.sourceDeleted ? " (nguồn không còn sẵn sàng)" : ""}
          </Button>
        ))}
      </div>
    );
  }

  if (weakDrill) {
    const drillItem = weakDrill.items[weakDrill.index];
    const drillChosen = weakDrill.choices[drillItem.id];
    const drillRevealed = !!weakDrill.checked[drillItem.id];
    const parts =
      data.kind === "quiz" ? formatQuestionParts(drillItem.prompt) : null;
    const allChecked =
      data.kind === "quiz" &&
      weakDrill.items.every((it) => weakDrill.checked[it.id]);
    const drillCorrectCount =
      data.kind === "quiz"
        ? weakDrill.items.filter(
            (it) =>
              weakDrill.checked[it.id] &&
              weakDrill.choices[it.id] === it.correctIndex,
          ).length
        : 0;

    return (
      <section
        className={`study-panel study-player${embedded ? " study-player--embedded" : ""}`}
      >
        <div className="study-drill-banner">
          <div>
            <strong>
              Chế độ ôn tập trung ({weakDrill.index + 1}/
              {weakDrill.items.length}{" "}
              {data.kind === "quiz" ? "câu cần khắc phục" : "thẻ chưa thuộc"})
            </strong>
            <small>
              Luyện dứt điểm các mục bạn làm sai trước khi bắt đầu lượt tính
              điểm mới.
            </small>
          </div>
          <Button onClick={() => setWeakDrill(null)}>
            Quay lại bảng kết quả
          </Button>
        </div>

        {data.kind === "flashcards" ? (
          <>
            <button
              type="button"
              className="study-flashcard"
              ref={flashcardRef}
              aria-pressed={weakDrill.flipped}
              onClick={() =>
                setWeakDrill((d) => ({ ...d, flipped: !d.flipped }))
              }
            >
              <span
                key={`${drillItem.id}:${weakDrill.flipped}`}
                className="study-flashcard-face"
              >
                {weakDrill.flipped ? drillItem.answer : drillItem.prompt}
              </span>
              <small className="study-flashcard-hint">
                {weakDrill.flipped
                  ? "Bấm vào thẻ để xem câu hỏi"
                  : "Bấm vào thẻ để xem đáp án"}
              </small>
            </button>
            {weakDrill.flipped && drillItem.citations?.length > 0 && sources(drillItem)}
            <div className="study-actions">
              <Button
                disabled={weakDrill.index === 0}
                onClick={() =>
                  setWeakDrill((d) => ({
                    ...d,
                    index: d.index - 1,
                    flipped: false,
                  }))
                }
              >
                ← Thẻ trước
              </Button>
              {weakDrill.index < weakDrill.items.length - 1 ? (
                <Button
                  variant="primary"
                  onClick={() =>
                    setWeakDrill((d) => ({
                      ...d,
                      index: d.index + 1,
                      flipped: false,
                    }))
                  }
                >
                  Thẻ tiếp →
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={start.isPending}
                  onClick={() => {
                    setWeakDrill(null);
                    start.mutate();
                  }}
                >
                  <RotateCcw size={15} />
                  Đã ôn xong · Bắt đầu lượt mới
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <fieldset className="study-question">
              <legend className="study-question-header">
                <span className="study-question-badge">
                  Mục {drillItem.position}
                </span>
                <span className="study-question-instruction">
                  {parts.instruction}
                </span>
              </legend>
              {parts.statement && (
                <div className="study-question-statement">{parts.statement}</div>
              )}
              {drillItem.choices.map((choice, j) => {
                const selected = drillChosen === j;
                const isRight = drillRevealed && drillItem.correctIndex === j;
                const isWrong = drillRevealed && selected && !isRight;
                return (
                  <label
                    key={j}
                    className={`study-choice${isRight ? " study-choice--correct" : isWrong ? " study-choice--incorrect" : ""}`}
                  >
                    <input
                      type="radio"
                      name={`drill-${drillItem.id}`}
                      checked={selected}
                      disabled={drillRevealed}
                      onChange={() =>
                        setWeakDrill((d) => ({
                          ...d,
                          choices: { ...d.choices, [drillItem.id]: j },
                        }))
                      }
                    />
                    <span className="study-choice-letter" aria-hidden="true">
                      {String.fromCharCode(65 + j)}
                    </span>
                    <span className="study-choice-text">{choice}</span>
                    {isRight && (
                      <span className="study-choice-badge">
                        <CheckCircle2 size={16} />
                        Đáp án đúng
                      </span>
                    )}
                    {isWrong && (
                      <span className="study-choice-badge">
                        <XCircle size={16} />
                        Chưa đúng
                      </span>
                    )}
                  </label>
                );
              })}
              {!drillRevealed ? (
                <div className="study-question-actions">
                  <Button
                    variant="primary"
                    disabled={drillChosen === undefined}
                    onClick={() =>
                      setWeakDrill((d) => ({
                        ...d,
                        checked: { ...d.checked, [drillItem.id]: true },
                      }))
                    }
                  >
                    Kiểm tra đáp án
                  </Button>
                </div>
              ) : (
                <div
                  className={`study-answer study-answer--${drillChosen === drillItem.correctIndex ? "correct" : "incorrect"}`}
                >
                  <p className="study-answer-status">
                    {drillChosen === drillItem.correctIndex ? (
                      <>
                        <CheckCircle2 size={19} /> Bạn đã khắc phục đúng câu này!
                      </>
                    ) : (
                      <>
                        <XCircle size={19} /> Vẫn chưa chính xác — hãy xem kỹ giải
                        thích bên dưới
                      </>
                    )}
                  </p>
                  {drillItem.explanation && (
                    <p className="study-explanation">{drillItem.explanation}</p>
                  )}
                  {drillItem.citations?.length > 0 && (
                    <div className="study-answer-evidence">
                      <p>
                        <Quote size={16} /> Nguồn của đáp án
                      </p>
                      {sources(drillItem)}
                    </div>
                  )}
                </div>
              )}
            </fieldset>
            <div className="quiz-navigation">
              <Button
                disabled={weakDrill.index === 0}
                onClick={() =>
                  setWeakDrill((d) => ({ ...d, index: d.index - 1 }))
                }
              >
                ← Câu trước
              </Button>
              {weakDrill.index < weakDrill.items.length - 1 && (
                <Button
                  variant="primary"
                  onClick={() =>
                    setWeakDrill((d) => ({ ...d, index: d.index + 1 }))
                  }
                >
                  Câu tiếp →
                </Button>
              )}
              {allChecked && (
                <Button
                  variant="primary"
                  disabled={start.isPending}
                  onClick={() => {
                    startRequest.current = null;
                    setWeakDrill(null);
                    start.mutate();
                  }}
                >
                  <RotateCcw size={15} />
                   Đúng {drillCorrectCount}/{weakDrill.items.length} · Làm lượt mới
                  nâng điểm
                </Button>
              )}
            </div>
          </>
        )}
        {citation && citationItem === drillItem.id && (
          <CitationSource
            inline
            key={`${citation.documentId}:${citation.chunkId}`}
            citation={citation}
            close={() => setCitation(null)}
          />
        )}
      </section>
    );
  }

  return (
    <section
      className={`study-panel study-player${embedded ? " study-player--embedded" : ""}`}
    >
      {!embedded && <Link to={`/app/courses/${data.courseId}`}>← Về môn học</Link>}
      <SectionHeading
        icon={Layers}
        eyebrow={data.kind === "quiz" ? "ÔN TẬP · QUIZ" : "ÔN TẬP · FLASHCARD"}
        title={data.title}
      />
      <p>
        {data.kind === "quiz" ? "Quiz trắc nghiệm" : "Flashcard"} ·{" "}
        {data.itemCount} mục · dựa trên {data.sourceCount} trích đoạn.{" "}
        {data.source === "manual"
          ? "Thẻ do bạn tự nhập."
          : data.source === "rules" || data.model?.startsWith("document-rules-")
            ? "Tạo từ tài liệu bằng quy tắc."
            : `Mô hình: ${data.model || "chưa xác định"}. Cần đối chiếu nguồn.`}
      </p>
      {data.kind === "flashcards" ? (
        card ? (
          <>
            <p aria-live="polite">
              Thẻ {index + 1}/{items.length} · {flipped ? "Mặt sau" : "Mặt trước"}
            </p>
            <button
              type="button"
              className="study-flashcard"
              aria-pressed={flipped}
              disabled={start.isPending}
              onClick={() => {
                if (supportsLearningAttempts && !activeAttempt && !start.isPending)
                  start.mutate();
                setFlipped((v) => !v);
              }}
            >
              <span key={`${card.id}:${flipped}`} className="study-flashcard-face">
                {flipped ? card.answer : card.prompt}
              </span>
              <small className="study-flashcard-hint">
                {flipped
                  ? "Bấm vào thẻ (hoặc phím Space) để xem câu hỏi"
                  : "Bấm vào thẻ (hoặc phím Space) để xem đáp án"}
              </small>
            </button>
            <small className="study-shortcut-hint">
              Phím tắt: Space lật thẻ · 1–4 đánh giá mức nhớ · ←/→ chuyển thẻ
            </small>
            {completed && (
              <div className="study-memory-summary" role="status">
                <h3>Tổng kết lượt học</h3>
                <p>
                  Đã đánh giá {activeAttempt.answers.length}/{items.length} thẻ.
                </p>
                <div className="study-memory-summary-counts">
                  {[
                    ["again", "Học lại"],
                    ["hard", "Khó"],
                    ["good", "Nhớ"],
                    ["easy", "Rất nhớ"],
                  ].map(([memory, label]) => (
                    <button
                      type="button"
                      className={`study-memory-summary--${memory}`}
                      key={memory}
                      onClick={() =>
                        setSummaryGroup(summaryGroup === memory ? null : memory)
                      }
                    >
                      {label}
                      <strong>
                        {
                          activeAttempt.answers.filter(
                            (answer) => answer.memory === memory,
                          ).length
                        }
                      </strong>
                    </button>
                  ))}
                </div>
                {summaryGroup && (
                  <div className="study-memory-card-list">
                    <h4>
                      {
                        [
                          ["again", "Học lại"],
                          ["hard", "Khó"],
                          ["good", "Nhớ"],
                          ["easy", "Rất nhớ"],
                        ].find(([memory]) => memory === summaryGroup)?.[1]
                      }{" "}
                      · thẻ đã đánh giá
                    </h4>
                    {activeAttempt.answers
                      .filter((answer) => answer.memory === summaryGroup)
                      .map((answer) => {
                        const item = items.find(
                          (candidate) => candidate.id === answer.itemId,
                        );
                        return item ? (
                          <button
                            type="button"
                            key={item.id}
                            onClick={() => {
                              setIndex(items.indexOf(item));
                              setFlipped(true);
                              setCitation(null);
                            }}
                          >
                            <strong>{item.prompt}</strong>
                            <span>{item.answer}</span>
                          </button>
                        ) : null;
                      })}
                    {!activeAttempt.answers.some(
                      (answer) => answer.memory === summaryGroup,
                    ) && <p>Không có thẻ ở mức này.</p>}
                  </div>
                )}
                <ProgressReport
                  progress={activeAttempt.progress}
                  kind="flashcards"
                  onSelectItem={(idx) => {
                    setIndex(idx);
                    setFlipped(true);
                    setCitation(null);
                  }}
                  onStartWeakDrill={
                    activeAttempt.progress?.weakItems?.length > 0
                      ? launchWeakDrill
                      : null
                  }
                />
                <Button
                  variant="primary"
                  disabled={start.isPending}
                  onClick={() => {
                    startRequest.current = null;
                    start.mutate();
                  }}
                >
                  {start.isPending ? "Đang bắt đầu…" : "Học lượt mới"}
                </Button>
                {start.isError && <p role="alert">{start.error.message}</p>}
              </div>
            )}
            <div className="study-actions">
              <Button
                disabled={index === 0}
                onClick={() => {
                  setIndex((i) => i - 1);
                  setFlipped(false);
                  setCitation(null);
                }}
              >
                Thẻ trước
              </Button>
              <Button
                disabled={index >= items.length - 1}
                onClick={() => {
                  setIndex((i) => i + 1);
                  setFlipped(false);
                  setCitation(null);
                }}
              >
                Thẻ sau
              </Button>
              <Button
                disabled={start.isPending}
                onClick={() => {
                  if (completed) {
                    startRequest.current = null;
                    start.mutate();
                  } else {
                    setIndex(0);
                    setFlipped(false);
                    setCitation(null);
                  }
                }}
              >
                {completed ? "Học lượt mới" : "Về thẻ đầu"}
              </Button>
            </div>
            {start.isError && <p role="alert">{start.error.message}</p>}
            {flipped && sources(card)}
            {supportsLearningAttempts &&
              flipped &&
              activeAttempt &&
              !completed && (
                <div
                  className="study-actions study-memory-actions"
                  aria-label="Đánh giá mức độ ghi nhớ"
                >
                  {["again", "hard", "good", "easy"].map((memory, i) => (
                    <Button
                      className={`study-memory-button study-memory-button--${memory}`}
                      key={memory}
                      disabled={
                        confirm.isPending ||
                        activeAttempt.answers.some((a) => a.itemId === card.id)
                      }
                      onClick={() => confirm.mutate({ itemId: card.id, memory })}
                    >
                      <span>
                        {i + 1}. {["Học lại", "Khó", "Nhớ", "Rất nhớ"][i]}
                      </span>
                      <small>
                        {
                          [
                            "Chưa nhớ · ôn sớm",
                            "Cần thêm lượt xem",
                            "Đã nhớ câu trả lời",
                            "Nhớ rất rõ",
                          ][i]
                        }
                      </small>
                    </Button>
                  ))}
                  {activeAttempt.answers.length === items.length && (
                    <Button
                      className="study-memory-complete"
                      disabled={submit.isPending}
                      onClick={() => submit.mutate([])}
                    >
                      Hoàn thành lượt học
                    </Button>
                  )}
                </div>
              )}
            {confirm.isError && <p role="alert">{confirm.error.message}</p>}
            {submit.isError && <p role="alert">{submit.error.message}</p>}
          </>
        ) : (
          <p>Bộ học không có thẻ.</p>
        )
      ) : (
        <>
          {!attemptId && (
            <>
              <p>
                Mỗi câu có một đáp án đúng. Điểm tính trên thang 100. Hỗ trợ phím
                tắt bàn phím để làm nhanh.
              </p>
              <Button
                variant="primary"
                disabled={start.isPending}
                onClick={() => {
                  startRequest.current = null;
                  start.mutate();
                }}
              >
                {start.isPending ? "Đang bắt đầu…" : "Bắt đầu làm quiz"}
              </Button>
              {start.isError && <p role="alert">{start.error.message}</p>}
            </>
          )}
          {attemptId &&
            (attempt.isPending ? (
              <p role="status">Đang tải lần làm bài…</p>
            ) : attempt.isError ? (
              <p role="alert">
                {attempt.error.message}{" "}
                <Button onClick={() => attempt.refetch()}>Thử lại</Button>
              </p>
            ) : !activeAttempt ? (
              <p role="alert">Lần làm bài không thuộc bộ học này.</p>
            ) : (
              <>
                {completed && (
                  <>
                    <p className="study-result" role="status">
                      Kết quả: {activeAttempt.correctCount}/
                      {activeAttempt.totalQuestions} câu đúng ·{" "}
                      {activeAttempt.score}/100 điểm
                    </p>
                    <ProgressReport
                      progress={activeAttempt.progress}
                      kind="quiz"
                      onSelectItem={(idx) => {
                        setIndex(idx);
                        setCitation(null);
                      }}
                      onStartWeakDrill={
                        activeAttempt.progress?.weakItems?.length > 0
                          ? launchWeakDrill
                          : null
                      }
                    />
                  </>
                )}
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!submission.current)
                      submission.current = items.map((item) => ({
                        itemId: item.id,
                        choice: Object.hasOwn(answers, item.id)
                          ? answers[item.id]
                          : (activeAttempt.answers.find(
                              (a) => a.itemId === item.id,
                            )?.choice ?? null),
                      }));
                    setSubmissionLocked(true);
                    submit.mutate(submission.current);
                  }}
                >
                  <div className="quiz-progress" aria-live="polite">
                    <span>
                      Câu {index + 1}/{items.length}
                    </span>
                    <span>
                      {completed
                        ? "Xem đáp án"
                        : `${
                            items.filter(
                              (it) =>
                                answers[it.id] !== undefined &&
                                answers[it.id] !== null ||
                                activeAttempt.answers.some(
                                  (a) => a.itemId === it.id && a.choice != null,
                                ),
                            ).length
                          }/${items.length} câu đã chọn`}
                    </span>
                    <progress
                      aria-label="Tiến độ câu hỏi"
                      value={index + 1}
                      max={items.length}
                    />
                  </div>
                  {items.length > 1 && (
                    <div
                      className="quiz-palette"
                      role="navigation"
                      aria-label="Chọn nhanh câu hỏi"
                    >
                      {items.map((qItem, qIdx) => {
                        const saved = activeAttempt.answers.find(
                          (a) => a.itemId === qItem.id,
                        );
                        const isRev = completed || !!saved?.locked;
                        let stateClass = "";
                        if (isRev) {
                          stateClass = saved?.correct
                            ? "is-correct"
                            : saved?.choice == null
                              ? "is-skipped"
                              : "is-incorrect";
                        } else if (
                          answers[qItem.id] !== undefined &&
                          answers[qItem.id] !== null
                        ) {
                          stateClass = "is-answered";
                        } else if (answers[qItem.id] === null) {
                          stateClass = "is-skipped";
                        }
                        return (
                          <button
                            key={qItem.id}
                            type="button"
                            className={`quiz-palette-btn ${stateClass} ${qIdx === index ? "is-current" : ""}`}
                            aria-label={`Đến câu ${qIdx + 1}`}
                            aria-current={qIdx === index ? "step" : undefined}
                            disabled={submit.isPending}
                            onClick={() => {
                              setIndex(qIdx);
                              setCitation(null);
                            }}
                          >
                            {qIdx + 1}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <small className="study-shortcut-hint">
                    Phím tắt: 1–4 hoặc A–D chọn đáp án · Enter xác nhận/qua câu ·
                    ←/→ chuyển câu
                  </small>
                  {items.slice(index, index + 1).map((item) => {
                    const i = index;
                    const answer = activeAttempt.answers.find(
                      (a) => a.itemId === item.id,
                    );
                    const revealed = completed || !!answer?.locked;
                    const skipped = answer?.choice == null;
                    const result = answer?.correct
                      ? "correct"
                      : skipped
                        ? "skipped"
                        : "incorrect";
                    const ResultIcon = answer?.correct
                      ? CheckCircle2
                      : skipped
                        ? MinusCircle
                        : XCircle;
                    const locked =
                      revealed ||
                      submit.isPending ||
                      submissionLocked ||
                      confirm.isPending;
                    const parts = formatQuestionParts(item.prompt);
                    return (
                      <fieldset
                        className={`study-question${completed ? ` study-question--${result}` : ""}`}
                        key={item.id}
                      >
                        <legend className="study-question-header">
                          <span className="study-question-badge">
                            Câu {i + 1}
                          </span>
                          <span className="study-question-instruction">
                            {parts.instruction}
                          </span>
                        </legend>
                        {parts.statement && (
                          <div className="study-question-statement">
                            {parts.statement}
                          </div>
                        )}
                        {item.choices.map((choice, j) => {
                          const selected =
                            (revealed ? answer?.choice : answers[item.id]) === j;
                          const correct = revealed && item.correctIndex === j;
                          const incorrect = revealed && selected && !correct;
                          return (
                            <label
                              key={j}
                              className={`study-choice${correct ? " study-choice--correct" : incorrect ? " study-choice--incorrect" : ""}`}
                            >
                              <input
                                type="radio"
                                name={`question-${item.id}`}
                                value={j}
                                disabled={locked}
                                checked={selected}
                                onChange={() =>
                                  setAnswers((v) => ({ ...v, [item.id]: j }))
                                }
                              />
                              <span
                                className="study-choice-letter"
                                aria-hidden="true"
                              >
                                {String.fromCharCode(65 + j)}
                              </span>
                              <span className="study-choice-text">{choice}</span>
                              {correct && (
                                <span className="study-choice-badge">
                                  <CheckCircle2 size={16} aria-hidden="true" />
                                  Đáp án đúng
                                </span>
                              )}
                              {incorrect && (
                                <span className="study-choice-badge">
                                  <XCircle size={16} aria-hidden="true" />
                                  Bạn chọn · Sai
                                </span>
                              )}
                            </label>
                          );
                        })}
                        {!revealed && (
                          <div className="study-question-actions">
                            <Button
                              disabled={locked}
                              onClick={() => {
                                setAnswers((v) => ({ ...v, [item.id]: null }));
                                if (index < items.length - 1) {
                                  setIndex((idx) => idx + 1);
                                  setCitation(null);
                                }
                              }}
                            >
                              Bỏ qua câu này
                            </Button>
                            {supportsLearningAttempts && (
                              <Button
                                variant="primary"
                                disabled={
                                  locked || answers[item.id] === undefined
                                }
                                onClick={() =>
                                  confirm.mutate({
                                    itemId: item.id,
                                    choice: answers[item.id] ?? null,
                                  })
                                }
                              >
                                Kiểm tra đáp án
                              </Button>
                            )}
                          </div>
                        )}
                        {revealed && (
                          <div
                            className={`study-answer study-answer--${result}`}
                          >
                            <p className="study-answer-status">
                              <ResultIcon size={19} aria-hidden="true" />
                              {answer?.correct
                                ? "Trả lời đúng"
                                : skipped
                                  ? "Bạn đã bỏ qua câu này"
                                  : "Trả lời chưa đúng"}
                            </p>
                            <p className="study-answer-key">
                              Đáp án đúng:{" "}
                              <strong>{item.choices[item.correctIndex]}</strong>
                            </p>
                            {item.explanation && (
                              <p className="study-explanation">
                                {item.explanation}
                              </p>
                            )}
                            <div className="study-answer-evidence">
                              <p>
                                <Quote size={16} aria-hidden="true" />
                                Nguồn của đáp án
                              </p>
                              {item.citations?.length ? (
                                sources(item)
                              ) : (
                                <p className="muted">
                                  Bộ học này chưa có trích dẫn được lưu.
                                </p>
                              )}
                            </div>
                            {citation && citationItem === item.id && (
                              <CitationSource
                                inline
                                key={`${citation.documentId}:${citation.chunkId}`}
                                citation={citation}
                                close={() => setCitation(null)}
                              />
                            )}
                          </div>
                        )}
                      </fieldset>
                    );
                  })}
                  <div className="quiz-navigation">
                    <Button
                      disabled={
                        index === 0 ||
                        submit.isPending ||
                        (submissionLocked && !completed)
                      }
                      onClick={() => {
                        setIndex((i) => i - 1);
                        setCitation(null);
                      }}
                    >
                      ← Câu trước
                    </Button>
                    {index < items.length - 1 && (
                      <Button
                        variant="primary"
                        disabled={
                          submit.isPending ||
                          (submissionLocked && !completed) ||
                          (!completed &&
                            answers[items[index]?.id] === undefined &&
                            !activeAttempt.answers.some(
                              (a) =>
                                a.itemId === items[index]?.id && a.locked,
                            ))
                        }
                        onClick={() => {
                          setIndex((i) => i + 1);
                          setCitation(null);
                        }}
                      >
                        Câu tiếp →
                      </Button>
                    )}
                  </div>
                  {!completed && index === items.length - 1 && (
                    <>
                      <p className="hint">
                        Lựa chọn đang làm dở được tự động giữ tạm trên trình
                        duyệt cho đến khi bạn nộp bài.
                      </p>
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={
                          submit.isPending ||
                          (!submissionLocked &&
                            answers[items[index]?.id] === undefined &&
                            !activeAttempt.answers.some(
                              (a) =>
                                a.itemId === items[index]?.id && a.locked,
                            ))
                        }
                      >
                        {submit.isPending
                          ? "Đang chấm…"
                          : submissionLocked
                            ? "Gửi lại bài đã nộp"
                            : "Nộp bài & xem kết quả"}
                      </Button>
                    </>
                  )}
                </form>
                {confirm.isError && <p role="alert">{confirm.error.message}</p>}
                {submit.isError && (
                  <p role="alert">
                    {submit.error.message}{" "}
                    <Button onClick={() => attempt.refetch()}>
                      Kiểm tra kết quả đã lưu
                    </Button>
                  </p>
                )}
                {completed && (
                  <div className="study-actions">
                    {activeAttempt.progress?.weakItems?.length > 0 && (
                      <Button variant="primary" onClick={launchWeakDrill}>
                        <Target size={15} />
                        Ôn riêng {activeAttempt.progress.weakItems.length} câu
                        sai
                      </Button>
                    )}
                    <Button
                      disabled={submit.isPending || start.isPending}
                      onClick={() => {
                        startRequest.current = null;
                        start.mutate();
                      }}
                    >
                      <RotateCcw size={15} />
                      Làm lượt mới
                    </Button>
                  </div>
                )}
              </>
            ))}
          <details className="study-attempt-history">
            <summary>Lần làm bài gần đây</summary>
            {history.isPending ? (
              <p>Đang tải…</p>
            ) : history.isError ? (
              <p role="alert">
                {history.error.message}{" "}
                <Button onClick={() => history.refetch()}>Thử lại</Button>
              </p>
            ) : (
              <>
                <p>Tối đa 50 lượt gần nhất.</p>
                {!history.data?.length ? (
                  <p>Chưa có lần làm bài.</p>
                ) : (
                  <ul>
                    {history.data.map((row) => (
                      <li key={row.id}>
                        <Button
                          disabled={start.isPending || submit.isPending}
                          onClick={() => selectAttempt(row.id)}
                        >
                          {data.title} ·{" "}
                          {row.startedAt
                            ? new Date(row.startedAt).toLocaleString("vi-VN", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })
                            : "Lượt làm bài"}{" "}
                          ·{" "}
                          {row.completedAt
                            ? `${row.correctCount}/${row.totalQuestions} đúng · ${row.score}/100`
                            : "Đang làm dở"}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </details>
        </>
      )}
      {data.kind === "flashcards" && citation && citationItem === card?.id && (
        <CitationSource
          inline
          key={`${citation.documentId}:${citation.chunkId}`}
          citation={citation}
          close={() => setCitation(null)}
        />
      )}
    </section>
  );
}
