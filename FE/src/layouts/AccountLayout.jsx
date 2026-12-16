import { StudyReminderBell } from "../features/studyCalendar/StudyReminderBell.jsx";
import { clearCalendarStorage } from "../features/studyCalendar/storage.js";
import { useState, useEffect, useRef } from "react";
import {
  CalendarDays,
  LayoutDashboard,
  BookOpen,
  History,
  UserRound,
  Users,
  Files,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { Brand } from "../components/Brand.jsx";
import { Avatar } from "../features/profile/Avatar.jsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  NavLink,
  Outlet,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { logout } from "../features/auth/api.js";
import { sessionKey, useAuth } from "../features/auth/useAuth.js";

export function AccountLayout({ role }) {
  const { data } = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("studyassistant.sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 850px)").matches,
  );
  const sidebar = useRef(null);
  const menuTrigger = useRef(null);
  const accountMenuRef = useRef(null);
  const compactSidebar = collapsed && !isMobile;

  useEffect(() => {
    try {
      localStorage.setItem("studyassistant.sidebar-collapsed", String(collapsed));
    } catch {
      // Navigation still works when browser storage is unavailable.
    }
  }, [collapsed]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 850px)");
    const update = (event) => setIsMobile(event.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onOutside = (e) => {
      if (!accountMenuRef.current?.contains(e.target)) {
        setAccountMenuOpen(false);
      }
    };
    const onEscape = (e) => {
      if (e.key === "Escape") setAccountMenuOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    // Keep the post-navigation reset to preserve the existing layout lifecycle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAccountMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen || !isMobile) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = menuTrigger.current;
    document.body.style.overflow = "hidden";
    const controls = () =>
      [
        ...sidebar.current.querySelectorAll("a[href],button:not(:disabled)"),
      ].filter((element) => element.getClientRects().length);
    controls()[0]?.focus();
    const keyboard = (event) => {
      if (event.key === "Escape") setMobileOpen(false);
      if (event.key !== "Tab") return;
      const elements = controls();
      const first = elements[0];
      const last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keyboard);
      trigger?.focus();
    };
  }, [mobileOpen, isMobile]);

  const items =
    role === "admin"
      ? [
          { to: "/admin/dashboard", label: "Tổng quan", icon: LayoutDashboard },
          { to: "/admin/users", label: "Người dùng", icon: Users },
          { to: "/admin/documents", label: "Tài liệu hệ thống", icon: Files },
        ]
      : [
          {
            to: "/app/overview",
            label: "Tổng quan học tập",
            icon: LayoutDashboard,
          },
          { to: "/app/courses", label: "Môn học của tôi", icon: BookOpen },
          { to: "/app/study-calendar", label: "Lịch học", icon: CalendarDays },
          { to: "/app/history", label: "Lịch sử hỏi đáp", icon: History },
          { to: "/app/profile", label: "Hồ sơ cá nhân", icon: UserRound },
        ];

  const current = items.find((item) => pathname.startsWith(item.to));
  const title = pathname.startsWith("/app/learning/")
    ? "Quiz & flashcard"
    : (current?.label ?? "Không gian học tập");
  const detail = current && pathname !== current.to;

  let detailLabel = "Chi tiết";
  if (detail && data?.user?.ma_nguoi_dung) {
    const courseMatch = pathname.match(/^\/app\/courses\/([^/]+)/);
    const sessionMatch = pathname.match(
      /^\/app\/study-calendar\/sessions\/([^/]+)/,
    );
    const historyMatch = pathname.match(/^\/app\/history\/([^/]+)/);
    if (courseMatch) {
      const cached = client.getQueryData([
        "courses",
        "detail",
        data.user.ma_nguoi_dung,
        courseMatch[1],
      ]);
      detailLabel = cached?.name || "Không gian môn học";
    } else if (sessionMatch) {
      const cached = client.getQueryData([
        "study-session",
        data.user.ma_nguoi_dung,
        sessionMatch[1],
      ]);
      detailLabel = cached?.title || "Buổi học";
    } else if (historyMatch) {
      detailLabel = "Nội dung hội thoại";
    }
  } else if (pathname.startsWith("/app/learning/") && data?.user?.ma_nguoi_dung) {
    const setMatch = pathname.match(/^\/app\/learning\/([^/]+)/);
    if (setMatch) {
      const cached = client.getQueryData([
        "learning",
        "set",
        data.user.ma_nguoi_dung,
        setMatch[1],
      ]);
      if (cached?.title) detailLabel = cached.title;
    }
  }

  const mutation = useMutation({
    mutationFn: () => logout(data.csrfToken),
    onSuccess: async () => {
      clearCalendarStorage(data.user.ma_nguoi_dung);
      await client.cancelQueries();
      client.setQueryData(sessionKey, null);
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      navigate(role === "admin" ? "/admin/login" : "/login", { replace: true });
    },
  });
  const signOut = () => {
    if (!mutation.isPending) mutation.mutate();
  };

  return (
    <div className={`account ${compactSidebar ? "sidebar-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Đến nội dung chính
      </a>
      {mobileOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Đóng điều hướng"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        ref={sidebar}
        id="account-sidebar"
        className={`sidebar ${mobileOpen ? "mobile-open" : ""}`}
        aria-label="Thanh điều hướng"
        inert={isMobile && !mobileOpen}
      >
        <div className="sidebar-brand">
          <Brand
            to={role === "admin" ? "/admin/dashboard" : "/app/overview"}
            compact={compactSidebar}
          />
          <button
            className="icon-button mobile-close"
            aria-label="Đóng điều hướng"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar"}
          title={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
          aria-controls="account-navigation"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          {!collapsed && <span>Thu gọn</span>}
        </button>
        <p className="nav-caption">
          {role === "admin" ? "QUẢN TRỊ HỆ THỐNG" : "KHÔNG GIAN CỦA BẠN"}
        </p>
        <nav
          id="account-navigation"
          aria-label={
            role === "admin" ? "Điều hướng quản trị" : "Điều hướng học sinh"
          }
        >
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              title={compactSidebar ? item.label : undefined}
              aria-label={item.label}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
            >
              <item.icon size={20} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!compactSidebar && role === "student" && (
            <div className="sidebar-note">
              <BookOpen size={20} aria-hidden="true" />
              <strong>Học từ nguồn của bạn</strong>
              <p>PDF, hỏi đáp, quiz và flashcard trong từng môn học.</p>
            </div>
          )}
          <button
            className="nav-item logout-button"
            disabled={mutation.isPending}
            onClick={signOut}
            title={compactSidebar ? "Đăng xuất" : undefined}
            aria-label="Đăng xuất"
          >
            <LogOut size={20} aria-hidden="true" />
            <span>
              {mutation.isPending
                ? "Đang đăng xuất…"
                : data?.logoutScope === "all"
                  ? "Đăng xuất mọi thiết bị"
                  : "Đăng xuất"}
            </span>
          </button>
        </div>
      </aside>
      <div className="account-body">
        <header className="app-header">
          <button
            ref={menuTrigger}
            className="icon-button mobile-menu"
            aria-label="Mở điều hướng"
            aria-controls="account-sidebar"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div className="mobile-header-brand">
            <Brand
              to={role === "admin" ? "/admin/dashboard" : "/app/overview"}
              compact
            />
          </div>
          <div className="header-context">
            <nav className="breadcrumbs" aria-label="Đường dẫn">
              <span>{role === "admin" ? "Quản trị" : "Không gian học tập"}</span>
              <ChevronRight size={14} aria-hidden="true" />
              {detail ? (
                <>
                  <Link to={current.to}>{title}</Link>
                  <ChevronRight size={14} aria-hidden="true" />
                  <span className="breadcrumb-leaf">{detailLabel}</span>
                </>
              ) : (
                <span aria-current="page">{title}</span>
              )}
            </nav>
            <strong className="header-page-title">
              {detail ? detailLabel : title}
            </strong>
          </div>
          {role === "student" && data?.user && (
            <StudyReminderBell key={data.user.ma_nguoi_dung} auth={data} />
          )}
          {data?.user && (
            <details
              ref={accountMenuRef}
              className="account-menu"
              open={accountMenuOpen}
              onToggle={(e) => setAccountMenuOpen(e.currentTarget.open)}
            >
              <summary>
                <span className="header-avatar">
                  {role === "student" ? (
                    <Avatar user={data.user} />
                  ) : (
                    <span className="avatar avatar-fallback">
                      {[...data.user.ho_ten][0]}
                    </span>
                  )}
                </span>
                <span className="account-identity">
                  <strong>{data.user.ho_ten}</strong>
                  <small>
                    {role === "admin" ? "Quản trị viên" : "Học sinh"}
                  </small>
                </span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <div className="account-dropdown">
                <p>{data.user.email}</p>
                {role === "student" && (
                  <Link
                    to="/app/profile"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    <UserRound size={16} />
                    Hồ sơ cá nhân
                  </Link>
                )}
                <button disabled={mutation.isPending} onClick={signOut}>
                  <LogOut size={16} />
                  {mutation.isPending
                    ? "Đang đăng xuất…"
                    : data?.logoutScope === "all"
                      ? "Đăng xuất mọi thiết bị"
                      : "Đăng xuất"}
                </button>
              </div>
            </details>
          )}
        </header>
        <main id="main-content" tabIndex={-1}>
          {mutation.isError && (
            <p role="alert" className="field-error">
              {mutation.error.message}
            </p>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
