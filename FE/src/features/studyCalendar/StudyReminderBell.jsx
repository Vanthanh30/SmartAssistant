import "./notifications.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Bell,
  BellRing,
  BookOpen,
  CalendarClock,
  CheckCheck,
  Clock,
  Settings,
  X,
} from "lucide-react";
import { Button } from "../../components/ui/Button.jsx";
import { useStudyReminders } from "./useStudyReminders.js";
import { friendlySessionTime, relativeTime } from "./format.js";
import {
  notificationDestination,
  notificationLabel,
} from "./notificationModel.js";
import {
  currentPush,
  enablePush,
  disablePush,
  pushSupported,
} from "./browserPush.js";

function KindBadge({ kind }) {
  if (kind === 'start') {
    return (
      <span className="notification-avatar-badge is-start" aria-hidden="true">
        <BellRing size={11} />
      </span>
    );
  }
  if (kind === "before") {
    return (
      <span className="notification-avatar-badge is-before" aria-hidden="true">
        <Clock size={11} />
      </span>
    );
  }
  if (kind === "missed") {
    return (
      <span className="notification-avatar-badge is-missed" aria-hidden="true">
        <AlertCircle size={11} />
      </span>
    );
  }
  if (kind === "cancelled") {
    return (
      <span
        className="notification-avatar-badge is-cancelled"
        aria-hidden="true"
      >
        <X size={11} />
      </span>
    );
  }
  return (
    <span className="notification-avatar-badge is-moved" aria-hidden="true">
      <CalendarClock size={11} />
    </span>
  );
}

function NotificationMessage({ row }) {
  const title = row.tieu_de || row.session.tieu_de;
  const sessionWhen = friendlySessionTime(row.session.bat_dau_luc);
  if (row.kind === "before") {
    return (
      <p className="notification-text">
        Sắp bắt đầu lúc <strong>{sessionWhen}</strong>:{" "}
        <strong>{title}</strong>
      </p>
    );
  }
  if (row.kind === 'start') {
    return (
      <p className="notification-text">
        Đã đến giờ học <strong>{title}</strong> ({sessionWhen}) — bấm để vào học
        ngay.
      </p>
    );
  }
  if (row.kind === "missed") {
    return (
      <p className="notification-text">
        Bạn chưa hoàn thành buổi <strong>{title}</strong> ({sessionWhen}) — bấm
        để học bù hoặc dời lịch.
      </p>
    );
  }
  if (row.kind === "cancelled") {
    return (
      <p className="notification-text">
        Buổi học <strong>{title}</strong> ({sessionWhen}) đã được hủy.
      </p>
    );
  }
  return (
    <p className="notification-text">
      Lịch học <strong>{title}</strong> đã chuyển sang{" "}
      <strong>{sessionWhen}</strong>.
    </p>
  );
}

// Collapse redundant rows of the exact same study session so only its latest status is shown.
function deduplicateBySession(rows, isUnreadFn) {
  const bySession = new Map();
  for (const row of rows) {
    const sid = row.session?.ma_buoi_hoc ? String(row.session.ma_buoi_hoc) : row.id;
    const existing = bySession.get(sid);
    if (!existing) {
      bySession.set(sid, {
        ...row,
        hasAnyUnread: isUnreadFn(row),
      });
    } else if (isUnreadFn(row)) {
      existing.hasAnyUnread = true;
    }
  }
  return [...bySession.values()];
}

