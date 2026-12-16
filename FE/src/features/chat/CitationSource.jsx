import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Quote, X } from "lucide-react";
import { api } from "../../lib/api.js";
import { useAuth } from "../auth/useAuth.js";
import { Button } from "../../components/ui/Button.jsx";
import { getDocument } from "../documents/api.js";
import { assertCitationSnapshot } from "./citationSnapshot.js";
import { useResettableState } from "../../lib/useResettableState.js";

const PdfViewer = lazy(() =>
  import("../documents/PdfViewer.jsx").then((module) => ({
    default: module.PdfViewer,
  })),
);

export function CitationSource({ citation, close, inline = false, onAskPage, pending = false }) {
  const { data: auth } = useAuth();
  const [viewPage, setViewPage] = useResettableState(citation.trang_bat_dau,
    `${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}:${citation.trang_bat_dau}:${citation.trang_ket_thuc}`);
  const source = useQuery({
    queryKey: [
      "chat",
      "source",
      auth?.user.ma_nguoi_dung,
      citation.ma_tai_lieu,
      citation.ma_doan_tai_lieu,
      citation.scopeSnapshot,
      citation.excerptOffset,
      citation.noi_dung_ngu_canh,
    ],
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
    enabled:
      !citation.sourceDeleted && !!citation.ma_tai_lieu && !!citation.ma_doan_tai_lieu,
    queryFn: async ({ signal }) => {
      const [chunk, document] = await Promise.all([
        api(`/documents/${citation.ma_tai_lieu}/chunks/${citation.ma_doan_tai_lieu}`, {
          signal,
        }),
        getDocument(citation.ma_tai_lieu, signal),
      ]);
      assertCitationSnapshot(citation, chunk);
      if (document.trang_thai !== "ready")
        throw new Error("Nguồn không còn khả dụng.");
      return document;
    },
  });

  const pageLabel = `Trang ${citation.trang_bat_dau}${
    citation.trang_ket_thuc !== citation.trang_bat_dau ? `–${citation.trang_ket_thuc}` : ""
  }`;

  return (
    <aside
      className={`chat-source${inline ? " chat-source--inline" : ""}`}
      aria-label="Nguồn trích dẫn"
    >
      <div className="chat-source-head">
        <span className="chat-source-icon" aria-hidden="true">
          <FileText size={18} />
        </span>
        <div className="chat-source-meta">
          <div className="chat-source-badges">
            <span className="chat-source-badge">Nguồn trích: {pageLabel}</span>
            <span className="chat-source-eyebrow">Đang xem: trang {viewPage}{source.data?.so_trang ? `/${source.data.so_trang}` : ""}</span>
          </div>
          <h3
            className="chat-source-title"
            title={citation.ten_tai_lieu || "Tài liệu PDF"}
          >
            {citation.ten_tai_lieu || "Tài liệu PDF"}
          </h3>
        </div>
        <button
          type="button"
          className="chat-source-close"
          onClick={close}
          aria-label="Đóng nguồn trích dẫn"
          title="Đóng nguồn"
        >
          <X size={15} aria-hidden="true" />
          <span>Đóng</span>
        </button>
      </div>

      {citation.sourceDeleted ? (
        <>
          <p role="status" className="chat-source-status">
            Tài liệu gốc đã bị xóa hoặc không còn sẵn sàng nên không thể mở
            trang PDF.
          </p>
          {citation.noi_dung_ngu_canh && (
            <div className="chat-source-excerpt">
              <div className="chat-source-excerpt-label">
                <Quote size={13} aria-hidden="true" />
                <span>Đoạn nội dung gốc đã lưu</span>
              </div>
              <blockquote>{citation.noi_dung_ngu_canh}</blockquote>
            </div>
          )}
        </>
      ) : source.isPending ? (
        <p role="status" className="chat-source-status">
          Đang mở trang tài liệu…
        </p>
      ) : source.isError ? (
        <div role="alert" className="chat-source-status is-error">
          <p>{source.error.message}</p>
          <Button onClick={() => source.refetch()}>Thử lại</Button>
          {citation.noi_dung_ngu_canh && (
            <div className="chat-source-excerpt">
              <div className="chat-source-excerpt-label">
                <Quote size={13} aria-hidden="true" />
                <span>Đoạn nội dung gốc đã lưu</span>
              </div>
              <blockquote>{citation.noi_dung_ngu_canh}</blockquote>
            </div>
          )}
        </div>
      ) : (
        <Suspense
          fallback={<p className="chat-source-status">Đang tải viewer…</p>}
        >
          <PdfViewer
            key={`${citation.ma_tai_lieu}:${citation.ma_doan_tai_lieu}:${citation.trang_bat_dau}:${citation.trang_ket_thuc}`}
            document={source.data}
            initialPage={citation.trang_bat_dau}
            onPageChange={setViewPage}
            compact
          />
          {onAskPage && <Button disabled={pending} onClick={() => onAskPage({
            ma_tai_lieu: citation.ma_tai_lieu, trang_bat_dau: viewPage, trang_ket_thuc: viewPage,
          })}>Hỏi nội dung trang {viewPage}</Button>}
        </Suspense>
      )}
    </aside>
  );
}

