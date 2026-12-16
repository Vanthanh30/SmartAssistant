import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DateTime } from "luxon";
import { Link } from "react-router-dom";
import {
  Clock3,
  BookOpen,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  X,
  ChevronDown,
  ExternalLink,
  Trash2,
} from "lucide-react";
import { useAuth } from "../auth/useAuth.js";
import { api } from "../../lib/api.js";
import { Modal } from "../../components/Modal.jsx";
import { Button } from "../../components/ui/Button.jsx";
import { TimeWindows } from "./TimeWindows.jsx";
import { initialMakeupPlan, movePlanToDate } from "./makeupSchedule.js";
import { sessionStudyPath } from "./sessionStudyModel.js";
import { sessionPreviewModel } from "./sessionPreviewModel.js";
import { ZONE, when, localNow } from "./dates.js";
import { calendarWrite, toSession } from "./api.js";
import { deleteStudySession } from "./deleteStudySession.js";
import { sessionAppearance } from "./sessionAppearance.js";

export function SessionDetails({
  session,
  csrfToken,
  draftPlan,
  onClose,
  onSaved,
  onEdit,
  now,
}) {
  const { data: auth } = useAuth(),
    supportsCourseBasedScheduling = auth?.schemaVersion === 16;
  const model = sessionPreviewModel(session);
  const appearance = sessionAppearance(session, now);
  const client = useQueryClient();
  const [moving, setMoving] = useState(false),
    [googleOpen, setGoogleOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmMissed, setConfirmMissed] = useState(false);
  const [constraints, setConstraints] = useState(() => initialMakeupPlan(session, draftPlan, now));
  const [suggestions, setSuggestions] = useState(null);
  const movePanel = useRef(null);
  useEffect(() => {
    if (!moving) return;
    movePanel.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    movePanel.current?.querySelector('input[type="date"]')?.focus({ preventScroll: true });
  }, [moving]);
  const saved = () => {
    onSaved();
    onClose();
  };
  const action = useMutation({
    mutationFn: ({ path, body }) =>
      calendarWrite(
        `/lich-hoc/${session.ma_buoi_hoc}/${path}`,
        body || { version: session.version },
        csrfToken,
      ),
    onSuccess: saved,
  });
  const remove = useMutation({
    mutationFn: () =>
      deleteStudySession(
        session.ma_buoi_hoc,
        session.version,
        (path, body, method) => calendarWrite(path, body, csrfToken, method),
        api,
      ),
    onSuccess: () => {
      client.setQueriesData(
        { queryKey: ["study-calendar", auth.user.ma_nguoi_dung] },
        (data) =>
          Array.isArray(data?.sessions)
            ? {
                ...data,
                sessions: data.sessions.filter((s) => s.ma_buoi_hoc !== session.ma_buoi_hoc),
              }
            : data,
      );
      saved();
    },
  });
  const move = useMutation({
    mutationFn: () =>
      calendarWrite(
        `/lich-hoc/${session.ma_buoi_hoc}/goi-y-doi-gio`,
        {
          constraints,
          duration: Math.max(
            1,
            Math.round(
              (new Date(session.ket_thuc_luc) - new Date(session.bat_dau_luc)) / 60000,
            ),
          ),
        },
        csrfToken,
      ),
    onSuccess: setSuggestions,
  });
  const apply = useMutation({
    mutationFn: (slot) =>
      calendarWrite(
        `/lich-hoc/${session.ma_buoi_hoc}`,
        {
          version: slot.version ?? suggestions?.version ?? session.version,
          session: { ...toSession(session), bat_dau_luc: slot.bat_dau_luc, ket_thuc_luc: slot.ket_thuc_luc },
        },
        csrfToken,
        "PATCH",
      ),
    onSuccess: (updated) => {
      onSaved(updated);
      onClose();
    },
  });
  const openGoogle = useMutation({
    mutationFn: () =>
      calendarWrite(`/lich-hoc/${session.ma_buoi_hoc}/mo-google`, {}, csrfToken),
    onSuccess: (data) => {
      const url = new URL(data.url);
      if (
        url.protocol === "https:" &&
        ((url.hostname === "calendar.google.com" &&
          /^\/calendar(?:\/|$)/.test(url.pathname)) ||
          (url.hostname === "www.google.com" &&
            /^\/calendar\/(?:event|render)(?:\/|$)/.test(url.pathname)))
      )
        window.location.assign(url.href);
    },
  });
  const google = useQuery({
    queryKey: ["study-calendar", "google-for-session", session.ma_buoi_hoc],
    enabled: googleOpen,
    queryFn: ({ signal }) => api("/ket-noi/google", { signal }),
    retry: false,
  });
  const sync = useMutation({
    mutationFn: () =>
      supportsCourseBasedScheduling
        ? calendarWrite(
            `/lich-hoc/${session.ma_buoi_hoc}/thu-dong-bo`,
            { version: session.version, intent: "sync" },
            csrfToken,
          )
        : calendarWrite(
            `/lich-hoc/${session.ma_buoi_hoc}`,
            {
              version: session.version,
              session: { ...toSession(session), googleSync: true },
            },
            csrfToken,
            "PATCH",
          ),
    onSuccess: saved,
  });
  const busy =
    remove.isPending ||
    action.isPending ||
    apply.isPending ||
    sync.isPending ||
    move.isPending ||
    openGoogle.isPending;
  const error =
    remove.error ||
    sync.error ||
    action.error ||
    move.error ||
    apply.error ||
    openGoogle.error;
  const from = DateTime.fromISO(session.bat_dau_luc, { zone: ZONE }).setLocale("vi");
  const to = DateTime.fromISO(session.ket_thuc_luc, { zone: ZONE });
  const synced = session.syncStatus === "synced";
  return (
    <Modal
      open
      className="session-preview-modal"
      title={session.tieu_de}
      description="Thông tin buổi học"
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <Button
        className="session-preview-close"
        aria-label="Đóng chi tiết buổi học"
        disabled={busy}
        onClick={onClose}
      >
        <X size={19} />
      </Button>
      <div className="session-preview-badges">
        <span className={`session-state ${appearance.state}`}>
          {session.trang_thai === "completed" && <CheckCircle2 size={14} />}
          {appearance.label}
        </span>
        {synced && (
          <span className="session-google-badge">Đã đồng bộ Google</span>
        )}
      </div>
      {appearance.state === "overdue" && (
        <section className="session-recovery-panel">
          <h3>Buổi này đã qua giờ và chưa được xác nhận</h3>
          <p>Nếu đã học, hãy xác nhận để ngừng nhắc quá hạn. Tiến độ hoàn thành vẫn cần Quiz đạt tối thiểu {session.completionThreshold || 70}%.</p>
          <div className="actions">
            <Button disabled={busy} onClick={() => action.mutate({ path: "xac-nhan-da-hoc" })}>Tôi đã học</Button>
            <Button disabled={busy} variant="primary" onClick={() => setMoving(true)}>Sắp xếp học bù</Button>
            <Button disabled={busy} onClick={() => setConfirmMissed((v) => !v)}>Bỏ qua buổi này</Button>
          </div>
          {confirmMissed && <div>
            <p>Ghi nhận buổi đã bỏ lỡ và giữ lịch sử. Nội dung này chưa được tính hoàn thành; bạn có thể lên một buổi bổ sung sau.</p>
            <Button disabled={busy} onClick={() => action.mutate({ path: "bo-qua" })}>Xác nhận bỏ lỡ</Button>
            <Button disabled={busy} onClick={() => setConfirmMissed(false)}>Quay lại</Button>
          </div>}
        </section>
      )}
      {appearance.state === "awaiting_quiz" && <p className="session-notice">Bạn đã xác nhận đã học. Vào buổi học để làm Quiz đạt tối thiểu {session.completionThreshold || 70}% rồi đánh dấu hoàn thành.</p>}
      {appearance.state === "missed" && <p className="hint">Buổi đã bỏ lỡ được giữ trong lịch sử và không được tính hoàn thành.</p>}
      <div className="session-preview-time">
        <Clock3 size={20} />
        <div>
          <strong>{from.toFormat("cccc, dd/LL/yyyy")}</strong>
          <span>
            {from.toFormat("HH:mm")} – {to.toFormat("HH:mm")} ·{" "}
            {Math.round(to.diff(from, "minutes").minutes)} phút
          </span>
        </div>
      </div>
      {session.movedAt && session.trang_thai === "planned" && (
        <p className="hint">
          Đã dời lịch
          {session.moveHistory?.at(-1)?.from?.bat_dau_luc
            ? ` từ ${when(session.moveHistory.at(-1).from.bat_dau_luc)}`
            : ""}
          .
        </p>
      )}
      {session.moveHistory?.length > 0 && <details className="session-move-history">
        <summary>Lịch sử dời buổi ({session.moveHistory.length})</summary>
        <ul>{session.moveHistory.map((entry, index) => <li key={index}>
          {when(entry.from.bat_dau_luc)} → {when(entry.to.bat_dau_luc)}{entry.reason === "makeup" ? " · Học bù buổi quá hạn" : ""}
        </li>)}</ul>
      </details>}
      <section className="session-preview-content">
        <h3>Học gì trong buổi này?</h3>
        {session.lesson?.topics?.length > 0 && (
          <div className="session-preview-topics">
            <small className="hint">
              Các phần / chủ đề trong buổi ({session.lesson.topics.length}):
            </small>
            <ul>
              {session.lesson.topics.map((topic, i) => (
                <li key={i}>
                  <strong>{topic.title}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
        {model.objectives.length ? (
          <ul>
            {model.objectives.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        ) : (
          <p>
            {model.noi_dung_can_hoc ||
              "Đọc tài liệu và luyện tập theo phạm vi đã lên lịch."}
          </p>
        )}
        {model.resources.length > 0 && (
          <div className="session-preview-sources">
            {model.resources.map((r, i) => (
              <p key={i}>
                <BookOpen size={16} />
                <span>
                  {r.ten_tai_lieu}
                  <small>
                    Trang{" "}
                    {r.ranges
                      ? r.ranges
                          .map(([from, to]) =>
                            from === to ? from : `${from}–${to}`,
                          )
                          .join(", ")
                      : `${r.trang_bat_dau}–${r.trang_ket_thuc}`}
                  </small>
                </span>
              </p>
            ))}
            {model.extraResources > 0 && (
              <small>
                Và {model.extraResources} phần tài liệu khác trong buổi học.
              </small>
            )}
          </div>
        )}
      </section>
      <div className="session-preview-primary">
        {model.canStudy && (
          <Link
            className="button-link session-study-link"
            to={sessionStudyPath(session.ma_buoi_hoc)}
            onClick={onClose}
          >
            Học ngay <ArrowRight size={17} />
          </Link>
        )}
        {model.canEdit && (
          <Button disabled={busy} onClick={() => setMoving((v) => !v)}>
            <CalendarClock size={17} />
            {moving ? "Đóng phần dời lịch" : "Dời lịch"}
          </Button>
        )}
        <Button
          className="session-danger"
          disabled={busy}
          onClick={() => setConfirmDelete((v) => !v)}
        >
          <Trash2 size={16} />
          Xóa buổi học
        </Button>
      </div>
      {confirmDelete && (
        <section className="session-delete-panel">
          <h3>Xóa vĩnh viễn buổi học này?</h3>
          <p>
            Buổi học sẽ được gỡ khỏi lịch và thông báo.{" "}
            {session.googleSync
              ? "Sự kiện Google của buổi này cũng sẽ được gỡ. "
              : ""}
            PDF và các bộ quiz/flashcard đã lưu được giữ nguyên.
          </p>
          <div className="actions">
            <Button disabled={busy} onClick={() => setConfirmDelete(false)}>
              Giữ lại
            </Button>
            <Button
              className="session-danger"
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Đang xóa…" : "Xác nhận xóa buổi học"}
            </Button>
          </div>
        </section>
      )}
      {moving && (
        <section className="session-move-panel" ref={movePanel}>
          <h3>Chọn thời gian thay thế</h3>
          <p>
            Chọn giờ bạn rảnh. Lịch chỉ thay đổi sau khi bạn xác nhận một khung
            giờ.
          </p>
          <p className="hint">Giữ nguyên nội dung và thời lượng buổi học. Các buổi khác giữ lịch hiện tại; nếu buổi tiếp theo cần kiến thức buổi này, hãy kiểm tra thứ tự trước khi xác nhận.</p>
          <label>
            Ngày muốn chuyển
            <input
              type="date"
              min={localNow().toISODate()}
              value={constraints.studyFrom}
              disabled={busy}
              onChange={(e) => {
                if (e.target.value) {
                  setConstraints((v) => movePlanToDate(v, e.target.value));
                  setSuggestions(null);
                  move.reset();
                  apply.reset();
                }
              }}
            />
          </label>
          <TimeWindows
            title="Giờ có thể học"
            values={constraints.free}
            fixedDay={DateTime.fromISO(constraints.studyFrom, { zone: ZONE }).weekday}
            disabled={busy}
            onChange={(free) => {
              setConstraints((v) => ({ ...v, free }));
              setSuggestions(null);
            }}
          />
          <details>
            <summary>Giờ bận cần loại trừ</summary>
            <TimeWindows
              title="Giờ bận"
              values={constraints.busy}
              disabled={busy}
              onChange={(busy) => {
                setConstraints((v) => ({ ...v, busy }));
                setSuggestions(null);
              }}
            />
          </details>
          <Button
            disabled={busy || !constraints.free.length}
            onClick={() => move.mutate()}
          >
            {move.isPending ? "Đang tìm giờ…" : "Tìm giờ phù hợp"}
          </Button>
          {(move.error || apply.error) && (
            <p role="alert" className="field-error">
              {(move.error || apply.error).message}
              <Button onClick={() => { onSaved(); onClose(); }}>Tải lại lịch</Button>
            </p>
          )}
          {suggestions && !suggestions.slots.length && (
            <p role="status">Chưa có khung phù hợp. Bạn hãy thêm giờ rảnh.</p>
          )}
          {suggestions?.slots.map((slot) => (
            <div className="session-move-option" key={slot.requestId}>
              <span>
                {when(slot.bat_dau_luc)} –{" "}
                {DateTime.fromISO(slot.ket_thuc_luc, { zone: ZONE }).toFormat("HH:mm")}
              </span>
              <Button disabled={busy} onClick={() => apply.mutate(slot)}>
                Xác nhận dời
              </Button>
            </div>
          ))}
        </section>
      )}
      {model.canEdit && (
        <div className="session-preview-secondary">
          <details className="session-options">
            <summary>
              Thao tác khác <ChevronDown size={15} />
            </summary>
            <div>
              <Button disabled={busy} onClick={onEdit}>
                Sửa nội dung buổi
              </Button>
              <Button
                disabled={busy}
                onClick={() => action.mutate({ path: "hoan-thanh" })}
              >
                Đánh dấu hoàn thành
              </Button>
              <Button
                className="session-danger"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Hủy buổi học này? Bạn có thể gỡ sự kiện Google riêng trong phần Google Calendar.",
                    )
                  )
                    action.mutate({ path: "huy" });
                }}
              >
                Hủy buổi học
              </Button>
            </div>
          </details>
        </div>
      )}
      <section className="session-preview-google">
        <button
          type="button"
          aria-expanded={googleOpen}
          onClick={() => setGoogleOpen((v) => !v)}
        >
          <span>
            Google Calendar
            <small>
              {synced
                ? "Đã đồng bộ"
                : session.googleSync
                  ? "Có sự kiện cần kiểm tra"
                  : "Chưa đồng bộ"}
            </small>
          </span>
          <ChevronDown size={17} />
        </button>
        {googleOpen && (
          <div className="session-google-options">
            {model.canOpenGoogle && (
              <Button disabled={busy} onClick={() => openGoogle.mutate()}>
                Mở trên Google <ExternalLink size={15} />
              </Button>
            )}
            {google.isPending ? (
              <p>Đang kiểm tra kết nối…</p>
            ) : google.isError ? (
              <p role="alert">
                Chưa kiểm tra được kết nối.{" "}
                <Button onClick={() => google.refetch()}>Thử lại</Button>
              </p>
            ) : !google.data?.configured ||
              google.data?.trang_thai !== "connected" ? (
              <p>
                Kết nối Google để quản lý đồng bộ.{" "}
                <Link
                  to="/app/study-calendar#google-calendar"
                  onClick={onClose}
                >
                  Xem kết nối
                </Link>
              </p>
            ) : (
              <>
                {!synced && session.trang_thai !== "cancelled" && (
                  <Button disabled={busy} onClick={() => sync.mutate()}>
                    {model.needsSyncRetry
                      ? "Kiểm tra / thử đồng bộ lại"
                      : "Đồng bộ buổi này"}
                  </Button>
                )}
                {session.googleSync && !model.needsDeleteRetry && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Gỡ sự kiện khỏi Google và giữ buổi học trong ứng dụng?",
                        )
                      )
                        action.mutate({ path: "ngung-dong-bo" });
                    }}
                  >
                    Gỡ khỏi Google
                  </Button>
                )}
                {model.needsDeleteRetry && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      action.mutate({
                        path: "thu-dong-bo",
                        body: { version: session.version, intent: "delete" },
                      })
                    }
                  >
                    Tiếp tục gỡ sự kiện
                  </Button>
                )}
                {session.syncStatus === "error" && (
                  <details>
                    <summary>Sự kiện đã bị xóa trên Google?</summary>
                    <Button
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Kiểm tra và tạo lại chỉ khi sự kiện cũ đã bị xóa trên Google?",
                          )
                        )
                          action.mutate({
                            path: "thu-dong-bo",
                            body: {
                              version: session.version,
                              recreate: true,
                              intent: "sync",
                            },
                          });
                      }}
                    >
                      Kiểm tra và tạo lại sự kiện
                    </Button>
                  </details>
                )}
              </>
            )}
          </div>
        )}
      </section>
      {error && !(moving && (move.error || apply.error)) && (
        <p role="alert" className="field-error">
          {error.message}
          <Button
            onClick={() => {
              onSaved();
              onClose();
            }}
          >
            Tải lại lịch
          </Button>
        </p>
      )}
    </Modal>
  );
}
