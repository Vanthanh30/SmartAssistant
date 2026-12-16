import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChatPanel } from "../chat/ChatPanel.jsx";
import { calendarWrite } from "./api.js";
import { Button } from "../../components/ui/Button.jsx";
import { api } from "../../lib/api.js";
export function SessionChat({
  session,
  lesson,
  auth,
  readingPage = null,
  externalQuestion = null,
  onExternalQuestionHandled,
  onClose,
}) {
  const client = useQueryClient(),
    key = ["session-conversation", auth.user.ma_nguoi_dung, session.ma_buoi_hoc];
  const getConversation = async (newConversation = false) => {
    try {
      return await calendarWrite(
        `/lich-hoc/${session.ma_buoi_hoc}/hoi-thoai`,
        { newConversation },
        auth.csrfToken,
      );
    } catch (error) {
      if (error.status === 404) {
        await api(`/lich-hoc/${session.ma_buoi_hoc}`);
        throw new Error(
          "Backend chưa nạp API hỏi đáp buổi học. Khởi động lại BE đang chạy để bật tính năng này.",
          { cause: error },
        );
      }
      throw error;
    }
  };
  const conversation = useQuery({
    queryKey: key,
    queryFn: () => getConversation(),
    retry: false,
    staleTime: Infinity,
  });
  const fresh = useMutation({
    mutationFn: () => getConversation(true),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  const documents = [...new Set(lesson.resources.map((r) => r.ma_tai_lieu))];
  return (
    <aside
      className="session-chat"
      id="session-chat"
      aria-label="Trợ lý trong buổi học"
    >
      <header className="session-panel-heading">
        <h2>Hỏi trợ lý</h2>
        <Button onClick={onClose}>Đóng khung hỏi đáp</Button>
      </header>
      <p className="hint">
        Câu trả lời dựa trên tài liệu và phạm vi trang của buổi học này.
      </p>
      <details>
        <summary>Nguồn hỏi đáp · {documents.length} tài liệu</summary>
        <ul>
          {lesson.resources.map((r, i) => (
            <li key={i}>
              {r.ten_tai_lieu} · trang {r.trang_bat_dau}
              {r.trang_ket_thuc === r.trang_bat_dau ? "" : `–${r.trang_ket_thuc}`}
            </li>
          ))}
        </ul>
      </details>
      {conversation.isPending ? (
        <p role="status">Đang mở hội thoại của buổi…</p>
      ) : conversation.isError ? (
        <div role="alert">
          <p>{conversation.error.message}</p>
          <Button onClick={() => conversation.refetch()}>Thử mở lại</Button>
        </div>
      ) : fresh.isPending ? (
        <p role="status">Đang mở hội thoại mới…</p>
      ) : (
        <ChatPanel
          key={conversation.data.ma_hoi_thoai}
          ma_mon_hoc={session.ma_mon_hoc}
          so_tai_lieu_san_sang={documents.length}
          danh_sach_ma_tai_lieu={documents}
          ma_buoi_hoc={session.ma_buoi_hoc}
          fixedConversationId={conversation.data.ma_hoi_thoai}
          readingPage={readingPage}
          externalQuestion={externalQuestion}
          onExternalQuestionHandled={onExternalQuestionHandled}
          onNewConversation={() => fresh.mutate()}
        />
      )}
      {fresh.isError && <p role="alert">{fresh.error.message}</p>}
    </aside>
  );
}
