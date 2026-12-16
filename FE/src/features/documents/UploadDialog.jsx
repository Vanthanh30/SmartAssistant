import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "../../components/Modal.jsx";
import { Button } from "../../components/ui/Button.jsx";
import { useAuth } from "../auth/useAuth.js";
import { startUploads } from "./uploadTasks.js";
import { FileText, Upload, X } from "lucide-react";

export function UploadDialog({ ma_mon_hoc, limits, onQueued, open: controlledOpen, onOpenChange }) {
  const { data: auth } = useAuth();
  const client = useQueryClient();
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const [files, setFiles] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const trigger = useRef(null);
  const fileInputRef = useRef(null);
  const maxBytes = limits?.maxFileBytes ?? 20 * 1024 ** 2;

  const changeOpen = (next) => {
    if (controlledOpen === undefined) setLocalOpen(next);
    onOpenChange?.(next);
    setFiles([]);
    setDragging(false);
    setError("");
    if (!next) queueMicrotask(() => trigger.current?.focus());
  };

  const addPickedFiles = (pickedList) => {
    const incoming = Array.from(pickedList || []);
    if (!incoming.length) return;
    setError("");
    const next = [...files];
    for (const candidate of incoming) {
      if (
        !/\.pdf$/i.test(candidate.name) ||
        (candidate.type && candidate.type !== "application/pdf")
      ) {
        setError(`"${candidate.name}" không phải file PDF hợp lệ.`);
        continue;
      }
      if (!candidate.size || candidate.size > maxBytes) {
        setError(
          `"${candidate.name}" vượt quá giới hạn ${Math.floor(maxBytes / 1024 ** 2)} MB.`,
        );
        continue;
      }
      const exists = next.some(
        (f) => f.name === candidate.name && f.size === candidate.size,
      );
      if (!exists) next.push(candidate);
    }
    setFiles(next);
  };

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const submit = (event) => {
    event.preventDefault();
    setError("");
    if (!files.length) {
      setError("Hãy chọn hoặc kéo-thả ít nhất một file PDF.");
      return;
    }
    void startUploads({ files, ma_mon_hoc, ma_nguoi_dung: auth.user.ma_nguoi_dung, csrfToken: auth.csrfToken, client });
    onQueued?.();
    changeOpen(false);
  };

  return (
    <>
      <Button variant="primary" ref={trigger} onClick={() => changeOpen(true)}>
        <Upload size={17} aria-hidden="true" />
        Tải PDF
      </Button>
      <Modal
        open={open}
        onOpenChange={changeOpen}
        title="Tải tài liệu PDF"
        description="Kéo-thả hoặc chọn cùng lúc nhiều file PDF vào môn học của bạn."
      >
        <form onSubmit={submit} noValidate>
          <div
            className={`pdf-dropzone ${dragging ? "is-dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addPickedFiles(e.dataTransfer.files);
            }}
            onClick={() => {
              fileInputRef.current?.click();
            }}
          >
            <Upload size={26} aria-hidden="true" />
            <strong>Kéo-thả các file PDF vào đây hoặc bấm để chọn</strong>
            <span>
              Hỗ trợ chọn nhiều file cùng lúc · Tối đa{" "}
              {Math.floor(maxBytes / 1024 ** 2)} MB/file (PDF có lớp văn bản)
            </span>
            <input
              ref={fileInputRef}
              id="pdf-upload"
              type="file"
              multiple
              accept="application/pdf,.pdf"

              style={{ display: "none" }}
              onChange={(event) => {
                addPickedFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </div>

          {files.length > 0 && (
            <ul className="pdf-picked-list" aria-label="Các file đã chọn">
              {files.map((f, idx) => (
                <li key={`${f.name}:${f.size}`}>
                  <FileText size={16} aria-hidden="true" />
                  <span className="pdf-picked-name" title={f.name}>
                    {f.name}
                  </span>
                  <small>{(f.size / 1024 ** 2).toFixed(2)} MB</small>
                  <button
                    type="button"
                    aria-label={`Bỏ chọn ${f.name}`}

                    onClick={() => removeFile(idx)}
                  >
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {limits && (
            <p className="hint">
              Hạn mức: {limits.maxDocumentsPerCourse} tài liệu/môn ·{" "}
              {Math.floor(limits.maxCourseBytes / 1024 ** 2)} MB/môn.
            </p>
          )}
          {error && (
            <p id="pdf-upload-error" role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="actions">
            <Button onClick={() => changeOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              type="submit"
              disabled={!files.length}
            >
              {files.length > 1
                  ? `Tải lên ${files.length} file`
                  : "Tải lên"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
