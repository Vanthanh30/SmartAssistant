import { messageText } from './messageFields.js';
import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.js";
import { useAuth } from "../auth/useAuth.js";
import { Button } from "../../components/ui/Button.jsx";
import { CitationSource } from "./CitationSource.jsx";
import { isTranslationQuestion } from "./translationIntent.js";
import { Modal } from "../../components/Modal.jsx";
import { MessageList } from "./MessageList.jsx";
import { chatErrorMessage } from "./errorMessage.js";
import {
  Sparkles,
  Send,
  MessageSquare,
  Plus,
  History,
  ChevronDown,
  ArrowRight,
} from "lucide-react";
import { DocumentScope } from "./DocumentScope.jsx";
import { questionRequest } from "./questionRequest.js";
import {
  isPracticeIntent,
  practiceTopic,
  recentPracticeTopics,
} from "./practiceIntent.js";
const ChatPractice = lazy(() =>
  import("./ChatPractice.jsx").then((module) => ({
    default: module.ChatPractice,
  })),
);

import { isScheduleIntent } from "../studyCalendar/chatPlan.js";
const SchedulingChat = lazy(() =>
  import("../studyCalendar/SchedulingChat.jsx").then((m) => ({
    default: m.SchedulingChat,
  })),
);

export function ChatPanel({
  ma_mon_hoc,
  so_tai_lieu_san_sang,
  isActive = true,
  danh_sach_ma_tai_lieu = null,
  onScopeChange,
  onChooseDocuments,
  onPendingChange,
  ma_buoi_hoc = null,
  fixedConversationId = null,
  readingPage = null,
  externalQuestion = null,
  onExternalQuestionHandled,
  onNewConversation,
}) {
  const client = useQueryClient();
  const { data: auth } = useAuth();
  const [params, setParams] = useSearchParams();
  const ma_hoi_thoai = ma_buoi_hoc
    ? fixedConversationId
    : params.get("conversation");
  const validId = ma_hoi_thoai && /^[1-9][0-9]{0,19}$/.test(ma_hoi_thoai);
  const [scheduling, setScheduling] = useState(false);
  const [practice, setPractice] = useState(null);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const historyMenuRef = useRef(null);

  useEffect(() => {
    if (!historyMenuOpen) return;
    const onOutside = (e) => {
      if (!historyMenuRef.current?.contains(e.target)) {
        setHistoryMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [historyMenuOpen]);
  const [question, setQuestion] = useState("");
  const [pending, updatePending] = useState(false);
  const setPending = (value) => {
    updatePending(value);
    onPendingChange?.(value);
  };
  const setDocumentIds = (ids) => onScopeChange?.(ids);
  const invalidScope =
    danh_sach_ma_tai_lieu !== null &&
    (danh_sach_ma_tai_lieu.length === 0 || danh_sach_ma_tai_lieu.length > 50);
  const answerMode = "auto";
  const [failure, setFailure] = useState(null);
  const [request, setRequest] = useState(null);
  const [citation, setCitation] = useState(null);
  const [narrowViewport, setNarrowViewport] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1050px)").matches,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1050px)");
    const onChange = (e) => setNarrowViewport(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const useModalCitation = Boolean(ma_buoi_hoc || narrowViewport);
  const handleSelectCitation = (source) => {
    setCitation((prev) =>
      prev &&
      String(prev.ma_tai_lieu) === String(source.ma_tai_lieu) &&
      String(prev.ma_doan_tai_lieu) === String(source.ma_doan_tai_lieu) &&
      prev.trang_bat_dau === source.trang_bat_dau
        ? null
        : source,
    );
  };
  const transcript = useQuery({
    queryKey: ["chat", auth?.user.ma_nguoi_dung, ma_mon_hoc, ma_hoi_thoai],
    enabled: isActive && !!validId,
    retry: false,
    staleTime: 0,
    refetchInterval: (query) =>
      !isActive
        ? false
        : pending ? 1500 : query.state.data?.messages.some(
              (message) => message.trang_thai === "processing",
            )
          ? 3000
          : 10000,
    refetchIntervalInBackground: false,
    queryFn: async ({ signal }) => {
      const detail = await api(`/conversations/${ma_hoi_thoai}`, { signal });
      if (detail.conversation.ma_mon_hoc !== ma_mon_hoc)
        throw new Error("Hội thoại không thuộc môn học này.");
      return detail;
    },
  });
  const recentConversations = useQuery({
    queryKey: ["chat-recent-list", auth?.user.ma_nguoi_dung, ma_mon_hoc],
    enabled: isActive && !ma_buoi_hoc && !!auth,
    retry: false,
    staleTime: 15000,
    queryFn: ({ signal }) =>
      api(`/conversations?ma_mon_hoc=${ma_mon_hoc}&page=1&pageSize=12`, {
        signal,
        envelope: true,
      }),
  });
  const docTopicsQuery = useQuery({
    queryKey: ["chat-doc-topics", auth?.user.ma_nguoi_dung, ma_mon_hoc],
    enabled: isActive && so_tai_lieu_san_sang > 0 && !!auth,
    retry: false,
    staleTime: 30000,
    queryFn: ({ signal }) =>
      api(`/courses/${ma_mon_hoc}/documents?page=1&pageSize=50`, {
        signal,
        envelope: true,
      }),
  });
  const scopedReadyDocs = (docTopicsQuery.data?.data || []).filter(
    (d) =>
      d.trang_thai === "ready" &&
      (danh_sach_ma_tai_lieu === null || danh_sach_ma_tai_lieu.includes(d.ma_tai_lieu)),
  );
  const detectedTopics = [
    ...new Set(scopedReadyDocs.flatMap((d) => d.topics || [])),
  ];
  const suggestedPrompts =
    so_tai_lieu_san_sang > 0 && !invalidScope
      ? [
          "Tóm tắt các ý chính và kiến thức trọng tâm của tài liệu",
          ...(detectedTopics[0]
            ? [`Giải thích chi tiết phần ${detectedTopics[0]}`]
            : []),
          detectedTopics[1]
            ? `Cho ví dụ minh họa dễ hiểu về ${detectedTopics[1]}`
            : "Tổng hợp các công thức hoặc quy tắc quan trọng cần nhớ",
          ...(ma_buoi_hoc
            ? []
            : ["Tạo bài luyện tập trắc nghiệm từ tài liệu này"]),
        ].slice(0, 4)
      : [];
  function openPracticeFromAnswer(message) {
    const general = message?.knowledgeScope === "general";
    const topic = general
      ? (message.practiceTopic || messageText(message).split(/\n+/).find(line =>
          line.trim() && !/^Kiến thức bổ sung|^Mở rộng ngoài tài liệu/iu.test(line)) ||
          "Nội dung bổ sung vừa trao đổi").slice(0, 150)
      : null;
    const recent = general ? [topic] : recentPracticeTopics(transcript.data?.messages || []);
    setPractice({
      topic: topic || recent[0] || detectedTopics[0] || null,
      suggestions: recent,
      cau_hoi: "Tạo bài luyện tập trắc nghiệm",
      ma_hoi_thoai,
      ...(general ? { generalReference: { ma_hoi_thoai, ma_luot_hoi_dap_tham_chieu: message.ma_luot_hoi_dap, topic } } : {}),
    });
  }

  async function submit(
    replay = false,
    supplied = null,
    presetQuestion = null,
    followup = null,
    questionScope = null,
  ) {
    if (pending) return;
    if (followup?.action === "quiz") {
      openPracticeFromAnswer(followup.message);
      return;
    }
    const currentQuestion = presetQuestion ?? question;
    const latestAnswer = transcript.data?.messages.at(-1);
    const languageTask = isTranslationQuestion(currentQuestion, latestAnswer);
    if (!replay && !supplied && !followup && latestAnswer?.knowledgeScope === "general" &&
      !/tài liệu|pdf/iu.test(currentQuestion) &&
      ((isPracticeIntent(currentQuestion) &&
        /phần này|vừa giải thích|nội dung này|kiến thức bổ sung|^(?:tạo|cho)(?: tôi| mình)? (?:\d+ )?(?:quiz|câu hỏi|bài luyện tập)[.!?]*$/iu.test(currentQuestion.trim())) ||
        /^(?:cho|lấy|nêu)(?: tôi| mình)? ví dụ(?: dễ hiểu| minh họa| cụ thể| hơn| về (?:nội dung|phần|kiến thức).*)*[.!?]*$/iu.test(currentQuestion.trim()))) {
      return submit(false, null, currentQuestion, {
        message: latestAnswer,
        action: isPracticeIntent(currentQuestion) ? "quiz" : "example",
      });
    }
    const requestMode = questionScope ? "documents" : followup ? "general" : answerMode;
    if (
      !ma_buoi_hoc &&
      !replay &&
      !supplied &&
      auth &&
      !languageTask &&
      isScheduleIntent(currentQuestion)
    ) {
      setScheduling(true);
      setQuestion("");
      setFailure(null);
      return;
    }
    if (
      !replay &&
      !supplied &&
      (!auth ||
        (requestMode === "documents" && !languageTask && so_tai_lieu_san_sang < 1) ||
        (requestMode !== "general" && invalidScope) ||
        !currentQuestion.trim() ||
        [...currentQuestion.trim().normalize("NFC")].length > 1000 ||
        (ma_hoi_thoai &&
          (!validId || transcript.isError || transcript.isPending)))
    )
      return;
    if (!replay && !supplied && !languageTask && requestMode !== "general" && isPracticeIntent(currentQuestion)) {
      setPractice({
        topic: practiceTopic(currentQuestion, []),
        suggestions: recentPracticeTopics(transcript.data?.messages || []),
        cau_hoi: currentQuestion,
        ma_hoi_thoai,
      });
      setQuestion("");
      setFailure(null);
      return;
    }
    setPending(true);
    setPractice(null);
    setCitation(null);
    setFailure(null);
    let attempt = supplied || (replay ? request : null);
    try {
      if (!attempt) {
        let id = ma_hoi_thoai;
        if (!id) {
          const created = await api(`/courses/${ma_mon_hoc}/conversations`, {
            method: "POST",
            body: {},
            csrfToken: auth.csrfToken,
          });
          id = created.ma_hoi_thoai;
          setParams((previous) => {
            const next = new URLSearchParams(previous);
            next.set("conversation", id);
            return next;
          });
        }
        attempt = {
          ma_hoi_thoai: id,
          cau_hoi: currentQuestion.trim().normalize("NFC"),
          answerMode: requestMode,
          ...(followup ? { ma_luot_hoi_dap_tham_chieu: followup.message.ma_luot_hoi_dap, followupAction: followup.action } : {}),
          ...(questionScope ? { pageScope: questionScope } : {}),
          preserveDraft: !!presetQuestion,
          danh_sach_ma_tai_lieu: questionScope ? [questionScope.ma_tai_lieu] : danh_sach_ma_tai_lieu === null || (requestMode === "general" && invalidScope)
            ? null : [...danh_sach_ma_tai_lieu],
          requestId: crypto.randomUUID(),
          ...(ma_buoi_hoc ? { ma_buoi_hoc } : {}),
        };
        setRequest(attempt);
      }
      await api(`/conversations/${attempt.ma_hoi_thoai}/questions`, {
        method: "POST",
        body: questionRequest(attempt),
        csrfToken: auth.csrfToken,
        timeoutMs: 180000,
      });
      if (!attempt.preserveDraft) setQuestion("");
      await client.invalidateQueries({
        queryKey: ["chat", auth.user.ma_nguoi_dung, ma_mon_hoc, attempt.ma_hoi_thoai],
      });
      void client.invalidateQueries({
        queryKey: ["chat-recent-list", auth.user.ma_nguoi_dung, ma_mon_hoc],
      });
      setRequest(null);
    } catch (error) {
      setFailure({
        message: chatErrorMessage(error),
        details: error.details,
        requestId: attempt?.requestId,
      });
      if (
        error.status &&
        error.code !== "INVALID_RESPONSE" &&
        error.code !== "QUESTION_IN_PROGRESS" &&
        !error.details?.newRequestRequired
      )
        setRequest(null);
      if (attempt)
        await client.invalidateQueries({
          queryKey: ["chat", auth.user.ma_nguoi_dung, ma_mon_hoc, attempt.ma_hoi_thoai],
        });
    } finally {
      setPending(false);
    }
  }
  const blocked =
    pending ||
    (invalidScope && !isScheduleIntent(question)) ||
    (ma_hoi_thoai &&
      (!validId || transcript.isError || transcript.isPending) &&
      !isScheduleIntent(question));
  const failureInTranscript =
    failure?.requestId &&
    transcript.data?.messages.some(
      (message) =>
        message.role === "assistant" &&
        message.trang_thai === "failed" &&
        message.requestId === failure.requestId,
    );

  const handleExternalQuestion = useEffectEvent((q) => {
    onExternalQuestionHandled?.();
    void submit(false, null, q);
  });

  useEffect(() => {
    if (!externalQuestion || pending) return;
    const timer = setTimeout(() => handleExternalQuestion(externalQuestion), 0);
    return () => clearTimeout(timer);
  }, [externalQuestion, pending]);

  return (
    <div
      className={`chat-workspace ${!useModalCitation && citation ? "has-source" : ""}`}
    >
      <section className="chat-panel" aria-label="Hỏi đáp môn học">
        <div className="chat-heading">
          <h2>
            <Sparkles size={23} aria-hidden="true" />
            {ma_buoi_hoc ? "Hỏi đáp buổi học" : "Hỏi tài liệu môn học"}
          </h2>
          <div className="chat-header-actions">
            {!ma_buoi_hoc && (
              <div className="chat-history-dropdown" ref={historyMenuRef}>
                <button
                  type="button"
                  className={`chat-toolbar-btn ${historyMenuOpen ? "is-open" : ""}`}
                  disabled={pending}
                  aria-expanded={historyMenuOpen}
                  onClick={() => setHistoryMenuOpen((v) => !v)}
                >
                  <History size={16} aria-hidden="true" />
                  <span>Lịch sử</span>
                  {recentConversations.data?.meta?.total > 0 && (
                    <span className="chat-history-badge">
                      {recentConversations.data.meta.total}
                    </span>
                  )}
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                {historyMenuOpen && (
                  <div className="chat-history-popover" role="menu">
                    <div className="chat-history-popover-head">
                      <strong>Hội thoại gần đây</strong>
                      <Link
                        to={`/app/history?ma_mon_hoc=${ma_mon_hoc}`}
                        onClick={() => setHistoryMenuOpen(false)}
                      >
                        Xem tất cả <ArrowRight size={13} />
                      </Link>
                    </div>
                    {!recentConversations.data?.data?.length ? (
                      <p className="chat-history-empty">
                        Chưa có hội thoại nào trong môn học này.
                      </p>
                    ) : (
                      <ul className="chat-history-popover-list">
                        {recentConversations.data.data.map((conv) => {
                          const active = String(conv.ma_hoi_thoai) === String(ma_hoi_thoai);
                          return (
                            <li key={conv.ma_hoi_thoai}>
                              <button
                                type="button"
                                className={active ? "is-active" : ""}
                                onClick={() => {
                                  setParams((previous) => {
                                    const next = new URLSearchParams(previous);
                                    next.set("conversation", conv.ma_hoi_thoai);
                                    return next;
                                  });
                                  setCitation(null);
                                  setFailure(null);
                                  setRequest(null);
                                  setHistoryMenuOpen(false);
                                }}
                              >
                                <span className="chat-history-item-title">
                                  {conv.tieu_de || `Hội thoại #${conv.ma_hoi_thoai}`}
                                </span>
                                <small>{conv.messageCount} tin nhắn</small>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              className="chat-toolbar-btn is-new"
              disabled={pending}
              onClick={() => {
                setHistoryMenuOpen(false);
                if (ma_buoi_hoc) {
                  onNewConversation?.();
                  return;
                }
                setParams((previous) => {
                  const next = new URLSearchParams(previous);
                  next.delete("conversation");
                  return next;
                });
                setCitation(null);
                setFailure(null);
                setRequest(null);
                setQuestion("");
              }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Hội thoại mới</span>
            </button>
          </div>
        </div>
        {!scheduling && (
          <>
            {!ma_buoi_hoc && (
              <DocumentScope
                ma_mon_hoc={ma_mon_hoc}
                ma_nguoi_dung={auth.user.ma_nguoi_dung}
                danh_sach_ma_tai_lieu={danh_sach_ma_tai_lieu}
                isActive={isActive}
                disabled={pending}
                onChange={(ids) => {
                  setDocumentIds(ids);
                  setRequest(null);
                  setFailure(null);
                }}
              />
            )}
            {so_tai_lieu_san_sang < 1 && (
              <p role="status">
                  Bạn có thể hỏi bằng kiến thức chung hoặc dịch câu trực tiếp. Tải PDF để nhận câu trả lời có nguồn tài liệu.
              </p>
            )}
            {ma_hoi_thoai && !validId && (
              <p role="alert">ID hội thoại không hợp lệ.</p>
            )}
            {validId && transcript.isPending && (
              <p role="status">Đang tải hội thoại…</p>
            )}
            {transcript.isError && (
              <p role="alert">
                {transcript.error.message}{" "}
                <Button onClick={() => transcript.refetch()}>Tải lại</Button>
              </p>
            )}
            {transcript.data?.hasOlderMessages && (
              <p className="hint">
                Đang hiển thị 100 tin nhắn gần nhất.{" "}
                <Link to={`/app/history/${ma_hoi_thoai}`}>
                  Xem toàn bộ lịch sử
                </Link>
              </p>
            )}
            {(!ma_hoi_thoai ||
              (transcript.data && transcript.data.messages.length === 0)) &&
              !pending && (
                <div className="chat-empty">
                  <span className="empty-icon">
                    <MessageSquare size={28} aria-hidden="true" />
                  </span>
                  <h3>Cùng khám phá tài liệu của bạn</h3>
                  <p>
                    Chọn nhanh một gợi ý bên dưới hoặc tự gõ câu hỏi về khái
                    niệm, công thức trong tài liệu.
                  </p>
                  {suggestedPrompts.length > 0 && (
                    <div
                      className="chat-suggested-prompts"
                      aria-label="Gợi ý câu hỏi nhanh"
                    >
                      {suggestedPrompts.map((promptText) => (
                        <button
                          key={promptText}
                          type="button"
                          className="chat-prompt-chip"
                          disabled={blocked || pending}
                          onClick={() => void submit(false, null, promptText)}
                        >
                          <Sparkles size={14} aria-hidden="true" />
                          <span>{promptText}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            <MessageList
              messages={transcript.data?.messages ?? []}
              onCitation={handleSelectCitation}
              activeCitation={citation}
              onCheckRequest={(message) => {
                setQuestion(messageText(message));
                void transcript.refetch({ cancelRefetch: false });
              }}
              onFollowUp={(followUpText, message) =>
                void submit(false, null, followUpText, null, message?.pageScope)
              }
              onChooseDocuments={onChooseDocuments}
              onGeneralAnswer={(message, action) => {
                const question = action === "quiz"
                  ? "Tạo 5 câu hỏi quiz kiến thức bổ sung về nội dung vừa giải thích"
                  : action === "example"
                    ? "Cho ví dụ dễ hiểu về kiến thức bổ sung vừa giải thích"
                    : "Giải thích câu hỏi vừa rồi bằng kiến thức chung";
                void submit(false, null, question, { message, action });
              }}
              onPracticeFromAnswer={openPracticeFromAnswer}
              pending={pending}
              pendingQuestion={request?.cau_hoi}
              pendingRequestId={request?.requestId}
            />
            {practice && practice.ma_hoi_thoai === ma_hoi_thoai && (
              <Suspense fallback={<p role="status">Đang mở luyện tập…</p>}>
                <ChatPractice
                  key={`${ma_mon_hoc}:${ma_hoi_thoai}:${JSON.stringify(danh_sach_ma_tai_lieu)}:${practice.cau_hoi}:${practice.generalReference?.ma_luot_hoi_dap_tham_chieu || "documents"}`}
                  ma_mon_hoc={ma_mon_hoc}
                  ma_buoi_hoc={ma_buoi_hoc}
                  danh_sach_ma_tai_lieu={danh_sach_ma_tai_lieu}
                  auth={auth}
                  initialTopic={practice.topic}
                  suggestions={practice.suggestions}
                  initialQuestion={practice.cau_hoi}
                  generalReference={practice.generalReference}
                  onClose={() => setPractice(null)}
                />
              </Suspense>
            )}
            {useModalCitation && citation && (
              <Modal
                open
                onOpenChange={(open) => {
                  if (!open) setCitation(null);
                }}
                title="Nguồn trích dẫn"
                description="Đối chiếu câu trả lời với trang PDF gốc."
                className="citation-preview-modal"
              >
                <CitationSource
                  inline
                  key={`${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}`}
                  citation={citation}
                  close={() => setCitation(null)}
                  pending={pending}
                  onAskPage={scope => void submit(false, null, `Giải thích nội dung trang ${scope.trang_bat_dau} trong tài liệu đang mở`, null, scope)}
                />
              </Modal>
            )}
            {failure && (!failureInTranscript || request) && (
              <div role="alert">
                {!failureInTranscript && <p>{failure.message}</p>}
                {request && (
                  <Button
                    disabled={pending}
                    onClick={() => submit(!failure.details?.newRequestRequired)}
                  >
                    {failure.details?.newRequestRequired
                      ? "Gửi lại câu hỏi"
                      : "Kiểm tra lại kết quả"}
                  </Button>
                )}
                {failure.details?.newRequestRequired && (
                  <p className="hint">
                    Hệ thống sẽ gửi lại câu hỏi này như một lượt hỏi mới.
                  </p>
                )}
              </div>
            )}
          </>
        )}
        {scheduling ? (
          <Suspense fallback={<p role="status">Đang mở trợ lý lên lịch…</p>}>
            <SchedulingChat
              ma_mon_hoc={ma_mon_hoc}
              auth={auth}
              onClose={() => setScheduling(false)}
            />
          </Suspense>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {ma_buoi_hoc && readingPage && !pending && (
              <div className="chat-reading-page-bar">
                <button
                  type="button"
                  className="chat-prompt-chip"
                  onClick={() =>
                    void submit(
                      false,
                      null,
                      `Giải thích ngắn gọn nội dung trọng tâm của trang ${readingPage} đang mở`,
                    )
                  }
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Hỏi nhanh về trang {readingPage} đang đọc</span>
                </button>
              </div>
            )}
            <label htmlFor="chat-question">Câu hỏi của bạn</label>
            <textarea
              id="chat-question"
              onKeyDown={(event) => {
                if (
                  event.key !== "Enter" ||
                  event.shiftKey ||
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229
                )
                  return;
                event.preventDefault();
                if (
                  !event.repeat &&
                  !blocked &&
                  !pending &&
                  !request &&
                  question.trim() &&
                  [...question.trim().normalize("NFC")].length <= 1000
                )
                  event.currentTarget.form?.requestSubmit();
              }}
              value={question}
              disabled={pending}
              maxLength={2000}
              rows={4}
              onChange={(event) => {
                setQuestion(event.target.value);
                setRequest(null);
                setFailure(null);
              }}
              placeholder="Bạn muốn tìm hiểu điều gì trong tài liệu?"
            />
            <div className="chat-heading">
              <span>
                {[...question.trim().normalize("NFC")].length}/1.000 ký tự
              </span>
              <Button
                variant="primary"
                type="submit"
                disabled={
                  blocked ||
                  !question.trim() ||
                  [...question.trim().normalize("NFC")].length > 1000 ||
                  !!request
                }
              >
                <Send size={17} aria-hidden="true" />
                Gửi câu hỏi
              </Button>
            </div>
          </form>
        )}
      </section>
      {!useModalCitation && citation && (
        <CitationSource
          key={`${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}`}
          citation={citation}
          close={() => setCitation(null)}
          pending={pending}
          onAskPage={scope => void submit(false, null, `Giải thích nội dung trang ${scope.trang_bat_dau} trong tài liệu đang mở`, null, scope)}
        />
      )}
    </div>
  );
}
