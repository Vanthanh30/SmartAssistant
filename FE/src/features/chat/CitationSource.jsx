import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Quote, X } from "lucide-react";
import { api } from "../../lib/api.js";
import { useAuth } from "../auth/useAuth.js";
import { Button } from "../../components/ui/Button.jsx";
import { getDocument } from "../documents/api.js";
import { assertCitationSnapshot } from "./citationSnapshot.js";

const PdfViewer = lazy(() =>
  import("../documents/PdfViewer.jsx").then((module) => ({
    default: module.PdfViewer,
  })),
);

export function CitationSource({ citation, close, inline = false }) {
  const { data: auth } = useAuth();
  const source = useQuery({
    queryKey: [
      "chat",
      "source",
      auth?.user.id,
      citation.documentId,
      citation.chunkId,
    ],
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
    enabled:
      !citation.sourceDeleted && !!citation.documentId && !!citation.chunkId,
    queryFn: async ({ signal }) => {
      const [chunk, document] = await Promise.all([
        api(`/documents/${citation.documentId}/chunks/${citation.chunkId}`, {
          signal,
        }),
        getDocument(citation.documentId, signal),
      ]);
      assertCitationSnapshot(citation, chunk);
      if (document.status !== "ready")
        throw new Error("Nguồn không còn khả dụng.");
      return document;
    },
  });

  const pageLabel = `Trang ${citation.pageFrom}${
    citation.pageTo !== citation.pageFrom ? `–${citation.pageTo}` : ""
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
            <span className="chat-source-badge">{pageLabel}</span>
            <span className="chat-source-eyebrow">Nguồn đối chiếu</span>
          </div>
          <h3
            className="chat-source-title"
            title={citation.fileName || "Tài liệu PDF"}
          >
            {citation.fileName || "Tài liệu PDF"}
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
          {citation.excerpt && (
            <div className="chat-source-excerpt">
              <div className="chat-source-excerpt-label">
                <Quote size={13} aria-hidden="true" />
                <span>Đoạn nội dung gốc đã lưu</span>
              </div>
              <blockquote>{citation.excerpt}</blockquote>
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
          {citation.excerpt && (
            <div className="chat-source-excerpt">
              <div className="chat-source-excerpt-label">
                <Quote size={13} aria-hidden="true" />
                <span>Đoạn nội dung gốc đã lưu</span>
              </div>
              <blockquote>{citation.excerpt}</blockquote>
            </div>
          )}
        </div>
      ) : (
        <Suspense
          fallback={<p className="chat-source-status">Đang tải viewer…</p>}
        >
          <PdfViewer
            key={`${citation.documentId}:${citation.pageFrom}`}
            document={source.data}
            initialPage={citation.pageFrom}
            compact
          />
        </Suspense>
      )}
    </aside>
  );
}

