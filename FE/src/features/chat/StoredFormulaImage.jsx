import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.js";
import { Button } from "../../components/ui/Button.jsx";
import { useAuth } from "../auth/useAuth.js";
export function StoredFormulaImage({ block, onOpen, citation }) {
  const renderedImage = useRef(null);
  const { data: auth } = useAuth();
  const image = useQuery({
    queryKey: ["stored-formula", auth?.user.ma_nguoi_dung, block.imagePath],
    enabled: !!auth && !citation.sourceDeleted,
    queryFn: async ({ signal }) =>
      (await api(block.imagePath, { raw: true, signal })).blob(),
    staleTime: 60000,
    gcTime: 120000,
    retry: (count, error) =>
      count < 2 &&
      (!error.status || [429, 502, 503, 504].includes(error.status)),
  });
  useEffect(() => {
    if (!image.data || !renderedImage.current) return;
    const objectUrl = URL.createObjectURL(image.data);
    renderedImage.current.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [image.data]);
  if (citation.sourceDeleted) return <p className="hint">Không thể mở ảnh: nguồn không còn khả dụng.</p>;
  if (image.isError)
    return (
      <p role="status">
        Chưa tải được ảnh {block.mediaKind === "table" ? "bảng" : "công thức"}.{" "}
        <Button onClick={() => image.refetch()}>Thử lại</Button>
      </p>
    );
  return (
    <figure className={block.mediaKind === 'table' ? 'answer-source-table-image' : 'answer-formula'}>
      {image.data ? (
        <button type="button" className="answer-source-image-open" aria-label={`Mở ảnh nguồn trang ${citation.trang_bat_dau}`}
          onClick={() => onOpen?.(citation)}><img
          ref={renderedImage}
          alt={block.mediaKind === "table" ? "Bảng từ tài liệu gốc" : "Công thức từ tài liệu gốc"}
          style={{ display: "block", maxWidth: "100%", height: "auto" }}
        /></button>
      ) : (
        <p>{block.mediaKind === "table" ? "Đang tải bảng…" : "Đang tải công thức…"}</p>
      )}
    </figure>
  );
}