export function StudyReminderBell({ auth }) {
  const [open, setOpen] = useState(false),
    [onlyUnread, setOnlyUnread] = useState(false),
    [settingsOpen, setSettingsOpen] = useState(false),
    [recentUnreadIds, setRecentUnreadIds] = useState(() => new Set());
  const [permission, setPermission] = useState(() =>
    "Notification" in window ? Notification.permission : "unsupported",
  );
  const [pushEnabled, setPushEnabled] = useState(false),
    [pushBusy, setPushBusy] = useState(false),
    [pushError, setPushError] = useState("");
  const root = useRef(null),
    trigger = useRef(null);
  const { inbox, mark, toasts, dismiss } = useStudyReminders(auth);
  const unread = inbox.data?.pages[0]?.unreadCount || 0;
  const rawRows = [
    ...new Map(
      (inbox.data?.pages.flatMap((p) => p.notifications) || []).map((n) => [
        n.id,
        n,
      ]),
    ).values(),
  ];

  const toggleOpen = () => {
    if (!open) {
      const currentUnread = new Set(
        rawRows.filter((r) => !r.read).map((r) => r.id),
      );
      setRecentUnreadIds(currentUnread);
      setSettingsOpen(false);
    }
    setOpen((v) => !v);
  };

  const markReadOnOpen = useEffectEvent(() => {
    if (unread > 0 && !mark.isPending) {
      mark.mutate(null);
    }
  });

  useEffect(() => {
    if (!open) return;
    markReadOnOpen();
    void currentPush()
      .then((s) => {
        setPushEnabled(Boolean(s));
        setPermission(
          "Notification" in window ? Notification.permission : "unsupported",
        );
      })
      .catch(() => {});
    const outside = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const isRawUnread = (row) => !row.read || recentUnreadIds.has(row.id);
  const rows = deduplicateBySession(rawRows, isRawUnread);

  const visit = (row) => {
    if (!row.read) mark.mutate(row.id);
    const sid = row.session?.ma_buoi_hoc ? String(row.session.ma_buoi_hoc) : null;
    setRecentUnreadIds((prev) => {
      const next = new Set(prev);
      next.delete(row.id);
      if (sid) {
        for (const r of rawRows) {
          if (String(r.session?.ma_buoi_hoc) === sid) next.delete(r.id);
        }
      }
      return next;
    });
    setOpen(false);
    dismiss(row.id);
  };

  const markAllReadNow = () => {
    setRecentUnreadIds(new Set());
    if (unread > 0 && !mark.isPending) {
      mark.mutate(null);
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    setPushError("");
    try {
      if (pushEnabled) {
        await disablePush(auth.csrfToken);
        setPushEnabled(false);
      } else {
        await enablePush(auth.csrfToken);
        setPushEnabled(true);
      }
    } catch (error) {
      setPushError(error.message);
    } finally {
      setPushEnabled(Boolean(await currentPush().catch(() => null)));
      setPermission(
        "Notification" in window ? Notification.permission : "unsupported",
      );
      setPushBusy(false);
    }
  };

  const filteredRows = rows.filter((n) => !onlyUnread || n.hasAnyUnread);
  const freshItems = filteredRows.filter((n) => n.hasAnyUnread);
  const earlierItems = filteredRows.filter((n) => !n.hasAnyUnread);
  const hasVisualUnread = rows.some((n) => n.hasAnyUnread);

  const renderItem = (row) => {
    const unreadState = row.hasAnyUnread;
    const ten_mon_hoc = row.session?.ten_mon_hoc;
    return (
      <Link
        key={row.id}
        to={notificationDestination(row)}
        className={`notification-row ${unreadState ? "is-unread" : ""}`}
        onClick={() => visit(row)}
      >
        <div className={`notification-avatar is-${row.kind || "moved"}`}>
          <BookOpen size={20} />
          <KindBadge kind={row.kind} />
        </div>
        <div className="notification-content">
          {ten_mon_hoc && (
            <span className="notification-course">{ten_mon_hoc}</span>
          )}
          <NotificationMessage row={row} />
          <span className="notification-meta">{relativeTime(row.dueAt)}</span>
        </div>
        <span
          className="notification-dot"
          aria-label={unreadState ? "Chưa đọc" : "Đã đọc"}
        />
      </Link>
    );
  };

  return (
    <div className="study-reminder-bell" ref={root}>
      <button
        ref={trigger}
        type="button"
        className={`icon-button notification-trigger ${open ? "is-open" : ""}`}
        onClick={toggleOpen}
        aria-label={`Thông báo, ${unread} chưa đọc`}
        aria-expanded={open}
        aria-controls="study-notification-panel"
      >
        <Bell size={21} />
        {unread > 0 && (
          <span className="notification-count">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <section
          className="notification-panel"
          id="study-notification-panel"
          aria-label="Thông báo học tập"
        >
          <header className="notification-header">
            <div className="notification-header-top">
              <h2>Thông báo</h2>
              <div className="notification-header-actions">
                <button
                  type="button"
                  className="notification-icon-action"
                  title="Đánh dấu đã đọc tất cả"
                  aria-label="Đánh dấu đã đọc tất cả"
                  disabled={(!hasVisualUnread && !unread) || mark.isPending}
                  onClick={markAllReadNow}
                >
                  <CheckCheck size={17} />
                </button>
                <button
                  type="button"
                  className={`notification-icon-action ${settingsOpen ? "is-active" : ""}`}
                  title="Cài đặt nhắc học"
                  aria-label="Cài đặt nhắc học"
                  aria-expanded={settingsOpen}
                  onClick={() => setSettingsOpen((v) => !v)}
                >
                  <Settings size={17} />
                </button>
              </div>
            </div>
            <div className="notification-tabs" role="tablist">
              <button
                type="button"
                aria-pressed={!onlyUnread}
                onClick={() => setOnlyUnread(false)}
              >
                Tất cả
              </button>
              <button
                type="button"
                aria-pressed={onlyUnread}
                onClick={() => setOnlyUnread(true)}
              >
                Chưa đọc
              </button>
            </div>
          </header>

          {settingsOpen && (
            <div className="notification-settings">
              {pushSupported() && permission !== "denied" ? (
                <div className="notification-switch-card">
                  <div className="notification-switch-copy">
                    <strong>Nhắc giờ học trên máy tính</strong>
                    <span>
                      Nhận thông báo khi sắp đến giờ học, kể cả khi đã đóng
                      trang web.
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pushEnabled}
                    aria-label="Nhắc giờ học trên máy tính"
                    className={`notification-switch ${pushEnabled ? "is-on" : ""}`}
                    disabled={pushBusy}
                    onClick={togglePush}
                  >
                    <span className="notification-switch-thumb" />
                  </button>
                </div>
              ) : permission === "denied" ? (
                <p className="notification-settings-hint">
                  Trình duyệt đang chặn thông báo. Hãy bấm biểu tượng ổ khóa
                  trên thanh địa chỉ và chọn <strong>Cho phép</strong> để nhận
                  nhắc giờ học.
                </p>
              ) : (
                <p className="notification-settings-hint">
                  Trình duyệt hiện tại chưa hỗ trợ thông báo nền khi đóng tab.
                </p>
              )}
              {pushError && (
                <p className="notification-settings-error" role="alert">
                  {pushError}
                </p>
              )}
            </div>
          )}

          <div className="notification-list" aria-live="polite">
            <div className="notification-section-bar">
              <strong>{freshItems.length > 0 ? "Mới" : "Trước đó"}</strong>
              <Link
                to="/app/study-calendar"
                className="notification-see-all"
                onClick={() => setOpen(false)}
              >
                Xem lịch học
              </Link>
            </div>

            {inbox.isPending ? (
              <p className="notification-empty" role="status">
                Đang tải thông báo…
              </p>
            ) : inbox.isError ? (
              <div className="notification-empty" role="alert">
                <p>Chưa tải được thông báo.</p>
                <Button onClick={() => inbox.refetch()}>Thử lại</Button>
              </div>
            ) : !filteredRows.length ? (
              <div className="notification-empty">
                <Bell size={28} />
                <strong>
                  {onlyUnread
                    ? "Không có thông báo chưa đọc"
                    : "Chưa có thông báo"}
                </strong>
                <p>Nhắc học và thay đổi lịch sẽ xuất hiện tại đây.</p>
              </div>
            ) : (
              <>
                {freshItems.map(renderItem)}
                {freshItems.length > 0 && earlierItems.length > 0 && (
                  <div className="notification-section-bar is-sub">
                    <strong>Trước đó</strong>
                  </div>
                )}
                {earlierItems.map(renderItem)}
              </>
            )}

            {inbox.hasNextPage && (
              <div className="notification-more">
                <Button
                  disabled={inbox.isFetchingNextPage}
                  onClick={() => inbox.fetchNextPage()}
                >
                  {inbox.isFetchingNextPage
                    ? "Đang tải thêm…"
                    : "Xem thông báo trước đó"}
                </Button>
              </div>
            )}
          </div>

          {mark.isError && (
            <p className="field-error notification-error" role="alert">
              Chưa lưu được trạng thái đọc. Vui lòng thử lại.
            </p>
          )}
        </section>
      )}
      <div className="study-reminder-toasts" aria-live="polite">
        {toasts.map((row) => (
          <div className="study-reminder-toast" key={row.id}>
            <strong>{notificationLabel(row.kind)}</strong>
            <p>{row.session.tieu_de}</p>
            <div className="actions">
              <Link
                to={notificationDestination(row)}
                onClick={() => visit(row)}
              >
                {row.kind === "missed" ? "Xem buổi học" : "Học ngay"}
              </Link>
              <Button onClick={() => dismiss(row.id)}>Đóng</Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
