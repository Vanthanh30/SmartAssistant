import { api } from "../../lib/api.js";
import { normalizeStoredFields } from '../../lib/storedFieldNames.js';
import { TextAnswerFeedback, TextAnswerPractice } from './TextQuizAnswer.jsx';
import { hasQuizAnswer, quizSubmission, isTextQuizItem } from './quizAnswerModel.js';
import { formatQuestionParts, quizModePresentation } from './quizPresentation.js';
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
import { useEffect, useEffectEvent, useRef, useState } from "react";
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

const EMPTY_ITEMS = [];

function ProgressReport({ progress, loai_bai: kind, onSelectItem, onStartWeakDrill }) {
  if (!progress || progress.so_lan_hoan_thanh < 1) return null;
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
          Đo lường độ tiến bộ ({progress.so_lan_hoan_thanh} lượt hoàn thành)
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
            {progress.diem_lan_dau ?? 0} {label}
          </strong>
        </div>
        <div className="study-metric-card">
          <small>Gần nhất</small>
          <strong>
            {progress.diem_gan_nhat ?? 0} {label}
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
            {progress.diem_cao_nhat ?? 0} {label}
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
              <div key={t.ma_lan_lam_bai} className="study-trend-item">
                <div className="study-trend-bar-track">
                  <div
                    className="study-trend-bar-fill"
                    style={{
                      height: `${Math.max(8, Math.min(100, t.diem))}%`,
                    }}
                  />
                </div>
                <strong>{Math.round(t.diem)}%</strong>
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
              <li key={item.ma_cau_hoi}>
                <button
                  type="button"
                  className="study-progress-jump"
                  onClick={() => onSelectItem(item.thu_tu - 1)}
                >
                  <span className="study-progress-jump-badge">
                    Mục {item.thu_tu}
                  </span>
                  <span className="study-progress-jump-text">
                    {item.noi_dung_cau_hoi}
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
              <li key={item.ma_cau_hoi}>
                <button
                  type="button"
                  className="study-progress-jump"
                  onClick={() => onSelectItem(item.thu_tu - 1)}
                >
                  <span className="study-progress-jump-badge">
                    Mục {item.thu_tu}
                    {item.failCount >= 2
                      ? ` · Chưa đạt ${item.failCount} lần`
                      : ""}
                  </span>
                  <span className="study-progress-jump-text">
                    {item.noi_dung_cau_hoi}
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
  const { ma_bai_on_tap } = useParams();
  const [params] = useSearchParams();
  return (
    <StudyContent key={`${ma_bai_on_tap}:${params.get("attempt") ?? ""}`} ma_bai_on_tap={ma_bai_on_tap} />
  );
}

