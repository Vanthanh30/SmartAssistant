import { History, Pencil, Search, Check, X } from "lucide-react";
import { SectionHeading } from "../../components/SectionHeading.jsx";
import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "../auth/useAuth.js";
import { listCourses } from "../courses/api.js";
import { listHistory, renameConversation } from "./api.js";
import { DeleteConversationDialog } from "./DeleteConversationDialog.jsx";
import { StatusPanel } from "../../components/StatusPanel.jsx";
import { EmptyState } from "../../components/EmptyState.jsx";
import { Input } from "../../components/ui/Input.jsx";
import { Button } from "../../components/ui/Button.jsx";
import { useResettableState } from "../../lib/useResettableState.js";

export function HistoryPage() {
  const { data: auth } = useAuth();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [notice, setNotice] = useState("");
  const ma_mon_hoc = params.get("ma_mon_hoc") || "";
  const qParam = params.get("q") || "";
  const [searchInput, setSearchInput] = useResettableState(qParam, qParam);
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed === qParam) return;
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (trimmed) next.set("q", trimmed);
          else next.delete("q");
          next.delete("page");
          return next;
        },
        { replace: true },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, qParam, setParams]);

  const pageText = params.get("page") || "1";
  const page = Number(pageText);
  const valid =
    (!ma_mon_hoc || /^[1-9][0-9]{0,19}$/.test(ma_mon_hoc)) &&
    /^\d+$/.test(pageText) &&
    Number.isInteger(page) &&
    page >= 1 &&
    page <= 1000000;
  const filters = { ma_mon_hoc, q: qParam, page, pageSize: 20 };

  const courses = useInfiniteQuery({
    queryKey: ["history", "courses", auth.user.ma_nguoi_dung],
    initialPageParam: 1,
    retry: false,
    queryFn: ({ signal, pageParam }) =>
      listCourses({ q: "", page: pageParam, pageSize: 100 }, signal),
    getNextPageParam: (last) =>
      last.meta.page * last.meta.pageSize < last.meta.total
        ? last.meta.page + 1
        : undefined,
  });

  const history = useQuery({
    queryKey: ["history", "list", auth.user.ma_nguoi_dung, filters],
    enabled: valid,
    retry: false,
    queryFn: ({ signal }) => listHistory(filters, signal),
  });

  const rename = useMutation({
    mutationFn: ({ ma_hoi_thoai: id, tieu_de: title }) =>
      renameConversation(id, title, auth.csrfToken),
    onSuccess: () => {
      setEditingId(null);
      setEditingTitle("");
      setNotice("Đã đổi tên hội thoại.");
      client.invalidateQueries({ queryKey: ["history", "list", auth.user.ma_nguoi_dung] });
      client.invalidateQueries({ queryKey: ["chat-recent-list", auth.user.ma_nguoi_dung] });
    },
  });

  const options = [
    ...new Map(
      (courses.data?.pages.flatMap((group) => group.data) ?? []).map(
        (course) => [course.ma_mon_hoc, course],
      ),
    ).values(),
  ];

  useEffect(() => {
    if (history.data && page > 1 && !history.data.data.length) {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set(
            "page",
            String(Math.max(1, Math.ceil(history.data.meta.total / 20))),
          );
          return next;
        },
        { replace: true },
      );
    }
  }, [history.data, page, setParams]);

  function filter(value) {
    setNotice("");
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set("ma_mon_hoc", value);
      else next.delete("ma_mon_hoc");
      next.delete("page");
      return next;
    });
  }

  return (
    <section className="history-page">
      <SectionHeading
        icon={History}
        eyebrow="HÀNH TRÌNH HỌC TẬP"
        title="Lịch sử hội thoại"
      />
      <p>
        Tìm kiếm lại câu hỏi, câu trả lời và nguồn đã trích dẫn theo từng môn
        học.
      </p>
      <div className="history-filters history-filters-bar">
        <div className="search-input history-search-box">
          <Search size={18} aria-hidden="true" />
          <Input
            aria-label="Tìm kiếm hội thoại"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tiêu đề, câu hỏi hoặc nội dung trả lời…"
            maxLength={150}
          />
          {searchInput && (
            <button
              type="button"
              className="history-clear-search"
              onClick={() => setSearchInput("")}
            >
              Xóa
            </button>
          )}
        </div>
        <div className="history-course-select">
          <label htmlFor="history-course">Môn học</label>
          <select
            id="history-course"
            value={ma_mon_hoc}
            onChange={(event) => filter(event.target.value)}
          >
            <option value="">Tất cả môn học</option>
            {ma_mon_hoc &&
              !options.some((course) => course.ma_mon_hoc === ma_mon_hoc) && (
                <option value={ma_mon_hoc}>
                  {history.data?.data[0]?.ten_mon_hoc || "Môn học đã chọn"}
                </option>
              )}
            {options.map((course) => (
              <option key={course.ma_mon_hoc} value={course.ma_mon_hoc}>
                {course.ten_mon_hoc}
              </option>
            ))}
          </select>
        </div>
        {courses.hasNextPage && (
          <button
            disabled={courses.isFetchingNextPage}
            onClick={() => courses.fetchNextPage()}
          >
            {courses.isFetchingNextPage ? "Đang tải…" : "Tải thêm môn học"}
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="success-text">
          {notice}
        </p>
      )}
      {rename.isError && (
        <p role="alert" className="field-error">
          {rename.error.message}
        </p>
      )}

      {!valid ? (
        <StatusPanel title="Bộ lọc lịch sử không hợp lệ">
          <button onClick={() => setParams({})}>Xóa bộ lọc</button>
        </StatusPanel>
      ) : history.isPending ? (
        <StatusPanel title="Đang tải lịch sử…" />
      ) : history.isError ? (
        <StatusPanel
          title={
            history.error.status === 404
              ? "Không tìm thấy môn học"
              : "Không thể tải lịch sử"
          }
          retry={() => history.refetch()}
        >
          <p>{history.error.message}</p>
        </StatusPanel>
      ) : (
        <>
          {!history.data.data.length ? (
            <EmptyState
              title={
                qParam || ma_mon_hoc
                  ? "Không tìm thấy hội thoại phù hợp"
                  : "Chưa có hội thoại"
              }
            >
              <p>
                {qParam || ma_mon_hoc
                  ? "Hãy thử từ khóa khác hoặc bỏ lọc môn học để xem toàn bộ."
                  : "Mở môn học, thêm PDF và đặt câu hỏi để bắt đầu."}
              </p>
              {qParam || ma_mon_hoc ? (
                <Button onClick={() => setParams({})}>Xóa bộ lọc</Button>
              ) : (
                <Link to="/app/courses">Môn học của tôi</Link>
              )}
            </EmptyState>
          ) : (
            <ul className="history-list">
              {history.data.data.map((conversation) => {
                const isEditing = editingId === conversation.ma_hoi_thoai;
                return (
                  <li key={conversation.ma_hoi_thoai}>
                    <div className="history-item-main">
                      {isEditing ? (
                        <form
                          className="history-rename-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!editingTitle.trim() || rename.isPending) return;
                            rename.mutate({
                              ma_hoi_thoai: conversation.ma_hoi_thoai,
                              tieu_de: editingTitle.trim(),
                            });
                          }}
                        >
                          <input
                            autoFocus
                            value={editingTitle}
                            maxLength={150}
                            disabled={rename.isPending}
                            onChange={(e) => setEditingTitle(e.target.value)}
                          />
                          <Button
                            type="submit"
                            variant="primary"
                            disabled={!editingTitle.trim() || rename.isPending}
                          >
                            <Check size={15} /> Lưu
                          </Button>
                          <Button
                            disabled={rename.isPending}
                            onClick={() => {
                              setEditingId(null);
                              setEditingTitle("");
                            }}
                          >
                            <X size={15} /> Hủy
                          </Button>
                        </form>
                      ) : (
                        <h2>
                          <Link to={`/app/history/${conversation.ma_hoi_thoai}`}>
                            {conversation.tieu_de}
                          </Link>
                        </h2>
                      )}
                      <p>
                        {conversation.ten_mon_hoc} · {conversation.messageCount}{" "}
                        tin nhắn
                      </p>
                      <p>
                        Cập nhật{" "}
                        <time dateTime={conversation.ngay_cap_nhat}>
                          {new Date(conversation.ngay_cap_nhat).toLocaleString(
                            "vi-VN",
                          )}
                        </time>
                      </p>
                    </div>
                    <div className="actions">
                      {!isEditing && (
                        <Button
                          onClick={() => {
                            setEditingId(conversation.ma_hoi_thoai);
                            setEditingTitle(conversation.tieu_de || "");
                            setNotice("");
                          }}
                        >
                          <Pencil size={15} /> Đổi tên
                        </Button>
                      )}
                      <Link
                        to={`/app/courses/${conversation.ma_mon_hoc}?conversation=${conversation.ma_hoi_thoai}`}
                      >
                        Tiếp tục hỏi
                      </Link>
                      <DeleteConversationDialog
                        conversation={conversation}
                        onDeleted={() => setNotice("Đã xóa hội thoại.")}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <nav className="pagination" aria-label="Phân trang lịch sử">
            <button
              disabled={page <= 1}
              onClick={() =>
                setParams({
                  ...Object.fromEntries(params),
                  page: String(page - 1),
                })
              }
            >
              Trang trước
            </button>
            <span>
              Trang {page} · {history.data.meta.total} hội thoại
            </span>
            <button
              disabled={page * 20 >= history.data.meta.total}
              onClick={() =>
                setParams({
                  ...Object.fromEntries(params),
                  page: String(page + 1),
                })
              }
            >
              Trang sau
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
