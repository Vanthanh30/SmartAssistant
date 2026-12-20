import { messageText, messageTime } from './messageFields.js';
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
import { answerActions } from "./answerActions.js";
import { ExampleAnswer } from './ExampleAnswer.jsx';
import { exampleItems } from './examplePresentation.js';

function AssistantAnswer({ message, onCitation }) {
  if (message.trang_thai === "processing")
    return <p className="chat-text" role="status">{message.progress?.label || messageText(message) || "Đang xử lý câu hỏi…"}</p>;
  if (message.trang_thai === "failed")
    return <p className="chat-text">{chatErrorMessage(messageText(message))}</p>;
  const examples = exampleItems(message);
  if (examples) return <ExampleAnswer items={examples} />;
  return (
    <AnswerContent
      content={messageText(message)}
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
  onGeneralAnswer,
  onChooseDocuments,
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
        message.trang_thai === "processing"
      ),
  );
  if (pending && pendingQuestion && pendingRequestId) {
    const processing = messages.find(message => message.role === "assistant" &&
      message.requestId === pendingRequestId && message.trang_thai === "processing");
    if (
      !messages.some(
        (message) =>
          message.role === "user" && message.requestId === pendingRequestId,
      )
    ) {
      visibleMessages.push({
        ma_luot_hoi_dap: `${pendingRequestId}:pending-user`,
        role: "user",
        cau_hoi: pendingQuestion,
        citations: [],
        trang_thai: "sent",
      });
    }
    if (
      !messages.some(
        (message) =>
          message.role === "assistant" &&
          message.requestId === pendingRequestId &&
          message.trang_thai !== "processing",
      )
    ) {
      visibleMessages.push({
        ma_luot_hoi_dap: `${pendingRequestId}:pending-answer`,
        role: "assistant",
        noi_dung_tra_loi: processing?.progress?.label || "Đang tìm câu trả lời…",
        progress: processing?.progress,
        citations: [],
        trang_thai: "processing",
      });
    }
  }
  const latest = visibleMessages.at(-1);
  const latestKey = latest
    ? `${latest.ma_luot_hoi_dap}:${latest.trang_thai}:${messageText(latest)}`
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
    if (!messageText(msg)) return;
    try {
      await navigator.clipboard.writeText(answerDisplayText(messageText(msg)));
      setCopiedId(msg.ma_luot_hoi_dap);
      setTimeout(() => {
        setCopiedId((prev) => (prev === msg.ma_luot_hoi_dap ? null : prev));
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
          message.trang_thai !== "processing" &&
          message.trang_thai !== "failed";
        const canCopy =
          message.role === "assistant" &&
          message.trang_thai !== "processing" &&
          message.trang_thai !== "failed" &&
          Boolean(messageText(message));
        const actions = answerActions(message);

        return (
          <article key={`${message.ma_luot_hoi_dap}:${message.role}`} className={`chat-message ${message.role}`}>
            <div className="message-author">
              {message.role === "user" ? (
                <UserRound size={17} aria-hidden="true" />
              ) : (
                <Sparkles size={17} aria-hidden="true" />
              )}
              <strong>{message.role === "user" ? "Bạn" : "Trợ lý"}</strong>
              {messageTime(message) && (
                <time className="message-time" dateTime={messageTime(message)}>
                  {new Date(messageTime(message)).toLocaleString("vi-VN")}
                </time>
              )}
            </div>
            {message.role === "assistant" && actions.scope === "general" && (
              <p className="hint">Kiến thức bổ sung ngoài tài liệu · Không dựa trên PDF</p>
            )}
            {message.role === "assistant" && message.knowledgeScope === "translation" && (
              <p className="hint">Bản dịch AI · Dựa trên câu gốc trong yêu cầu hoặc hội thoại</p>
            )}
            {message.role === "assistant" && message.examples?.generated && message.knowledgeScope === "documents" && (
              <p className="hint">Ví dụ do AI tạo · Nguồn trích dẫn chứng minh quy tắc áp dụng</p>
            )}
            {message.role === "assistant" ? (
              <AssistantAnswer
                key={`${message.ma_luot_hoi_dap}:${messageText(message)}`}
                message={message}
                onCitation={onCitation}
              />
            ) : (
              <p className="chat-text">{messageText(message)}</p>
            )}
            {message.role === "user" &&
              message.trang_thai === "processing" &&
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
                <span className="hint">{message.translation ? "Nguồn câu gốc" : message.examples?.generated ? "Nguồn quy tắc" : "Nguồn tài liệu"}</span>
                <div className="actions">
                  {message.citations.map((source, index) => {
                    const isActiveSource =
                      activeCitation &&
                      String(activeCitation.ma_tai_lieu) ===
                        String(source.ma_tai_lieu) &&
                      String(activeCitation.ma_doan_tai_lieu) ===
                        String(source.ma_doan_tai_lieu) &&
                      activeCitation.trang_bat_dau === source.trang_bat_dau;
                    return (
                      <Button
                        className={`citation-chip ${isActiveSource ? "is-active" : ""}`}
                        key={`${message.ma_luot_hoi_dap}:${index}`}
                        onClick={() => onCitation(source)}
                      >
                        <Quote size={14} aria-hidden="true" />
                        {index + 1}. {source.ten_tai_lieu} · tr. {source.trang_bat_dau}
                        {source.trang_ket_thuc !== source.trang_bat_dau
                          ? `–${source.trang_ket_thuc}`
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
                  {copiedId === message.ma_luot_hoi_dap ? (
                    <>
                      <Check size={13} /> Đã sao chép
                    </>
                  ) : (
                    <>
                      <Copy size={13} /> Sao chép
                    </>
                  )}
                </button>
                {isLatestAssistant && !pending && actions.canExplain && onGeneralAnswer && (
                  <button type="button" className="message-mini-btn"
                    onClick={() => onGeneralAnswer(message, "explain")}>
                    <Sparkles size={13} /> Giải thích bằng kiến thức chung
                  </button>
                )}
                {isLatestAssistant && !pending && actions.canExplain && onChooseDocuments && (
                  <button type="button" className="message-mini-btn" onClick={onChooseDocuments}>
                    <Quote size={13} /> Chọn thêm tài liệu
                  </button>
                )}
                {isLatestAssistant && !pending && actions.canExample && onFollowUp && (
                  <button
                    type="button"
                    className="message-mini-btn"
                    onClick={() =>
                      actions.scope === "general" ? onGeneralAnswer?.(message, "example") : onFollowUp(
                        "Cho ví dụ minh họa cụ thể và dễ hiểu hơn về nội dung vừa giải thích", message,
                      )
                    }
                  >
                    <Sparkles size={13} /> Cho ví dụ dễ hiểu
                  </button>
                )}
                {isLatestAssistant && !pending && actions.canQuiz && onPracticeFromAnswer && (
                  <button
                    type="button"
                    className="message-mini-btn"
                    onClick={() => onPracticeFromAnswer(message)}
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
