import { FileCheck2 } from "lucide-react";

export function DocumentScope({ danh_sach_ma_tai_lieu, onChange, disabled }) {
  const all = danh_sach_ma_tai_lieu === null;
  return (
    <div className="chat-scope-pill-bar">
      <span className="chat-scope-pill">
        <FileCheck2 size={15} aria-hidden="true" />
        <span>
          Nguồn hỏi đáp:{" "}
          <strong>
            {all
              ? "Tất cả PDF sẵn sàng"
              : danh_sach_ma_tai_lieu.length > 0
                ? `${danh_sach_ma_tai_lieu.length} tài liệu đã chọn`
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