export function StudyContent({ ma_bai_on_tap, embedded = false }) {
  const { data: auth } = useAuth();
  const supportsLearningAttempts = auth.schemaVersion === 16;
  const client = useQueryClient();
  const [params, updateParams] = useSearchParams();
  const attemptParam = embedded ? "studyAttempt" : "attempt";
  const ma_lan_lam_bai = params.get(attemptParam);
  const draftStorageKey = ma_lan_lam_bai
    ? `study-draft:${auth.user.ma_nguoi_dung}:${ma_lan_lam_bai}`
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
      const saved = normalizeStoredFields(JSON.parse(sessionStorage.getItem(draftStorageKey) || "{}"));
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
      const saved = normalizeStoredFields(JSON.parse(sessionStorage.getItem(draftStorageKey) || "{}"));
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
    queryKey: ["learning", "set", auth.user.ma_nguoi_dung, ma_bai_on_tap],
    queryFn: ({ signal }) => getSet(ma_bai_on_tap, signal),
    retry: false,
  });
  const attemptKey = ["learning", "attempt", auth.user.ma_nguoi_dung, ma_lan_lam_bai];
  const attempt = useQuery({
    queryKey: attemptKey,
    queryFn: ({ signal }) => getAttempt(ma_lan_lam_bai, signal),
    enabled: !!ma_lan_lam_bai,
    retry: false,
  });
  const historyKey = ["learning", "attempts", auth.user.ma_nguoi_dung, ma_bai_on_tap];
  const history = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) => listAttempts(ma_bai_on_tap, signal),
    enabled: set.data?.loai_bai === "quiz" || supportsLearningAttempts,
    retry: false,
  });

  const data = set.data;
  const activeAttempt = attempt.data?.ma_bai_on_tap === ma_bai_on_tap ? attempt.data : null;
  const completed = !!activeAttempt?.hoan_thanh_luc;
  const items = activeAttempt?.set.items ?? data?.items ?? EMPTY_ITEMS;
  const typedQuiz = data?.loai_bai === 'quiz' && isTextQuizItem(items[index], data);
  const quizPresentation = quizModePresentation(
    data?.quizAnswerMode === 'mixed' ? 'mixed' : typedQuiz ? 'text' : 'choice',
  );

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
      return startAttempt(ma_bai_on_tap, startRequest.current, auth.csrfToken);
    },
    retry: false,
    onSuccess: (result) => {
      client.setQueryData(
        ["learning", "attempt", auth.user.ma_nguoi_dung, result.ma_lan_lam_bai],
        result,
      );
      setParams({ attempt: result.ma_lan_lam_bai });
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
    mutationFn: (payload) => submitAttempt(ma_lan_lam_bai, payload, auth.csrfToken),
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
        ["learning", "attempt", auth.user.ma_nguoi_dung, result.ma_lan_lam_bai],
        result,
      );
      client.invalidateQueries({ queryKey: historyKey });
      client.invalidateQueries({ queryKey: ["session-practice", auth.user.ma_nguoi_dung] });
    },
    onError: (error) => {
      if (['QUIZ_GRADING_UNAVAILABLE', 'GRADING_CONTEXT_CHANGED', 'INVALID_ANSWER_KIND', 'INVALID_ANSWERS'].includes(error.code)) {
        submission.current = null;
        setSubmissionLocked(false);
      }
      client.invalidateQueries({ queryKey: attemptKey });
    },
  });

  const confirm = useMutation({
    mutationFn: (body) =>
      api(`/learning-attempts/${ma_lan_lam_bai}/confirm-answer`, {
        method: "POST",
        body,
        csrfToken: auth.csrfToken,
        timeoutMs: 210000,
      }),
    retry: false,
    onError: () => client.invalidateQueries({ queryKey: attemptKey }),
    onSuccess: (result, body) => {
      client.setQueryData(
        ["learning", "attempt", auth.user.ma_nguoi_dung, result.ma_lan_lam_bai],
        result,
      );
      if (body.muc_do_ghi_nho) {
        const nextIndex = items.findIndex(
          (item, itemIndex) =>
            itemIndex > index &&
            !result.answers.some((answer) => answer.ma_cau_hoi === item.ma_cau_hoi),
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

  const handleStudyKeyDown = useEffectEvent((e) => {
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
    if (data.loai_bai === "flashcards") {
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
        !activeAttempt.answers.some((a) => a.ma_cau_hoi === currentCard.ma_cau_hoi) &&
        ["1", "2", "3", "4"].includes(e.key)
      ) {
        e.preventDefault();
        const mem = ["again", "hard", "good", "easy"][Number(e.key) - 1];
        confirm.mutate({ ma_cau_hoi: currentCard.ma_cau_hoi, muc_do_ghi_nho: mem });
      }
      return;
    }

    if (!ma_lan_lam_bai || !activeAttempt) return;
    const currentItem = items[index];
    if (!currentItem) return;
    const savedAns = activeAttempt.answers.find(
      (a) => a.ma_cau_hoi === currentItem.ma_cau_hoi,
    );
    const revealed = completed || !!savedAns?.locked;
    const locked =
      revealed || submit.isPending || submissionLocked || confirm.isPending;

    const keyUpper = e.key.toUpperCase();
    const choiceMap = { 1: 0, 2: 1, 3: 2, 4: 3, A: 0, B: 1, C: 2, D: 3 };
    if (!typedQuiz && !locked && Object.hasOwn(choiceMap, keyUpper)) {
      const choiceIdx = choiceMap[keyUpper];
      if (choiceIdx < (currentItem.phuong_an?.length || 0)) {
        e.preventDefault();
        setAnswers((v) => ({ ...v, [currentItem.ma_cau_hoi]: choiceIdx }));
      }
    } else if (e.key === "ArrowLeft" && index > 0 && !submit.isPending) {
      e.preventDefault();
      setIndex((i) => i - 1);
      setCitation(null);
    } else if (
      e.key === "ArrowRight" &&
      index < items.length - 1 &&
      !submit.isPending &&
      (completed || answers[currentItem.ma_cau_hoi] !== undefined || savedAns?.locked)
    ) {
      e.preventDefault();
      setIndex((i) => i + 1);
      setCitation(null);
    } else if (e.key === "Enter") {
      if (
        !locked &&
        supportsLearningAttempts &&
        (hasQuizAnswer(answers[currentItem.ma_cau_hoi]) || answers[currentItem.ma_cau_hoi] === null)
      ) {
        e.preventDefault();
        confirm.mutate({
          ma_cau_hoi: currentItem.ma_cau_hoi,
          tra_loi_nguoi_dung: answers[currentItem.ma_cau_hoi] ?? null,
        });
      } else if (revealed && index < items.length - 1) {
        e.preventDefault();
        setIndex((i) => i + 1);
        setCitation(null);
      }
    }
  });

  useEffect(() => {
    if (!data || !items.length || weakDrill) return;
    const onKeyDown = (e) => handleStudyKeyDown(e);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [data, items, weakDrill]);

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
      (activeAttempt?.progress?.weakItems || []).map((w) => String(w.ma_cau_hoi)),
    );
    const subset = items.filter((it) => weakIds.has(String(it.ma_cau_hoi)));
    if (!subset.length) return;
    setWeakDrill({
      items: subset,
      index: 0,
      flipped: false,
      phuong_an: {},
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
              setCitationItem(item.ma_cau_hoi);
            }}
          >
            <Quote size={15} aria-hidden="true" />
            {source.ten_tai_lieu} · tr. {source.trang_bat_dau}
            {source.trang_ket_thuc !== source.trang_bat_dau ? `–${source.trang_ket_thuc}` : ""}
            {source.sourceDeleted ? " (nguồn không còn sẵn sàng)" : ""}
          </Button>
        ))}
      </div>
    );
  }

  if (weakDrill) {
    const drillItem = weakDrill.items[weakDrill.index];
    const drillChosen = weakDrill.phuong_an[drillItem.ma_cau_hoi];
    const drillRevealed = !!weakDrill.checked[drillItem.ma_cau_hoi];
    const parts =
      data.loai_bai === "quiz" ? formatQuestionParts(drillItem.noi_dung_cau_hoi) : null;
    const allChecked =
      data.loai_bai === "quiz" &&
      weakDrill.items.every((it) => weakDrill.checked[it.ma_cau_hoi]);
    const drillCorrectCount =
      data.loai_bai === "quiz"
        ? weakDrill.items.filter(
            (it) =>
              weakDrill.checked[it.ma_cau_hoi] &&
              weakDrill.phuong_an[it.ma_cau_hoi] === it.chi_so_dap_an,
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
              {data.loai_bai === "quiz" ? "câu cần khắc phục" : "thẻ chưa thuộc"})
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

        {data.loai_bai === "flashcards" ? (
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
                key={`${drillItem.ma_cau_hoi}:${weakDrill.flipped}`}
                className="study-flashcard-face"
              >
                {weakDrill.flipped ? drillItem.dap_an : drillItem.noi_dung_cau_hoi}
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
        ) : isTextQuizItem(drillItem, data) ? (
          <>
            <h3>{drillItem.noi_dung_cau_hoi}</h3>
            <TextAnswerPractice key={drillItem.ma_cau_hoi} item={drillItem} />
            {drillItem.citations?.length > 0 && sources(drillItem)}
            <div className="quiz-navigation">
              <Button disabled={weakDrill.index === 0} onClick={() => setWeakDrill((d) => ({ ...d, index: d.index - 1 }))}>← Câu trước</Button>
              {weakDrill.index < weakDrill.items.length - 1
                ? <Button onClick={() => setWeakDrill((d) => ({ ...d, index: d.index + 1 }))}>Câu tiếp →</Button>
                : <Button variant="primary" disabled={start.isPending} onClick={() => { startRequest.current = null; start.mutate(); }}>Bắt đầu lượt mới</Button>}
            </div>
          </>
        ) : (
          <>
            <fieldset className="study-question">
              <legend className="study-question-header">
                <span className="study-question-badge">
                  Mục {drillItem.thu_tu}
                </span>
                <span className="study-question-instruction">
                  {parts.instruction}
                </span>
              </legend>
              {parts.statement && (
                <div className="study-question-statement">{parts.statement}</div>
              )}
              {drillItem.phuong_an.map((tra_loi_nguoi_dung, j) => {
                const selected = drillChosen === j;
                const isRight = drillRevealed && drillItem.chi_so_dap_an === j;
                const isWrong = drillRevealed && selected && !isRight;
                return (
                  <label
                    key={j}
                    className={`study-choice${isRight ? " study-choice--correct" : isWrong ? " study-choice--incorrect" : ""}`}
                  >
                    <input
                      type="radio"
                      name={`drill-${drillItem.ma_cau_hoi}`}
                      checked={selected}
                      disabled={drillRevealed}
                      onChange={() =>
                        setWeakDrill((d) => ({
                          ...d,
                          phuong_an: { ...d.phuong_an, [drillItem.ma_cau_hoi]: j },
                        }))
                      }
                    />
                    <span className="study-choice-letter" aria-hidden="true">
                      {String.fromCharCode(65 + j)}
                    </span>
                    <span className="study-choice-text">{tra_loi_nguoi_dung}</span>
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
                        checked: { ...d.checked, [drillItem.ma_cau_hoi]: true },
                      }))
                    }
                  >
                    Kiểm tra đáp án
                  </Button>
                </div>
              ) : (
                <div
                  className={`study-answer study-answer--${drillChosen === drillItem.chi_so_dap_an ? "tra_loi_dung" : "incorrect"}`}
                >
                  <p className="study-answer-status">
                    {drillChosen === drillItem.chi_so_dap_an ? (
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
                  {drillItem.giai_thich && (
                    <p className="study-giai_thich">{drillItem.giai_thich}</p>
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
        {citation && citationItem === drillItem.ma_cau_hoi && (
          <CitationSource
            inline
            key={`${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}`}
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
      {!embedded && <Link to={`/app/courses/${data.ma_mon_hoc}`}>← Về môn học</Link>}
      <SectionHeading
        icon={Layers}
        eyebrow={data.loai_bai === "quiz" ? "ÔN TẬP · QUIZ" : "ÔN TẬP · FLASHCARD"}
        title={data.ten_bai_on_tap}
      />
      <p>
        {data.loai_bai === "quiz" ? quizPresentation.pageLabel : "Flashcard"} ·{" "}
        {data.so_cau_hoi} mục · {data.knowledgeScope === "general"
          ? "Kiến thức bổ sung ngoài tài liệu. Không dựa trên PDF."
          : `dựa trên ${data.so_nguon} trích đoạn.`}{" "}
        {data.knowledgeScope === "general" ? "Bộ học do AI tạo và kiểm tra nội dung."
          : data.nguon_tao === "manual"
          ? "Thẻ do bạn tự nhập."
          : data.nguon_tao === "rules" || data.mo_hinh_tao?.startsWith("document-rules-")
            ? "Tạo từ tài liệu bằng quy tắc."
            : `Mô hình: ${data.mo_hinh_tao || "chưa xác định"}. Cần đối chiếu nguồn.`}
      </p>
      {data.loai_bai === "flashcards" ? (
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
              <span key={`${card.ma_cau_hoi}:${flipped}`} className="study-flashcard-face">
                {flipped ? card.dap_an : card.noi_dung_cau_hoi}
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
                  ].map(([muc_do_ghi_nho, label]) => (
                    <button
                      type="button"
                      className={`study-memory-summary--${muc_do_ghi_nho}`}
                      key={muc_do_ghi_nho}
                      onClick={() =>
                        setSummaryGroup(summaryGroup === muc_do_ghi_nho ? null : muc_do_ghi_nho)
                      }
                    >
                      {label}
                      <strong>
                        {
                          activeAttempt.answers.filter(
                            (answer) => answer.muc_do_ghi_nho === muc_do_ghi_nho,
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
                        ].find(([muc_do_ghi_nho]) => muc_do_ghi_nho === summaryGroup)?.[1]
                      }{" "}
                      · thẻ đã đánh giá
                    </h4>
                    {activeAttempt.answers
                      .filter((answer) => answer.muc_do_ghi_nho === summaryGroup)
                      .map((answer) => {
                        const item = items.find(
                          (candidate) => candidate.ma_cau_hoi === answer.ma_cau_hoi,
                        );
                        return item ? (
                          <button
                            type="button"
                            key={item.ma_cau_hoi}
                            onClick={() => {
                              setIndex(items.indexOf(item));
                              setFlipped(true);
                              setCitation(null);
                            }}
                          >
                            <strong>{item.noi_dung_cau_hoi}</strong>
                            <span>{item.dap_an}</span>
                          </button>
                        ) : null;
                      })}
                    {!activeAttempt.answers.some(
                      (answer) => answer.muc_do_ghi_nho === summaryGroup,
                    ) && <p>Không có thẻ ở mức này.</p>}
                  </div>
                )}
                <ProgressReport
                  progress={activeAttempt.progress}
                  loai_bai="flashcards"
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
                  {["again", "hard", "good", "easy"].map((muc_do_ghi_nho, i) => (
                    <Button
                      className={`study-memory-button study-memory-button--${muc_do_ghi_nho}`}
                      key={muc_do_ghi_nho}
                      disabled={
                        confirm.isPending ||
                        activeAttempt.answers.some((a) => a.ma_cau_hoi === card.ma_cau_hoi)
                      }
                      onClick={() => confirm.mutate({ ma_cau_hoi: card.ma_cau_hoi, muc_do_ghi_nho })}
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
          {!ma_lan_lam_bai && (
            <>
              <p>
                {quizPresentation.introduction}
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
          {ma_lan_lam_bai &&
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
                      {activeAttempt.diem}/100 điểm
                      {data.quizAnswerMode !== 'choice' && ` · ${activeAttempt.answers.filter((a) => a.ket_qua_cham?.trang_thai === 'partial').length} câu đúng một phần`}
                    </p>
                    <ProgressReport
                      progress={activeAttempt.progress}
                      loai_bai="quiz"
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
                      submission.current = quizSubmission(items, answers, activeAttempt.answers);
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
                                hasQuizAnswer(answers[it.ma_cau_hoi]) ||
                                activeAttempt.answers.some(
                                  (a) => a.ma_cau_hoi === it.ma_cau_hoi && a.tra_loi_nguoi_dung != null,
                                ),
                            ).length
                          }/${items.length} câu đã trả lời`}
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
                          (a) => a.ma_cau_hoi === qItem.ma_cau_hoi,
                        );
                        const isRev = completed || !!saved?.locked;
                        let stateClass = "";
                        if (isRev) {
                          stateClass = saved?.ket_qua_cham?.trang_thai === 'partial' ? 'is-partial' : saved?.tra_loi_dung
                            ? "is-correct"
                            : saved?.tra_loi_nguoi_dung == null
                              ? "is-skipped"
                              : "is-incorrect";
                        } else if (
                          hasQuizAnswer(answers[qItem.ma_cau_hoi])
                        ) {
                          stateClass = "is-answered";
                        } else if (answers[qItem.ma_cau_hoi] === null) {
                          stateClass = "is-skipped";
                        }
                        return (
                          <button
                            key={qItem.ma_cau_hoi}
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
                    {typedQuiz ? 'Viết ngắn gọn nhưng đủ ý. Enter xuống dòng trong ô trả lời. Tối đa 4.000 ký tự.' : 'Phím tắt: 1–4 hoặc A–D chọn đáp án · Enter xác nhận/qua câu · ←/→ chuyển câu'}
                  </small>
                  {items.slice(index, index + 1).map((item) => {
                    const i = index;
                    const answer = activeAttempt.answers.find(
                      (a) => a.ma_cau_hoi === item.ma_cau_hoi,
                    );
                    const revealed = completed || !!answer?.locked;
                    const skipped = answer?.tra_loi_nguoi_dung == null;
                    const partial = answer?.ket_qua_cham?.trang_thai === 'partial';
                    const result = partial ? 'partial' : answer?.tra_loi_dung
                      ? "tra_loi_dung"
                      : skipped
                        ? "skipped"
                        : "incorrect";
                    const ResultIcon = answer?.tra_loi_dung
                      ? CheckCircle2
                      : skipped
                        ? MinusCircle
                        : XCircle;
                    const locked =
                      revealed ||
                      submit.isPending ||
                      submissionLocked ||
                      confirm.isPending;
                    const typedQuiz = isTextQuizItem(item, data);
                    const parts = typedQuiz ? { instruction: item.noi_dung_cau_hoi, statement: '' } : formatQuestionParts(item.noi_dung_cau_hoi);
                    return (
                      <fieldset
                        className={`study-question${completed ? ` study-question--${result}` : ""}`}
                        key={item.ma_cau_hoi}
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
                        {typedQuiz && <label className="quiz-text-answer" htmlFor={`text-answer-${item.ma_cau_hoi}`}>
                          Câu trả lời của bạn
                          <textarea
                            id={`text-answer-${item.ma_cau_hoi}`}
                            rows={6}
                            maxLength={4000}
                            disabled={locked}
                            aria-describedby={`text-answer-hint-${item.ma_cau_hoi}`}
                            placeholder="Nhập câu trả lời theo cách hiểu của bạn…"
                            value={(revealed ? answer?.tra_loi_nguoi_dung : answers[item.ma_cau_hoi]) ?? ''}
                            onChange={(e) => setAnswers((previous) => ({ ...previous, [item.ma_cau_hoi]: e.target.value }))}
                          />
                          <small id={`text-answer-hint-${item.ma_cau_hoi}`}>{((revealed ? answer?.tra_loi_nguoi_dung : answers[item.ma_cau_hoi]) ?? '').length}/4.000 ký tự · Chấm theo ý chính</small>
                        </label>}
                        {!typedQuiz && item.phuong_an.map((tra_loi_nguoi_dung, j) => {
                          const selected =
                            (revealed ? answer?.tra_loi_nguoi_dung : answers[item.ma_cau_hoi]) === j;
                          const correct = revealed && item.chi_so_dap_an === j;
                          const incorrect = revealed && selected && !correct;
                          return (
                            <label
                              key={j}
                              className={`study-choice${correct ? " study-choice--correct" : incorrect ? " study-choice--incorrect" : ""}`}
                            >
                              <input
                                type="radio"
                                name={`question-${item.ma_cau_hoi}`}
                                value={j}
                                disabled={locked}
                                checked={selected}
                                onChange={() =>
                                  setAnswers((v) => ({ ...v, [item.ma_cau_hoi]: j }))
                                }
                              />
                              <span
                                className="study-choice-letter"
                                aria-hidden="true"
                              >
                                {String.fromCharCode(65 + j)}
                              </span>
                              <span className="study-choice-text">{tra_loi_nguoi_dung}</span>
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
                                setAnswers((v) => ({ ...v, [item.ma_cau_hoi]: null }));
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
                                  locked || (!hasQuizAnswer(answers[item.ma_cau_hoi]) && answers[item.ma_cau_hoi] !== null)
                                }
                                onClick={() =>
                                  confirm.mutate({
                                    ma_cau_hoi: item.ma_cau_hoi,
                                    tra_loi_nguoi_dung: answers[item.ma_cau_hoi] ?? null,
                                  })
                                }
                              >
                                {confirm.isPending ? typedQuiz ? 'AI đang chấm…' : 'Đang kiểm tra…' : 'Kiểm tra đáp án'}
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
                              {partial ? 'Đúng một phần' : answer?.tra_loi_dung
                                ? "Trả lời đúng"
                                : skipped
                                  ? "Bạn đã bỏ qua câu này"
                                  : "Trả lời chưa đúng"}
                            </p>
                            {typedQuiz && <TextAnswerFeedback grade={answer?.ket_qua_cham} />}
                            <p className="study-answer-key">
                              {typedQuiz ? 'Đáp án tham khảo:' : 'Đáp án đúng:'}{" "}
                              <strong className={typedQuiz ? 'quiz-reference-answer' : undefined}>{typedQuiz ? item.dap_an : item.phuong_an[item.chi_so_dap_an]}</strong>
                            </p>
                            {item.giai_thich && (
                              <p className="study-giai_thich">
                                {item.giai_thich}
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
                            {citation && citationItem === item.ma_cau_hoi && (
                              <CitationSource
                                inline
                                key={`${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}`}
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
                          submit.isPending || confirm.isPending ||
                          (submissionLocked && !completed) ||
                          (!completed &&
                            answers[items[index]?.ma_cau_hoi] === undefined &&
                            !activeAttempt.answers.some(
                              (a) =>
                                a.ma_cau_hoi === items[index]?.ma_cau_hoi && a.locked,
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
                        Câu trả lời đang làm dở được tự động giữ tạm trên trình
                        duyệt cho đến khi bạn nộp bài.
                      </p>
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={
                          submit.isPending || confirm.isPending ||
                          (!submissionLocked &&
                            answers[items[index]?.ma_cau_hoi] === undefined &&
                            !activeAttempt.answers.some(
                              (a) =>
                                a.ma_cau_hoi === items[index]?.ma_cau_hoi && a.locked,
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
                      <li key={row.ma_lan_lam_bai}>
                        <Button
                          disabled={start.isPending || submit.isPending}
                          onClick={() => selectAttempt(row.ma_lan_lam_bai)}
                        >
                          {data.ten_bai_on_tap} ·{" "}
                          {row.bat_dau_luc
                            ? new Date(row.bat_dau_luc).toLocaleString("vi-VN", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })
                            : "Lượt làm bài"}{" "}
                          ·{" "}
                          {row.hoan_thanh_luc
                            ? `${row.correctCount}/${row.totalQuestions} đúng · ${row.diem}/100`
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
      {data.loai_bai === "flashcards" && citation && citationItem === card?.ma_cau_hoi && (
        <CitationSource
          inline
          key={`${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}`}
          citation={citation}
          close={() => setCitation(null)}
        />
      )}
    </section>
  );
}
