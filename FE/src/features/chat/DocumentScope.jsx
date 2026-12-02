import { FileCheck2 } from "lucide-react";

export function DocumentScope({ documentIds, onChange, disabled }) {
  const all = documentIds === null;
  return (
    <div className="chat-scope-pill-bar">
      <span className="chat-scope-pill">
        <FileCheck2 size={15} aria-hidden="true" />
        <span>
          Nguồn hỏi đáp:{" "}
          <strong>
            {all
              ? "Tất cả PDF sẵn sàng"
              : documentIds.length > 0
                ? `${documentIds.length} tài liệu đã chọn`
                : "Chưa chọn tài liệu"}
          </strong>
        </span>
      </span>
      {!all && (
        <button
          type="button"
          className="chat-scope-reset"
          disabled={disabled}
          onClick={() => onChange(null)}
        >
          Chọn lại tất cả
        </button>
      )}
    </div>
  );
}
