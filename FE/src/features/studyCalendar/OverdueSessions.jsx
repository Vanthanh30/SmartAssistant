import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { api } from "../../lib/api.js";
import { Button } from "../../components/ui/Button.jsx";
import { calendarKey } from "./api.js";
import { when } from "./dates.js";

export function OverdueSessions({ owner, ma_mon_hoc, onSelect }) {
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const query = useQuery({
    queryKey: [...calendarKey(owner), "overdue", ma_mon_hoc, page],
    queryFn: ({ signal }) => api("/lich-hoc/qua-han?" + new URLSearchParams({
      page, ...(ma_mon_hoc ? { ma_mon_hoc } : {}),
    }), { signal }),
    refetchInterval: 15000,
    retry: false,
  });
  if (query.isPending) return <p role="status">Đang kiểm tra buổi quá hạn…</p>;
  if (query.isError) return <p role="alert">Chưa kiểm tra được buổi quá hạn. <Button onClick={() => query.refetch()}>Thử lại</Button></p>;
  const sessions = query.data.sessions;
  if (!sessions.length && page === 1) return null;
  return (
    <section className="calendar-overdue" aria-label="Buổi học quá hạn">
      <h2><AlertCircle size={20} /> Buổi quá hạn cần xác nhận</h2>
      <p>Các buổi đã qua giờ kết thúc nhưng chưa xác nhận, kể cả ở tuần trước. Bạn có thể đã học và quên cập nhật.</p>
      <div className="calendar-overdue-list">
        {(expanded ? sessions : sessions.slice(0, 3)).map((session) => (
          <div className="calendar-overdue-item" key={session.ma_buoi_hoc}>
            <span><strong>{session.tieu_de}</strong><small>{session.ten_mon_hoc} · {when(session.bat_dau_luc)}</small></span>
            <Button onClick={() => onSelect(session)}>Xác nhận / học bù</Button>
          </div>
        ))}
      </div>
      {sessions.length > 3 && <Button onClick={() => setExpanded((v) => !v)}>{expanded ? "Thu gọn" : `Xem thêm ${sessions.length - 3} buổi${query.data.hasMore ? "+" : ""}`}</Button>}
      {!sessions.length && <p>Đã xử lý hết các buổi trên trang này.</p>}
      {sessions.length >= 3 && <p className="hint">Nếu lịch thường xuyên bị lỡ, hãy giảm số buổi mỗi tuần hoặc đổi giờ rảnh khi lên kế hoạch tiếp theo.</p>}
      {(page > 1 || query.data.hasMore) && <div className="actions">
        <Button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <span>Trang {page}</span>
        <Button disabled={!query.data.hasMore} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>}
    </section>
  );
}
