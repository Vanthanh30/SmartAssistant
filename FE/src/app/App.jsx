import { lazy, Suspense } from "react";
const SessionStudyPage = lazy(() =>
  import("../features/studyCalendar/SessionClassroom.jsx").then((m) => ({
    default: m.SessionStudyPage,
  })),
);
const StudyCalendarPage = lazy(() =>
  import("../features/studyCalendar/CalendarHub.jsx").then((m) => ({
    default: m.StudyCalendarPage,
  })),
);
import { AdminDashboard } from "../features/admin/dashboard/AdminDashboard.jsx";
import { Routes, Route, Link } from "react-router-dom";
import { AuthForm } from "../features/auth/AuthForm.jsx";
import { RequireAuth } from "../features/auth/RequireAuth.jsx";
import { AccountLayout } from "../layouts/AccountLayout.jsx";
import { StatusPanel } from "../components/StatusPanel.jsx";
import { ProfilePage } from "../features/profile/ProfilePage.jsx";
import { CoursesPage } from "../features/courses/CoursesPage.jsx";
import { CoursePage } from "../features/courses/CoursePage.jsx";
import { StudyPage } from "../features/learning/StudyPage.jsx";
import { StudentOverviewPage } from "../features/overview/StudentOverviewPage.jsx";
import { HistoryPage } from "../features/history/HistoryPage.jsx";
import { HistoryDetailPage } from "../features/history/HistoryDetailPage.jsx";
import { AdminUsersPage } from "../features/admin/users/AdminUsersPage.jsx";
import { AdminUserDetailPage } from "../features/admin/users/AdminUserDetailPage.jsx";
import { AdminDocumentsPage } from "../features/admin/documents/AdminDocumentsPage.jsx";
import { AdminDocumentDetailPage } from "../features/admin/documents/AdminDocumentDetailPage.jsx";
import { LandingPage } from "../features/LandingPage.jsx";
export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route
        path="/admin/login"
        element={<AuthForm key="admin-login" mode="admin" />}
      />
      <Route
        path="/register"
        element={<AuthForm key="register" mode="register" />}
      />
      <Route path="/login" element={<AuthForm key="login" mode="login" />} />
      <Route element={<RequireAuth vai_tro="student" />}>
        <Route element={<AccountLayout role="student" />}>
          <Route
            path="/app/study-calendar/sessions/:ma_buoi_hoc"
            element={
              <Suspense fallback={<p>Loading...</p>}>
                <SessionStudyPage />
              </Suspense>
            }
          />
          <Route
            path="/app/study-calendar"
            element={
              <Suspense fallback={<p role="status">Đang tải lịch học…</p>}>
                <StudyCalendarPage />
              </Suspense>
            }
          />
          <Route path="/app/overview" element={<StudentOverviewPage />} />
          <Route path="/app/courses" element={<CoursesPage />} />
          <Route path="/app/courses/:ma_mon_hoc" element={<CoursePage />} />
          <Route path="/app/learning/:ma_bai_on_tap" element={<StudyPage />} />
          <Route path="/app/profile" element={<ProfilePage />} />
          <Route path="/app/history" element={<HistoryPage />} />
          <Route
            path="/app/history/:ma_hoi_thoai"
            element={<HistoryDetailPage />}
          />
        </Route>
      </Route>
      <Route element={<RequireAuth vai_tro="admin" />}>
        <Route element={<AccountLayout role="admin" />}>
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route
            path="/admin/users/:ma_nguoi_dung"
            element={<AdminUserDetailPage />}
          />
          <Route path="/admin/documents" element={<AdminDocumentsPage />} />
          <Route
            path="/admin/documents/:ma_tai_lieu"
            element={<AdminDocumentDetailPage />}
          />
        </Route>
      </Route>
      <Route
        path="*"
        element={
          <StatusPanel title="Không tìm thấy trang">
            <Link to="/">Về trang chủ</Link>
          </StatusPanel>
        }
      />
    </Routes>
  );
}
