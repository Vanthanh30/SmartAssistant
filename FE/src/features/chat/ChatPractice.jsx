import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../../lib/api.js";
import { Button } from "../../components/ui/Button.jsx";
import { createSet } from "../learning/api.js";
import { practiceDestination } from "./practiceDestination.js";

export function ChatPractice({
  ma_mon_hoc,
  ma_buoi_hoc,
  danh_sach_ma_tai_lieu,
  auth,
  initialTopic,
  suggestions = [],
  initialQuestion = "",
  generalReference = null,
  onClose,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [sourceMode, setSourceMode] = useState(generalReference ? "general" : "documents");
  const supplemental = sourceMode === "general";
  const [scopeChoice, setScopeChoice] = useState(() => {
    if (suggestions.length > 0 && (!initialTopic || suggestions[0] === initialTopic)) {
      return "recent-0";
    }
    return "custom";
  });
  const [selectedDocTopics, setSelectedDocTopics] = useState(
    initialTopic && !suggestions.includes(initialTopic) ? [initialTopic] : [],
  );
  const [kind, setKind] = useState(
    /flashcards?/iu.test(initialQuestion) ? "flashcards" : "quiz",
  );
  const [count, setCount] = useState(
    Number(
      initialQuestion.match(/\b(\d+)\s*(?:câu|thẻ|flashcards?)/iu)?.[1] || 5,
    ),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(null);
  const documents = useQuery({
    enabled: !supplemental,
    queryKey: ["practice-documents", auth.user.ma_nguoi_dung, ma_mon_hoc],
    queryFn: async ({ signal }) => {
      const result = [];
      for (let page = 1; page <= 50; page++) {
        const response = await api(
          `/courses/${ma_mon_hoc}/documents?page=${page}&pageSize=100`,
          { signal, envelope: true },
        );
        result.push(...response.data);
        if (result.length >= response.meta.total || response.data.length < 100)
          break;
      }
      return result.filter((doc) => doc.trang_thai === "ready");
    },
    retry: false,
  });
  const selected =
    documents.data?.filter(
      (doc) => danh_sach_ma_tai_lieu === null || danh_sach_ma_tai_lieu.includes(doc.ma_tai_lieu),
    ) || [];

  const structuredUnits = selected.flatMap((doc) => {
    const secs = doc.structure?.sections || [];
    if (secs.length > 0) {
      return secs.map((s) => ({
        key: `${doc.ma_tai_lieu}:${s.id}`,
        ma_tai_lieu: doc.ma_tai_lieu,
        title: s.title,
        trang_bat_dau: s.trang_bat_dau || 1,
        trang_ket_thuc: s.trang_ket_thuc || doc.so_trang || 1,
        mode: doc.structure?.mode || "sections",
      }));
    }
    return (doc.topics || []).map((t, idx) => ({
      key: `${doc.ma_tai_lieu}:t-${idx}`,
      ma_tai_lieu: doc.ma_tai_lieu,
      title: t,
      trang_bat_dau: 1,
      trang_ket_thuc: doc.so_trang || 1,
      mode: "sections",
    }));
  });

  const documentTopics = [...new Set(structuredUnits.map((u) => u.title))];
  const primaryModeLabel =
    selected.length === 1 ? selected[0]?.structure?.modeLabel : null;

  const activeDocTopics = selectedDocTopics.filter((t) =>
    documentTopics.includes(t),
  );
  const effectiveDocTopics =
    activeDocTopics.length > 0
      ? activeDocTopics
      : documentTopics.length > 0
        ? [documentTopics[0]]
        : [];

  const allDocTopicsSelected =
    documentTopics.length > 1 &&
    effectiveDocTopics.length === documentTopics.length;

  const chosenTopics =
    scopeChoice === "all"
      ? suggestions
      : scopeChoice.startsWith("recent-")
        ? [suggestions[Number(scopeChoice.slice(7))]].filter(Boolean)
        : allDocTopicsSelected
          ? []
          : effectiveDocTopics;

  const isFullDocumentScope =
    scopeChoice === "custom" &&
    (documentTopics.length === 0 || allDocTopicsSelected);

  const isReadyToSubmit =
    !pending && (supplemental ? Boolean(generalReference) : (
    !documents.isPending &&
    selected.length > 0 &&
    selected.length <= 10 &&
    Boolean(scopeChoice) &&
    (isFullDocumentScope || chosenTopics.length > 0)));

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
      return [...base, item].slice(0, 80);
    });
  }

  function toggleAllDocTopics() {
    setScopeChoice("custom");
    if (allDocTopicsSelected) {
      setSelectedDocTopics(documentTopics.length > 0 ? [documentTopics[0]] : []);
    } else {
      setSelectedDocTopics([...documentTopics].slice(0, 80));
    }
  }

  async function start(event) {
    event.preventDefault();
    if (!isReadyToSubmit) return;
    const hasTopics = !supplemental && chosenTopics.length > 0;
    const focusedTopic = supplemental ? generalReference.topic : hasTopics
      ? chosenTopics.join("; ")
      : `Ôn tập tổng hợp: ${selected.map((d) => d.ten_tai_lieu).join(", ")}`;
    const matchedUnits =
      scopeChoice === "custom" && !allDocTopicsSelected
        ? structuredUnits.filter((u) => chosenTopics.includes(u.title))
        : [];
    const usePageScoped =
      matchedUnits.length > 0 &&
      matchedUnits.every((u) => u.mode === "chapters" || u.mode === "lessons");
    const payload = {
      loai_bai: kind,
      count: Number(count),
      ...(hasTopics
        ? {
            topic: focusedTopic.normalize("NFC").slice(0, 150),
            topics: chosenTopics
              .slice(0, 80)
              .map((value) => value.normalize("NFC").slice(0, 150)),
            ...(matchedUnits.length > 0
              ? {
                  pageRanges: matchedUnits.slice(0, 80).map((u) => ({
                    ma_tai_lieu: u.ma_tai_lieu,
                    trang_bat_dau: u.trang_bat_dau,
                    trang_ket_thuc: u.trang_ket_thuc,
                  })),
                  strictTopicMatch: !usePageScoped,
                }
              : {}),
          }
        : {}),
      ten_bai_on_tap: focusedTopic.normalize("NFC").slice(0, 150),
      sourceMode,
      danh_sach_ma_tai_lieu: supplemental ? [] : selected.map((doc) => doc.ma_tai_lieu).sort(),
      ...(supplemental ? {
        ma_hoi_thoai: generalReference.ma_hoi_thoai,
        ma_luot_hoi_dap_tham_chieu: generalReference.ma_luot_hoi_dap_tham_chieu,
      } : {}),
      generationMode: "ai",
      forceNew: true,
      ...(ma_buoi_hoc ? { ma_buoi_hoc } : {}),
    };
    request.current = {
      body: { ...payload, requestId: crypto.randomUUID() },
    };
    setPending(true);
    setError("");
    try {
      const created = await createSet(
        ma_mon_hoc,
        request.current.body,
        auth.csrfToken,
      );
      void client.invalidateQueries({
        queryKey: ["learning", "list", auth.user.ma_nguoi_dung, ma_mon_hoc],
      });
      navigate(
        practiceDestination(
          ma_mon_hoc,
          created.ma_bai_on_tap,
          ma_buoi_hoc ? "" : location.search,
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
      <h3>Tạo bài luyện tập</h3>
      <form onSubmit={start}>
        <fieldset disabled={pending}>
          {generalReference && <label>
            Nguồn kiến thức
            <select value={sourceMode} onChange={event => {
              setSourceMode(event.target.value);
              setScopeChoice("custom");
              setError("");
            }}>
              <option value="general">Kiến thức bổ sung ngoài tài liệu</option>
              <option value="documents">Tài liệu PDF đang chọn</option>
            </select>
          </label>}
          {supplemental ? <p>Chủ đề: <strong>{generalReference.topic}</strong></p> : <fieldset>
            <legend>Bạn muốn luyện phần nào?</legend>
            {(!generalReference ? suggestions : []).map((value, index) => (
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
            {!generalReference && suggestions.length > 1 && (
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
              <span>
                {suggestions.length > 0
                  ? "Chọn theo mục trong tài liệu"
                  : "Chọn phạm vi trong tài liệu"}
              </span>
            </label>
          </fieldset>}

          {!supplemental && scopeChoice === "custom" && (
            <div className="practice-topic-suggestions">
              <div className="practice-topic-header">
                <div>
                  <span>
                    {primaryModeLabel || "Mục trong tài liệu"}
                  </span>
                  <small className="practice-topic-subhint">
                    {allDocTopicsSelected
                      ? `Đang chọn toàn bộ tài liệu (${documentTopics.length} mục)`
                      : `Đã chọn ${effectiveDocTopics.length}/${documentTopics.length} mục`}
                  </small>
                </div>
                {documentTopics.length > 1 && (
                  <button
                    type="button"
                    className="practice-topic-quick-btn"
                    onClick={toggleAllDocTopics}
                  >
                    {allDocTopicsSelected ? "Chọn riêng từng mục" : "Chọn tất cả"}
                  </button>
                )}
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
              <option value="flashcards">Flashcard (Ghi nhớ lý thuyết trọng tâm)</option>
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
            {supplemental ? "Nguồn: kiến thức bổ sung ngoài tài liệu. Không dựa trên PDF."
              : ma_buoi_hoc
              ? "Phạm vi: tài liệu và các trang của buổi học."
              : "Nguồn: tài liệu đang chọn trong chat."}
          </p>
          <ul>
            {!supplemental && selected.map((doc) => (
              <li key={doc.ma_tai_lieu}>{doc.ten_tai_lieu}</li>
            ))}
          </ul>
          {!supplemental && documents.isPending && <p role="status">Đang kiểm tra nguồn…</p>}
          {!supplemental && documents.isError && (
            <p role="alert">
              {documents.error.message}
              <Button onClick={() => documents.refetch()}>Thử lại</Button>
            </p>
          )}
          {!supplemental && selected.length > 10 && (
            <p role="alert">
              Chọn tối đa 10 tài liệu trong chat để tạo một bộ học.
            </p>
          )}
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
