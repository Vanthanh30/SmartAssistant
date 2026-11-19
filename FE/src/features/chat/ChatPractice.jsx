import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../../lib/api.js";
import { Button } from "../../components/ui/Button.jsx";
import { createSet } from "../learning/api.js";
import { practiceDestination } from "./practiceDestination.js";

export function ChatPractice({
  courseId,
  sessionId,
  documentIds,
  auth,
  initialTopic,
  suggestions = [],
  initialQuestion = "",
  onClose,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [scopeChoice, setScopeChoice] = useState(
    initialTopic
      ? "custom"
      : suggestions.length > 0
        ? "recent-0"
        : "custom",
  );
  const [selectedDocTopics, setSelectedDocTopics] = useState(
    initialTopic ? [initialTopic] : [],
  );
  const [kind, setKind] = useState(
    /flashcards?/iu.test(initialQuestion) ? "flashcards" : "quiz",
  );
  const [count, setCount] = useState(
    Number(
      initialQuestion.match(/\b(\d+)\s*(?:câu|thẻ|flashcards?)/iu)?.[1] || 5,
    ),
  );
  const [forceNew, setForceNew] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(null);
  const documents = useQuery({
    queryKey: ["practice-documents", auth.user.id, courseId],
    queryFn: async ({ signal }) => {
      const result = [];
      for (let page = 1; page <= 50; page++) {
        const response = await api(
          `/courses/${courseId}/documents?page=${page}&pageSize=100`,
          { signal, envelope: true },
        );
        result.push(...response.data);
        if (result.length >= response.meta.total || response.data.length < 100)
          break;
      }
      return result.filter((doc) => doc.status === "ready");
    },
    retry: false,
  });
  const selected =
    documents.data?.filter(
      (doc) => documentIds === null || documentIds.includes(doc.id),
    ) || [];

  const documentTopics = [
    ...new Set(selected.flatMap((doc) => doc.topics || [])),
  ];

  const activeDocTopics = selectedDocTopics.filter((t) =>
    documentTopics.includes(t),
  );
  const effectiveDocTopics =
    activeDocTopics.length > 0
      ? activeDocTopics
      : documentTopics.length > 0
        ? [documentTopics[0]]
        : [];

  const chosenTopics =
    scopeChoice === "all"
      ? suggestions
      : scopeChoice === "full-doc"
        ? []
        : scopeChoice.startsWith("recent-")
          ? [suggestions[Number(scopeChoice.slice(7))]].filter(Boolean)
          : effectiveDocTopics;

  const isReadyToSubmit =
    !pending &&
    !documents.isPending &&
    selected.length > 0 &&
    selected.length <= 10 &&
    Boolean(scopeChoice) &&
    (scopeChoice === "full-doc" ||
      chosenTopics.length > 0 ||
      (scopeChoice === "custom" && documentTopics.length === 0));

  function toggleDocTopic(item) {
    setScopeChoice("custom");
    setSelectedDocTopics((prev) => {
      const current = prev.filter((t) => documentTopics.includes(t));
      const base =
        current.length > 0
          ? current
          : documentTopics.length > 0
            ? [documentTopics[0]]
            : [];
      if (base.includes(item)) {
        return base.length > 1 ? base.filter((t) => t !== item) : base;
      }
      return [...base, item].slice(0, 5);
    });
  }

  async function start(event) {
    event.preventDefault();
    if (!isReadyToSubmit) return;
    const hasTopics = chosenTopics.length > 0;
    const focusedTopic = hasTopics
      ? chosenTopics.join("; ")
      : `Vận dụng tổng hợp: ${selected.map((d) => d.fileName).join(", ")}`;
    const payload = {
      kind,
      count: Number(count),
      ...(hasTopics
        ? {
            topic: focusedTopic.normalize("NFC").slice(0, 150),
            topics: chosenTopics.map((value) =>
              value.normalize("NFC").slice(0, 150),
            ),
          }
        : {}),
      title: focusedTopic.normalize("NFC").slice(0, 150),
      documentIds: selected.map((doc) => doc.id).sort(),
      generationMode: "ai",
      forceNew,
      ...(sessionId ? { sessionId } : {}),
    };
    const signature = JSON.stringify(payload);
    if (request.current?.signature !== signature)
      request.current = {
        signature,
        body: { ...payload, requestId: crypto.randomUUID() },
      };
    setPending(true);
    setError("");
    try {
      const created = await createSet(
        courseId,
        request.current.body,
        auth.csrfToken,
      );
      void client.invalidateQueries({
        queryKey: ["learning", "list", auth.user.id, courseId],
      });
      navigate(
        practiceDestination(
          courseId,
          created.id,
          sessionId ? "" : location.search,
        ),
      );
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="chat-practice" aria-label="Tạo bài luyện từ hội thoại">
      <h3>Luyện tập vận dụng từ tài liệu</h3>
      <form onSubmit={start}>
        <fieldset disabled={pending}>
          <fieldset>
            <legend>Bạn muốn luyện phần nào?</legend>
            {suggestions.map((value, index) => (
              <label key={value}>
                <input
                  type="radio"
                  name="practice-focus"
                  checked={scopeChoice === `recent-${index}`}
                  onChange={() => setScopeChoice(`recent-${index}`)}
                />
                <span>
                  {value}
                  {index === 0 ? " (gần nhất)" : ""}
                </span>
              </label>
            ))}
            {suggestions.length > 1 && (
              <label>
                <input
                  type="radio"
                  name="practice-focus"
                  checked={scopeChoice === "all"}
                  onChange={() => setScopeChoice("all")}
                />
                <span>Kết hợp {suggestions.length} phần vừa trao đổi</span>
              </label>
            )}
            <label>
              <input
                type="radio"
                name="practice-focus"
                checked={scopeChoice === "custom"}
                onChange={() => setScopeChoice("custom")}
              />
              <span>Chủ đề khác (gợi ý từ tài liệu)</span>
            </label>
            <label>
              <input
                type="radio"
                name="practice-focus"
                checked={scopeChoice === "full-doc"}
                onChange={() => setScopeChoice("full-doc")}
              />
              <span>Toàn bộ nội dung tài liệu đang chọn</span>
            </label>
          </fieldset>

          {scopeChoice === "custom" && (
            <div className="practice-topic-suggestions">
              <div className="practice-topic-header">
                <span>Chủ đề gợi ý từ tài liệu</span>
                <small>Chọn 1–5 chủ đề để tạo câu hỏi áp dụng</small>
              </div>
              {documents.isPending ? (
                <p role="status">Đang trích xuất chủ đề từ tài liệu…</p>
              ) : documentTopics.length > 0 ? (
                <div
                  className="practice-topic-chips"
                  role="group"
                  aria-label="Danh sách chủ đề gợi ý từ tài liệu"
                >
                  {documentTopics.map((item) => {
                    const isSelected = effectiveDocTopics.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        className={`practice-topic-chip ${isSelected ? "is-active" : ""}`}
                        aria-pressed={isSelected}
                        onClick={() => toggleDocTopic(item)}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="hint">
                  Tài liệu không chia mục nhỏ — hệ thống sẽ tự động tạo câu hỏi
                  vận dụng trên toàn bộ nội dung tài liệu.
                </p>
              )}
            </div>
          )}

          <label>
            Hình thức
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="quiz">Quiz trắc nghiệm (Lý thuyết & Bài tập vận dụng)</option>
              <option value="flashcards">Flashcard (Ghi nhớ & Tình huống áp dụng)</option>
            </select>
          </label>
          <label>
            Số câu / thẻ
            <input
              type="number"
              min={1}
              max={29}
              required
              value={count}
              onChange={(event) => setCount(event.target.value)}
            />
          </label>
          <p>
            {sessionId
              ? "Phạm vi: tài liệu và các trang của buổi học."
              : "Nguồn: tài liệu đang chọn trong chat."}
          </p>
          <ul>
            {selected.map((doc) => (
              <li key={doc.id}>{doc.fileName}</li>
            ))}
          </ul>
          {documents.isPending && <p role="status">Đang kiểm tra nguồn…</p>}
          {documents.isError && (
            <p role="alert">
              {documents.error.message}
              <Button onClick={() => documents.refetch()}>Thử lại</Button>
            </p>
          )}
          {selected.length > 10 && (
            <p role="alert">
              Chọn tối đa 10 tài liệu trong chat để tạo một bộ học.
            </p>
          )}
          <label>
            <input
              type="checkbox"
              checked={forceNew}
              onChange={(event) => setForceNew(event.target.checked)}
            />
            Tạo bộ mới thay vì dùng lại bộ phù hợp
          </label>
          <div className="actions">
            <Button
              type="submit"
              variant="primary"
              disabled={!isReadyToSubmit}
            >
              {pending ? "Đang tạo bài luyện…" : "Bắt đầu luyện tập"}
            </Button>
            <Button onClick={onClose}>Hủy</Button>
          </div>
        </fieldset>
      </form>
      {error && <p role="alert">{error} Bạn có thể thử lại cùng yêu cầu.</p>}
    </section>
  );
}
