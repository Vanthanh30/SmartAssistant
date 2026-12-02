import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { pdfContent } from "./api.js";
import { Modal } from "../../components/Modal.jsx";
import { Button } from "../../components/ui/Button.jsx";

GlobalWorkerOptions.workerSrc = workerUrl;
const assets = `${import.meta.env.BASE_URL}pdfjs/`;
const ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function PdfViewer({
  document,
  initialPage = 1,
  pageFrom = 1,
  pageTo,
  loadContent = pdfContent,
  compact = false,
  onPageChange,
}) {
  const canvas = useRef(null);
  const baseMetricsRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [pdf, setPdf] = useState(null);
  const [page, setPage] = useState(initialPage);
  const [pageInput, setPageInput] = useState(String(initialPage));
  const [zoom, setZoom] = useState(1);
  const [hasRendered, setHasRendered] = useState(false);
  const [pageBusy, setPageBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setPageInput(String(page));
    onPageChange?.(page);
  }, [page]);

  useEffect(() => {
    const abort = new AbortController();
    let task;
    let disposed = false;
    baseMetricsRef.current = null;
    setHasRendered(false);
    (async () => {
      try {
        const response = await loadContent(document.id, abort.signal);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (disposed) return;
        task = getDocument({
          data: bytes,
          isEvalSupported: false,
          useSystemFonts: true,
          standardFontDataUrl: assets + "standard_fonts/",
          cMapUrl: assets + "cmaps/",
          cMapPacked: true,
          wasmUrl: assets + "wasm/",
        });
        const loaded = await task.promise;
        if (!disposed) {
          const first = Math.min(Math.max(1, pageFrom), loaded.numPages);
          const last = Math.max(
            first,
            Math.min(pageTo || loaded.numPages, loaded.numPages),
          );
          setPage(Math.max(first, Math.min(initialPage, last)));
          setPdf(loaded);
        }
      } catch (failure) {
        if (!disposed && failure?.name !== "AbortError") {
          setError(failure.message);
          setPageBusy(false);
        }
      }
    })();
    return () => {
      disposed = true;
      abort.abort();
      void task?.destroy();
    };
  }, [document.id, initialPage, pageFrom, pageTo, retry, loadContent]);

  // Instant 0ms GPU CSS dimension update when zooming so there is zero stutter
  useLayoutEffect(() => {
    const metrics = baseMetricsRef.current;
    const element = canvas.current;
    if (!metrics || !element) return;
    const expectedKey = `${document.id}:${page}:${expanded ? 1 : 0}`;
    if (metrics.key !== expectedKey) return;
    element.style.width = `${Math.round(metrics.fitWidth * zoom)}px`;
    element.style.height = `${Math.round(metrics.fitHeight * zoom)}px`;
  }, [zoom, document.id, page, expanded]);

  useEffect(() => {
    if (!pdf) return;
    let disposed = false;
    let render;
    const metricsKey = `${document.id}:${page}:${expanded ? 1 : 0}`;
    const isZoomOnly = baseMetricsRef.current?.key === metricsKey;

    const timer = setTimeout(
      () => {
        (async () => {
          try {
            const source = await pdf.getPage(page);
            if (disposed || !canvas.current) return;
            const base = source.getViewport({ scale: 1 });
            if (
              ![base.width, base.height].every(
                (value) => Number.isFinite(value) && value > 0,
              )
            )
              throw new Error("INVALID_PAGE_SIZE");

            let metrics = baseMetricsRef.current;
            if (!metrics || metrics.key !== metricsKey) {
              const containerEl =
                canvas.current.closest(".pdf-canvas") ||
                canvas.current.parentElement;
              const available = Math.max(
                160,
                Math.min((containerEl?.clientWidth || 720) - 32, 1100),
              );
              const fitScale = Math.min(
                2,
                available / base.width,
                2200 / base.height,
              );
              const fitViewport = source.getViewport({ scale: fitScale });
              metrics = {
                key: metricsKey,
                fitScale,
                fitWidth: fitViewport.width,
                fitHeight: fitViewport.height,
              };
              baseMetricsRef.current = metrics;
            }

            const scale = Math.min(3.5, metrics.fitScale * zoom);
            const viewport = source.getViewport({ scale });
            const ratio = Math.min(window.devicePixelRatio || 1, 2);

            // Render onto offscreen canvas first so visible canvas never flashes blank
            const offscreen = globalThis.document.createElement("canvas");
            offscreen.width = Math.max(1, Math.floor(viewport.width * ratio));
            offscreen.height = Math.max(1, Math.floor(viewport.height * ratio));
            render = source.render({
              canvasContext: offscreen.getContext("2d", { alpha: false }),
              viewport,
              transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null,
            });
            await render.promise;
            if (disposed || !canvas.current) return;

            const element = canvas.current;
            element.width = offscreen.width;
            element.height = offscreen.height;
            element.style.width = `${Math.round(viewport.width)}px`;
            element.style.height = `${Math.round(viewport.height)}px`;
            const ctx = element.getContext("2d", { alpha: false });
            ctx.drawImage(offscreen, 0, 0);

            setHasRendered(true);
            setPageBusy(false);
          } catch (failure) {
            if (!disposed && failure.name !== "RenderingCancelledException") {
              setError("Không thể hiển thị trang PDF này.");
              setPageBusy(false);
            }
          }
        })();
      },
      isZoomOnly ? 80 : 0,
    );

    return () => {
      disposed = true;
      clearTimeout(timer);
      render?.cancel();
    };
  }, [pdf, page, expanded, zoom, document.id]);

  const firstPage = pdf
    ? Math.min(Math.max(1, pageFrom), pdf.numPages)
    : Math.max(1, pageFrom);
  const lastPage = pdf
    ? Math.max(firstPage, Math.min(pageTo || pdf.numPages, pdf.numPages))
    : pageTo || Infinity;

  const navigate = (next) => {
    const clamped = Math.max(firstPage, Math.min(next, lastPage));
    if (clamped === page) {
      setPageInput(String(page));
      return;
    }
    setPageBusy(true);
    setPage(clamped);
    setError("");
  };

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(parsed)) {
      setPageInput(String(page));
      return;
    }
    navigate(parsed);
  };

  const stepZoom = (dir) => {
    const idx = ZOOM_STEPS.indexOf(zoom);
    const nextIdx =
      idx === -1
        ? 1
        : Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + dir));
    if (ZOOM_STEPS[nextIdx] !== zoom) {
      setZoom(ZOOM_STEPS[nextIdx]);
    }
  };

  const toolbar = (
    <div className="pdf-controls pdf-toolbar">
      <div className="pdf-toolbar-group">
        <button
          type="button"
          className="pdf-zoom-btn"
          disabled={!pdf || page <= firstPage || pageBusy}
          aria-label="Trang trước"
          title="Trang trước"
          onClick={() => navigate(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <div className="pdf-page-jumper">
          <span className="pdf-page-label">Trang</span>
          <input
            type="number"
            aria-label="Nhập số trang cần mở"
            min={firstPage}
            max={Number.isFinite(lastPage) ? lastPage : undefined}
            disabled={!pdf}
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={commitPageInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitPageInput();
              }
            }}
          />
          <span className="pdf-page-total">/ {pdf?.numPages ?? "…"}</span>
        </div>
        <button
          type="button"
          className="pdf-zoom-btn"
          disabled={!pdf || page >= lastPage || pageBusy}
          aria-label="Trang sau"
          title="Trang sau"
          onClick={() => navigate(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="pdf-toolbar-group">
        <div className="pdf-zoom-segment">
          <button
            type="button"
            className="pdf-zoom-btn"
            aria-label="Thu nhỏ"
            title="Thu nhỏ"
            disabled={!pdf || zoom <= ZOOM_STEPS[0]}
            onClick={() => stepZoom(-1)}
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="pdf-zoom-readout"
            title="Đặt lại 100%"
            disabled={!pdf || zoom === 1}
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="pdf-zoom-btn"
            aria-label="Phóng to"
            title="Phóng to"
            disabled={!pdf || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
            onClick={() => stepZoom(1)}
          >
            <ZoomIn size={14} />
          </button>
        </div>
        {!expanded && (
          <button
            type="button"
            className="pdf-zoom-btn"
            title="Mở rộng toàn màn hình"
            aria-label="Mở rộng toàn màn hình"
            disabled={!pdf}
            onClick={() => {
              baseMetricsRef.current = null;
              setHasRendered(false);
              setExpanded(true);
            }}
          >
            <Maximize2 size={14} />
          </button>
        )}
      </div>
    </div>
  );

  const content = (
    <>
      {error ? (
        <p role="alert" className="field-error">
          {error}{" "}
          <Button
            onClick={() => {
              setPdf(null);
              baseMetricsRef.current = null;
              setHasRendered(false);
              setPage(firstPage);
              setError("");
              setRetry((value) => value + 1);
            }}
          >
            Thử lại
          </Button>
        </p>
      ) : (
        <>
          {toolbar}
          <div className="pdf-canvas">
            {!hasRendered && (
              <p role="status" className="pdf-loading-hint">
                Đang mở PDF…
              </p>
            )}
            <div className="pdf-canvas-stage">
              <canvas
                ref={canvas}
                role="img"
                aria-label={`Nội dung PDF trang ${page}`}
              />
            </div>
          </div>
        </>
      )}
    </>
  );

  return (
    <section className="pdf-viewer" aria-label={`Xem PDF ${document.fileName}`}>
      {!compact && <h3>{document.fileName}</h3>}
      {!expanded && content}
      <Modal
        open={expanded}
        onOpenChange={(value) => {
          baseMetricsRef.current = null;
          setHasRendered(false);
          setExpanded(value);
        }}
        title={document.fileName}
        className="pdf-expanded-modal"
      >
        <div className="actions">
          <Button
            onClick={() => {
              baseMetricsRef.current = null;
              setHasRendered(false);
              setExpanded(false);
            }}
          >
            Đóng chế độ mở rộng
          </Button>
        </div>
        {expanded && content}
      </Modal>
    </section>
  );
}
