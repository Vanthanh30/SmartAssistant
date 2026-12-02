import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api.js";
import { useAuth } from "../auth/useAuth.js";
import { Button } from "../../components/ui/Button.jsx";
import { CitationSource } from "./CitationSource.jsx";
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
  courseId,
  readyDocumentCount,
  isActive = true,
  documentIds = null,
  onScopeChange,
  onPendingChange,
  sessionId = null,
  fixedConversationId = null,
  readingPage = null,
  externalQuestion = null,
  onExternalQuestionHandled,
  onNewConversation,
}) {
  const client = useQueryClient();
  const { data: auth } = useAuth();
  const [params, setParams] = useSearchParams();
  const conversationId = sessionId
    ? fixedConversationId
    : params.get("conversation");
  const validId = conversationId && /^[1-9][0-9]{0,19}$/.test(conversationId);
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
    documentIds !== null &&
    (documentIds.length === 0 || documentIds.length > 50);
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

  const useModalCitation = Boolean(sessionId || narrowViewport);
  const handleSelectCitation = (source) => {
    setCitation((prev) =>
      prev &&
      String(prev.documentId) === String(source.documentId) &&
      String(prev.chunkId) === String(source.chunkId) &&
      prev.pageFrom === source.pageFrom
        ? null
        : source,
    );
  };
  const transcript = useQuery({
    queryKey: ["chat", auth?.user.id, courseId, conversationId],
    enabled: isActive && !!validId,
    retry: false,
    staleTime: 0,
    refetchInterval: (query) =>
      !isActive
        ? false
        : query.state.data?.messages.some(
              (message) => message.status === "processing",
            )
          ? 3000
          : 10000,
    refetchIntervalInBackground: false,
    queryFn: async ({ signal }) => {
      const detail = await api(`/conversations/${conversationId}`, { signal });
      if (detail.conversation.courseId !== courseId)
        throw new Error("Hội thoại không thuộc môn học này.");
      return detail;
    },
  });
  const recentConversations = useQuery({
    queryKey: ["chat-recent-list", auth?.user.id, courseId],
    enabled: isActive && !sessionId && !!auth,
    retry: false,
    staleTime: 15000,
    queryFn: ({ signal }) =>
      api(`/conversations?courseId=${courseId}&page=1&pageSize=12`, {
        signal,
        envelope: true,
      }),
  });
  const docTopicsQuery = useQuery({
    queryKey: ["chat-doc-topics", auth?.user.id, courseId],
    enabled: isActive && readyDocumentCount > 0 && !!auth,
    retry: false,
    staleTime: 30000,
    queryFn: ({ signal }) =>
      api(`/courses/${courseId}/documents?page=1&pageSize=50`, {
        signal,
        envelope: true,
      }),
  });
  const scopedReadyDocs = (docTopicsQuery.data?.data || []).filter(
    (d) =>
      d.status === "ready" &&
      (documentIds === null || documentIds.includes(d.id)),
  );
  const detectedTopics = [
    ...new Set(scopedReadyDocs.flatMap((d) => d.topics || [])),
  ];
  const suggestedPrompts =
    readyDocumentCount > 0 && !invalidScope
      ? [
          "Tóm tắt các ý chính và kiến thức trọng tâm của tài liệu",
          ...(detectedTopics[0]
            ? [`Giải thích chi tiết phần ${detectedTopics[0]}`]
            : []),
          detectedTopics[1]
            ? `Cho ví dụ minh họa dễ hiểu về ${detectedTopics[1]}`
            : "Tổng hợp các công thức hoặc quy tắc quan trọng cần nhớ",
          ...(sessionId
            ? []
            : ["Tạo bài luyện tập trắc nghiệm từ tài liệu này"]),
        ].slice(0, 4)
      : [];
  async function submit(
    replay = false,
    supplied = null,
    presetQuestion = null,
  ) {
    if (pending) return;
    const currentQuestion = presetQuestion ?? question;
    if (
      !sessionId &&
      !replay &&
      !supplied &&
      auth &&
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
        (answerMode !== "general" && readyDocumentCount < 1) ||
        invalidScope ||
        !currentQuestion.trim() ||
        [...currentQuestion.trim().normalize("NFC")].length > 1000 ||
        (conversationId &&
          (!validId || transcript.isError || transcript.isPending)))
    )
      return;
    if (!replay && !supplied && isPracticeIntent(currentQuestion)) {
      setPractice({
        topic: practiceTopic(currentQuestion, []),
        suggestions: recentPracticeTopics(transcript.data?.messages || []),
        question: currentQuestion,
        conversationId,
      });
      setQuestion("");
      setFailure(null);
      return;
    }
    setPending(true);
    setCitation(null);
    setFailure(null);
    let attempt = supplied || (replay ? request : null);
    try {
      if (!attempt) {
        let id = conversationId;
        if (!id) {
          const created = await api(`/courses/${courseId}/conversations`, {
            method: "POST",
            body: {},
            csrfToken: auth.csrfToken,
          });
          id = created.id;
          setParams((previous) => {
            const next = new URLSearchParams(previous);
            next.set("conversation", id);
            return next;
          });
        }
        attempt = {
          id,
          question: currentQuestion.trim().normalize("NFC"),
          answerMode,
          preserveDraft: !!presetQuestion,
          documentIds: documentIds === null ? null : [...documentIds],
          requestId: crypto.randomUUID(),
          ...(sessionId ? { sessionId } : {}),
        };
        setRequest(attempt);
      }
      await api(`/conversations/${attempt.id}/questions`, {
        method: "POST",
        body: questionRequest(attempt),
        csrfToken: auth.csrfToken,
        timeoutMs: 180000,
      });
      if (!attempt.preserveDraft) setQuestion("");
      await client.invalidateQueries({
        queryKey: ["chat", auth.user.id, courseId, attempt.id],
      });
      void client.invalidateQueries({
        queryKey: ["chat-recent-list", auth.user.id, courseId],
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
          queryKey: ["chat", auth.user.id, courseId, attempt.id],
        });
    } finally {
      setPending(false);
    }
  }
  const blocked =
    pending ||
    (invalidScope && !isScheduleIntent(question)) ||
    (answerMode !== "general" &&
      readyDocumentCount < 1 &&
      !isScheduleIntent(question)) ||
    (conversationId &&
      (!validId || transcript.isError || transcript.isPending) &&
      !isScheduleIntent(question));
  const failureInTranscript =
    failure?.requestId &&
    transcript.data?.messages.some(
      (message) =>
        message.role === "assistant" &&
        message.status === "failed" &&
        message.requestId === failure.requestId,
    );

  useEffect(() => {
    if (!externalQuestion || pending) return;
    const q = externalQuestion;
    onExternalQuestionHandled?.();
    void submit(false, null, q);
  }, [externalQuestion, pending]);

  return (
    <div
      className={`chat-workspace ${!useModalCitation && citation ? "has-source" : ""}`}
    >
      <section className="chat-panel" aria-label="Hỏi đáp môn học">
        <div className="chat-heading">
          <h2>
            <Sparkles size={23} aria-hidden="true" />
            {sessionId ? "Hỏi đáp buổi học" : "Hỏi tài liệu môn học"}
          </h2>
          <div className="chat-header-actions">
            {!sessionId && (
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
                        to={`/app/history?courseId=${courseId}`}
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
                          const active = String(conv.id) === String(conversationId);
                          return (
                            <li key={conv.id}>
                              <button
                                type="button"
                                className={active ? "is-active" : ""}
                                onClick={() => {
                                  setParams((previous) => {
                                    const next = new URLSearchParams(previous);
                                    next.set("conversation", conv.id);
                                    return next;
                                  });
                                  setCitation(null);
                                  setFailure(null);
                                  setRequest(null);
                                  setHistoryMenuOpen(false);
                                }}
                              >
                                <span className="chat-history-item-title">
                                  {conv.title || `Hội thoại #${conv.id}`}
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
                if (sessionId) {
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
            {!sessionId && (
              <DocumentScope
                courseId={courseId}
                userId={auth.user.id}
                documentIds={documentIds}
                isActive={isActive}
                disabled={pending}
                onChange={(ids) => {
                  setDocumentIds(ids);
                  setRequest(null);
                  setFailure(null);
                }}
              />
            )}
            {readyDocumentCount < 1 && (
              <p role="status">
                Hãy tải PDF và chờ ít nhất một tài liệu sẵn sàng trước khi hỏi.
              </p>
            )}
            {conversationId && !validId && (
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
                <Link to={`/app/history/${conversationId}`}>
                  Xem toàn bộ lịch sử
                </Link>
              </p>
            )}
            {(!conversationId ||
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
                setQuestion(message.content);
                void transcript.refetch({ cancelRefetch: false });
              }}
              onFollowUp={(followUpText) =>
                void submit(false, null, followUpText)
              }
              onPracticeFromAnswer={() => {
                const recent = recentPracticeTopics(
                  transcript.data?.messages || [],
                );
                setPractice({
                  topic: recent[0] || detectedTopics[0] || null,
                  suggestions: recent,
                  question: "Tạo bài luyện tập trắc nghiệm",
                  conversationId,
                });
              }}
              pending={pending}
              pendingQuestion={request?.question}
              pendingRequestId={request?.requestId}
            />
            {practice && practice.conversationId === conversationId && (
              <Suspense fallback={<p role="status">Đang mở luyện tập…</p>}>
                <ChatPractice
                  key={`${courseId}:${conversationId}:${JSON.stringify(documentIds)}:${practice.question}`}
                  courseId={courseId}
                  sessionId={sessionId}
                  documentIds={documentIds}
                  auth={auth}
                  initialTopic={practice.topic}
                  suggestions={practice.suggestions}
                  initialQuestion={practice.question}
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
                  key={`${citation.documentId}:${citation.chunkId}`}
                  citation={citation}
                  close={() => setCitation(null)}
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
              courseId={courseId}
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
            {sessionId && readingPage && !pending && (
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
          key={`${citation.documentId}:${citation.chunkId}`}
          citation={citation}
          close={() => setCitation(null)}
        />
      )}
    </div>
  );
}
