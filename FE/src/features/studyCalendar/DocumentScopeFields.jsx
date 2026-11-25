import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/useAuth.js";
import { api } from "../../lib/api.js";

export function DocumentScopeFields({ value, onChange }) {
  const { data: auth } = useAuth(),
    enabled = auth?.schemaVersion === 16;
  const [selectedTopics, setSelectedTopics] = useState([]);
  const lastAutoTitle = useRef("");

  const docs = useQuery({
    queryKey: ["calendar-document-scope", auth?.user.id, value.courseId],
    enabled: enabled && !!value.courseId,
    queryFn: ({ signal }) =>
      api(`/courses/${value.courseId}/documents?pageSize=100`, {
        signal,
        envelope: true,
      }),
    retry: false,
  });

  const readyDocs = (docs.data?.data || []).filter((d) => d.status === "ready");
  const selected = readyDocs.find((d) => d.id === value.documentId) || null;
  const topics = selected?.topics || [];

  useEffect(() => {
    setSelectedTopics([]);
  }, [value.courseId, value.documentId]);

  useEffect(() => {
    if (value.courseId && !value.documentId && readyDocs.length > 0) {
      const first = readyDocs[0];
      onChange({
        ...value,
        documentId: first.id,
        pageFrom: 1,
        pageTo: first.pageCount || 1,
      });
    }
  }, [value.courseId, value.documentId, readyDocs.length]);

  if (!enabled) return null;

  const toggleTopic = (topic) => {
    const next = selectedTopics.includes(topic)
      ? selectedTopics.filter((t) => t !== topic)
      : [...selectedTopics, topic];
    setSelectedTopics(next);

    const canAutoFillTitle =
      !value.title.trim() || value.title === lastAutoTitle.current;
    const nextAutoTitle = next.length
      ? `${next.slice(0, 2).join(" · ")}${next.length > 2 ? ` (+${next.length - 2} mục)` : ""}`.slice(
          0,
          190,
        )
      : "";
    if (canAutoFillTitle) {
      lastAutoTitle.current = nextAutoTitle;
    }
    onChange({
      ...value,
      ...(canAutoFillTitle ? { title: nextAutoTitle } : {}),
      goal: next.length
        ? `Ôn tập chuyên sâu:\n${next.map((t) => `• ${t}`).join("\n")}`
        : "",
    });
  };

  return (
    <div className="calendar-form-grid calendar-wide">
      <label className="calendar-wide">
        Tài liệu cần học
        <select
          required
          disabled={!value.courseId || docs.isPending}
          value={value.documentId || ""}
          onChange={(e) => {
            const d = readyDocs.find((doc) => doc.id === e.target.value);
            onChange({
              ...value,
              documentId: e.target.value,
              pageFrom: 1,
              pageTo: d?.pageCount || 1,
            });
          }}
        >
          <option value="">
            {!value.courseId
              ? "Chọn môn học trước"
              : docs.isPending
                ? "Đang tải tài liệu…"
                : readyDocs.length
                  ? "Chọn tài liệu"
                  : "Chưa có tài liệu Sẵn sàng"}
          </option>
          {readyDocs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.fileName} ({d.pageCount} trang)
            </option>
          ))}
        </select>
      </label>

      {selected && topics.length > 0 && (
        <div className="calendar-wide calendar-topic-picker">
          <div className="calendar-topic-picker-head">
            <span>
              Chọn nhanh chương / phân mục muốn học{" "}
              <small>
                ({selectedTopics.length || "Tất cả"}/{topics.length} mục)
              </small>
            </span>
            {selectedTopics.length > 0 && (
              <button
                type="button"
                className="calendar-topic-clear"
                onClick={() => {
                  setSelectedTopics([]);
                  if (value.title === lastAutoTitle.current) {
                    lastAutoTitle.current = "";
                    onChange({ ...value, title: "", goal: "" });
                  }
                }}
              >
                Bỏ chọn
              </button>
            )}
          </div>
          <div className="calendar-topic-list">
            {topics.map((topic) => {
              const checked = selectedTopics.includes(topic);
              return (
                <label
                  key={topic}
                  className={`calendar-topic-chip ${checked ? "is-checked" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTopic(topic)}
                  />
                  <span>{topic}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {selected && (
        <details className="calendar-wide calendar-page-scope-details">
          <summary>
            Phạm vi trang tài liệu: trang {value.pageFrom || 1}–
            {value.pageTo || selected.pageCount || 1} / {selected.pageCount}{" "}
            trang (bấm để chỉnh riêng)
          </summary>
          <div className="calendar-form-grid">
            <label>
              Từ trang
              <input
                required
                type="number"
                min={1}
                max={selected.pageCount}
                value={value.pageFrom || 1}
                onChange={(e) =>
                  onChange({ ...value, pageFrom: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Đến trang
              <input
                required
                type="number"
                min={value.pageFrom || 1}
                max={selected.pageCount}
                value={value.pageTo || 1}
                onChange={(e) =>
                  onChange({ ...value, pageTo: Number(e.target.value) })
                }
              />
            </label>
          </div>
        </details>
      )}

      {docs.isError && <p role="alert">{docs.error.message}</p>}
    </div>
  );
}
