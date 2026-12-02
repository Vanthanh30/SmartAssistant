import { Button } from "../../components/ui/Button.jsx";
import {
  Sparkles,
  UserRound,
  Quote,
  Copy,
  Check,
  Layers,
} from "lucide-react";
import { AnswerContent } from "./AnswerContent.jsx";
import { answerDisplayText } from './answerFormat.js';
import { chatErrorMessage } from "./errorMessage.js";
import { useLayoutEffect, useRef, useState } from "react";
import { scrollToLatestMessage } from "./scrollTranscript.js";

function AssistantAnswer({ message, onCitation }) {
  if (message.status === "failed")
    return <p className="chat-text">{chatErrorMessage(message.content)}</p>;
  return (
    <AnswerContent
      content={message.content}
      blocks={message.blocks}
      citations={message.citations}
      onCitation={onCitation}
    />
  );
}

export function MessageList({
  messages,
  onCitation,
  activeCitation = null,
  onCheckRequest,
  onFollowUp,
  onPracticeFromAnswer,
  pending = false,
  pendingQuestion = null,
  pendingRequestId = null,
}) {
  const transcriptRef = useRef(null);
  const [copiedId, setCopiedId] = useState(null);

  const visibleMessages = messages.filter(
    (message) =>
      !(
        pending &&
        pendingRequestId &&
        message.role === "assistant" &&
        message.requestId === pendingRequestId &&
        message.status === "processing"
      ),
  );
  if (pending && pendingQuestion && pendingRequestId) {
    if (
      !messages.some(
        (message) =>
          message.role === "user" && message.requestId === pendingRequestId,
      )
    ) {
      visibleMessages.push({
        id: `${pendingRequestId}:pending-user`,
        role: "user",
        content: pendingQuestion,
        citations: [],
        status: "sent",
      });
    }
    if (
      !messages.some(
        (message) =>
          message.role === "assistant" &&
          message.requestId === pendingRequestId &&
          message.status !== "processing",
      )
    ) {
      visibleMessages.push({
        id: `${pendingRequestId}:pending-answer`,
        role: "assistant",
        content: "Đang tìm câu trả lời…",
        citations: [],
        status: "processing",
      });
    }
  }
  const latest = visibleMessages.at(-1);
  const latestKey = latest
    ? `${latest.id}:${latest.status}:${latest.content}`
    : "";

  useLayoutEffect(() => {
    const container = transcriptRef.current;
    if (!container || !latestKey) return;
    const frame = requestAnimationFrame(() => {
      container.scrollIntoView({ block: "nearest", behavior: "smooth" });
      scrollToLatestMessage(container);
    });
    return () => cancelAnimationFrame(frame);
  }, [latestKey]);

  const copyMessage = async (msg) => {
    if (!msg?.content) return;
    try {
      await navigator.clipboard.writeText(answerDisplayText(msg.content));
      setCopiedId(msg.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === msg.id ? null : prev));
      }, 1800);
    } catch {
      /* clipboard permission denied */
    }
  };

  return (
    <div
      ref={transcriptRef}
      className="chat-transcript"
      aria-live="polite"
      role="region"
      aria-label="Hội thoại với trợ lý"
      tabIndex={0}
    >
      {visibleMessages.map((message, idx) => {
        const isLatestAssistant =
          message.role === "assistant" &&
          idx === visibleMessages.length - 1 &&
          message.status !== "processing" &&
          message.status !== "failed";
        const canCopy =
          message.role === "assistant" &&
          message.status !== "processing" &&
          message.status !== "failed" &&
          Boolean(message.content);

        return (
          <article key={message.id} className={`chat-message ${message.role}`}>
            <div className="message-author">
              {message.role === "user" ? (
                <UserRound size={17} aria-hidden="true" />
              ) : (
                <Sparkles size={17} aria-hidden="true" />
              )}
              <strong>{message.role === "user" ? "Bạn" : "Trợ lý"}</strong>
              {message.createdAt && (
                <time className="message-time" dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleString("vi-VN")}
                </time>
              )}
            </div>
            {message.role === "assistant" ? (
              <AssistantAnswer
                key={`${message.id}:${message.content}`}
                message={message}
                onCitation={onCitation}
              />
            ) : (
              <p className="chat-text">{message.content}</p>
            )}
            {message.role === "user" &&
              message.status === "processing" &&
              !pending && (
                <p role="status">
                  Yêu cầu chưa có kết quả xác nhận.{" "}
                  {onCheckRequest && (
                    <Button
                      disabled={pending}
                      onClick={() => onCheckRequest(message)}
                    >
                      Kiểm tra kết quả cùng yêu cầu
                    </Button>
                  )}
                </p>
              )}
            {message.citations.length > 0 && (
              <div className="answer-sources">
                <span className="hint">Nguồn tài liệu</span>
                <div className="actions">
                  {message.citations.map((source, index) => {
                    const isActiveSource =
                      activeCitation &&
                      String(activeCitation.documentId) ===
                        String(source.documentId) &&
                      String(activeCitation.chunkId) ===
                        String(source.chunkId) &&
                      activeCitation.pageFrom === source.pageFrom;
                    return (
                      <Button
                        className={`citation-chip ${isActiveSource ? "is-active" : ""}`}
                        key={`${message.id}:${index}`}
                        onClick={() => onCitation(source)}
                      >
                        <Quote size={14} aria-hidden="true" />
                        {index + 1}. {source.fileName} · tr. {source.pageFrom}
                        {source.pageTo !== source.pageFrom
                          ? `–${source.pageTo}`
                          : ""}
                        {source.sourceDeleted
                          ? " · nguồn không còn khả dụng"
                          : ""}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}
            {canCopy && (
              <div className="message-footer-actions">
                <button
                  type="button"
                  className="message-mini-btn"
                  onClick={() => void copyMessage(message)}
                >
                  {copiedId === message.id ? (
                    <>
                      <Check size={13} /> Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy size={13} /> Sao chép
                    </>
                  )}
                </button>
                {isLatestAssistant && !pending && onFollowUp && (
                  <button
                    type="button"
                    className="message-mini-btn"
                    onClick={() =>
                      onFollowUp(
                        "Cho ví dụ minh họa cụ thể và dễ hiểu hơn về nội dung vừa giải thích",
                      )
                    }
                  >
                    <Sparkles size={13} /> Cho ví dụ dễ hiểu
                  </button>
                )}
                {isLatestAssistant && !pending && onPracticeFromAnswer && (
                  <button
                    type="button"
                    className="message-mini-btn"
                    onClick={onPracticeFromAnswer}
                  >
                    <Layers size={13} /> Tạo Quiz phần này
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
