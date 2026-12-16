import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  BookOpen,
  MessageSquare,
  Layers,
  CalendarDays,
  TrendingUp,
  ArrowRight,
  RefreshCw,
  PieChart,
  BarChart3,
  Sparkles,
  AlertTriangle,
  Target,
  Flame,
  Activity,
  FileText,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../auth/useAuth.js';
import { SectionHeading } from '../../components/SectionHeading.jsx';
import { StatusPanel } from '../../components/StatusPanel.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { loadSessions } from '../studyCalendar/api.js';
import { sessionStudyPath } from '../studyCalendar/sessionStudyModel.js';
import { friendlySessionTime } from '../studyCalendar/format.js';

const LEVEL_LABELS = {
  strong: 'Đã nắm vững',
  moderate: 'Đang củng cố',
  weak: 'Còn yếu · Cần ôn gấp',
  unstarted: 'Chưa luyện tập',
};

const ACTIVITY_LABELS = {
  qa: 'Hỏi đáp AI',
  quiz: 'Làm Quiz',
  flashcard: 'Lật Flashcard',
  document: 'Đọc tài liệu PDF',
  none: 'Chưa có',
};

function formatOverviewSummary(diagnostics = []) {
  if (!diagnostics.length) {
    return 'Chưa có dữ liệu môn học. Hãy làm bài trắc nghiệm để AI phân tích năng lực.';
  }
  const strong = diagnostics.filter((c) => c.level === 'strong');
  const weak = diagnostics.filter((c) => c.level === 'weak' || c.level === 'moderate');
  if (!weak.length && strong.length) {
    return `Đã nắm vững tất cả môn học (${strong.map((c) => `${c.ten_mon_hoc}: ${c.latestAvg}%`).join(', ')}).`;
  }
  const parts = [];
  if (strong.length) {
    parts.push(`Nắm vững: ${strong.map((c) => `${c.ten_mon_hoc} (${c.latestAvg}%)`).join(', ')}`);
  }
  if (weak.length) {
    parts.push(`Cần củng cố gấp: ${weak.map((c) => `${c.ten_mon_hoc} (${c.latestAvg}%)`).join(', ')}`);
  }
  return parts.join(' · ') + '.';
}

function formatViDateHeader(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekdays = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${weekdays[date.getUTCDay()]}, ${d} tháng ${m}, ${y}`;
}

function ActivityHeatmap90({ heatmap }) {
  const days = heatmap?.days || [];
  const stats = heatmap?.stats || {
    activeDays: 0,
    totalDays: 90,
    totalActions90: 0,
    longestStreak: 0,
    mainActivity: 'Chưa có',
  };
  const lastActiveDay = [...days].reverse().find((d) => d.totalActions > 0)?.day || heatmap?.today;
  const [selectedDay, setSelectedDay] = useState(null);
  const activeDayStr = selectedDay || lastActiveDay || days.at(-1)?.day;
  const current = days.find((d) => d.day === activeDayStr) || {
    day: activeDayStr,
    questions: 0,
    quizzes: 0,
    flashcards: 0,
    documents: 0,
    sessions: 0,
    totalActions: 0,
  };

  if (!days.length) return null;

  const firstDate = new Date(days[0].day + 'T00:00:00Z');
  const firstDow = (firstDate.getUTCDay() + 6) % 7; // Monday = 0 .. Sunday = 6
  const padded = [...Array(firstDow).fill(null), ...days];
  const weeks = [];
  for (let i = 0; i < padded.length; i += 7) {
    weeks.push(padded.slice(i, i + 7));
  }

  const monthHeaders = [];
  let lastMonth = null;
  let lastAddedCol = -10;
  weeks.forEach((week, colIdx) => {
    const firstValid = week.find(Boolean);
    if (!firstValid) return;
    const monthNum = Number(firstValid.day.slice(5, 7));
    if (monthNum !== lastMonth) {
      if (colIdx - lastAddedCol >= 2) {
        monthHeaders.push({ colIdx, label: `Thg ${monthNum}` });
        lastAddedCol = colIdx;
      } else if (monthHeaders.length > 0) {
        monthHeaders[monthHeaders.length - 1] = { colIdx, label: `Thg ${monthNum}` };
        lastAddedCol = colIdx;
      }
      lastMonth = monthNum;
    }
  });

  const levelOf = (actions) => {
    if (!actions || actions <= 0) return 0;
    if (actions === 1) return 1;
    if (actions <= 3) return 2;
    if (actions <= 6) return 3;
    return 4;
  };

  return (
    <section className="overview-heatmap-card" aria-label="Sơ đồ hoạt động 90 ngày gần nhất">
      <div className="heatmap-card-header">
        <div>
          <h3>
            <CalendarDays size={20} aria-hidden="true" />
            90 ngày gần nhất
          </h3>
          <p className="hint">Bấm vào một ngày để xem chi tiết. Ô càng đậm = học càng nhiều.</p>
        </div>
      </div>

      <div className="heatmap-three-cols">
        <div className="heatmap-grid-col">
          <div
            className="heatmap-months-row"
            style={{ gridTemplateColumns: `24px repeat(${weeks.length}, 17px)` }}
          >
            <span />
            {weeks.map((_, colIdx) => {
              const found = monthHeaders.find((m) => m.colIdx === colIdx);
              return (
                <span key={colIdx} className="heatmap-month-label">
                  {found ? found.label : ''}
                </span>
              );
            })}
          </div>

          <div className="heatmap-matrix-wrap">
            <div className="heatmap-weekdays">
              <span>T2</span>
              <span>T3</span>
              <span>T4</span>
              <span>T5</span>
              <span>T6</span>
              <span>T7</span>
              <span>CN</span>
            </div>

            <div
              className="heatmap-columns"
              style={{ gridTemplateColumns: `repeat(${weeks.length}, 17px)` }}
            >
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="heatmap-week-col">
                  {Array.from({ length: 7 }).map((_, dIdx) => {
                    const cell = week[dIdx];
                    if (!cell) {
                      return <span key={dIdx} className="heatmap-cell is-empty" />;
                    }
                    const lv = levelOf(cell.totalActions);
                    const isSelected = cell.day === current.day;
                    const isToday = cell.day === heatmap?.today;
                    return (
                      <button
                        key={cell.day}
                        type="button"
                        onClick={() => setSelectedDay(cell.day)}
                        className={`heatmap-cell lv-${lv}${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                        title={`${cell.day}: ${cell.totalActions} hoạt động`}
                        aria-label={`${cell.day}: ${cell.totalActions} hoạt động`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="heatmap-legend-bar">
            <span>Ít</span>
            <i className="heatmap-cell lv-0" />
            <i className="heatmap-cell lv-1" />
            <i className="heatmap-cell lv-2" />
            <i className="heatmap-cell lv-3" />
            <i className="heatmap-cell lv-4" />
            <span>Nhiều</span>
            <span className="heatmap-legend-item">
              <i className="heatmap-ring-sample is-checked" /> Đang chọn
            </span>
            <span className="heatmap-legend-item">
              <i className="heatmap-ring-sample is-today" /> Hôm nay
            </span>
          </div>
        </div>

        <div className="heatmap-day-detail-card">
          <h4>{formatViDateHeader(current.day)}</h4>
          <div className="heatmap-day-badges">
            <span className={`heatmap-checkin-pill ${current.totalActions > 0 ? 'is-active' : ''}`}>
              <Activity size={14} aria-hidden="true" />
              {current.totalActions > 0
                ? `${current.totalActions} hoạt động trong ngày`
                : 'Chưa có hoạt động'}
            </span>
          </div>

          <div className="heatmap-day-metrics">
            <div className="heatmap-day-metric">
              <div className="metric-top">
                <span>
                  <MessageSquare size={14} aria-hidden="true" /> Hỏi đáp AI
                </span>
                <strong>{current.questions}</strong>
              </div>
              <div className="metric-bar">
                <div
                  className="metric-bar-fill is-qa"
                  style={{ width: `${Math.min(100, current.questions * 20)}%` }}
                />
              </div>
            </div>

            <div className="heatmap-day-metric">
              <div className="metric-top">
                <span>
                  <Layers size={14} aria-hidden="true" /> Bài Quiz
                </span>
                <strong>{current.quizzes}</strong>
              </div>
              <div className="metric-bar">
                <div
                  className="metric-bar-fill is-quiz"
                  style={{ width: `${Math.min(100, current.quizzes * 35)}%` }}
                />
              </div>
            </div>

            <div className="heatmap-day-metric">
              <div className="metric-top">
                <span>
                  <BookOpen size={14} aria-hidden="true" /> Flashcard
                </span>
                <strong>{current.flashcards}</strong>
              </div>
              <div className="metric-bar">
                <div
                  className="metric-bar-fill is-flash"
                  style={{ width: `${Math.min(100, current.flashcards * 35)}%` }}
                />
              </div>
            </div>

            <div className="heatmap-day-metric">
              <div className="metric-top">
                <span>
                  <FileText size={14} aria-hidden="true" /> Tài liệu
                </span>
                <strong>{current.documents + current.sessions}</strong>
              </div>
              <div className="metric-bar">
                <div
                  className="metric-bar-fill is-doc"
                  style={{ width: `${Math.min(100, (current.documents + current.sessions) * 40)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="heatmap-summary90-card">
          <h4>TỔNG KẾT 90 NGÀY</h4>
          <ul className="heatmap-summary90-list">
            <li>
              <Activity size={17} className="ic-green" aria-hidden="true" />
              <div>
                <small>Ngày có hoạt động</small>
                <strong>
                  {stats.activeDays} / {stats.totalDays}
                </strong>
              </div>
            </li>
            <li>
              <Flame size={17} className="ic-orange" aria-hidden="true" />
              <div>
                <small>Chuỗi ngày liên tiếp</small>
                <strong>{stats.longestStreak} ngày</strong>
              </div>
            </li>
            <li>
              <Sparkles size={17} className="ic-purple" aria-hidden="true" />
              <div>
                <small>Hoạt động chính</small>
                <strong>{ACTIVITY_LABELS[stats.mainActivity] || stats.mainActivity}</strong>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function CourseVerticalChart({ courses = [], sets = [], selectedCourseId, onSelectCourse }) {
  if (!courses.length) {
    return (
      <div className="overview-chart-empty">
        <p className="hint">Chưa có môn học nào để vẽ biểu đồ.</p>
      </div>
    );
  }

  const enriched = courses.map((course) => {
    const courseSets = sets.filter((s) => s.ma_mon_hoc === course.ma_mon_hoc && s.so_lan_hoan_thanh > 0);
    const firstAvg =
      courseSets.length > 0
        ? Math.round(
            courseSets.reduce((sum, s) => sum + (s.diem_lan_dau ?? s.diem_gan_nhat ?? 0), 0) /
              courseSets.length,
          )
        : 0;
    const latestAvg =
      courseSets.length > 0
        ? Math.round(
            courseSets.reduce((sum, s) => sum + (s.diem_gan_nhat ?? 0), 0) / courseSets.length,
          )
        : Math.round(course.averageScore ?? 0);
    const hasMultiple = courseSets.some((s) => s.so_lan_hoan_thanh >= 2);
    const delta = hasMultiple ? latestAvg - firstAvg : null;
    const statusClass =
      latestAvg >= 75 ? 'is-strong' : latestAvg >= 45 ? 'is-moderate' : 'is-weak';
    return {
      ...course,
      firstAvg,
      latestAvg,
      hasMultiple,
      delta,
      statusClass,
    };
  });

  return (
    <div className="vchart-container">
      <div className="vchart-stage">
        <div className="vchart-yaxis">
          <span>100%</span>
          <span>75%</span>
          <span>50%</span>
          <span>25%</span>
          <span>0%</span>
        </div>

        <div className="vchart-plot">
          {[100, 75, 50, 25, 0].map((tick) => (
            <div
              key={tick}
              className={`vchart-gridline ${tick === 75 ? 'is-target' : ''}`}
              style={{ bottom: `${tick}%` }}
            />
          ))}

          <div className="vchart-columns">
            {enriched.map((c) => {
              const isSelected = selectedCourseId === c.ma_mon_hoc;
              return (
                <button
                  key={c.ma_mon_hoc}
                  type="button"
                  onClick={() => onSelectCourse(isSelected ? 'all' : c.ma_mon_hoc)}
                  className={`vchart-group ${isSelected ? 'is-selected' : ''}`}
                  title={`Bấm để lọc bộ học môn ${c.ten_mon_hoc}`}
                >
                  <div className="vchart-bars-pair">
                    {c.hasMultiple && (
                      <div
                        className="vchart-bar is-first"
                        style={{ height: `${Math.max(5, c.firstAvg)}%` }}
                        title={`Ban đầu: ${c.firstAvg}%`}
                      />
                    )}
                    <div
                      className={`vchart-bar is-current ${c.statusClass}`}
                      style={{ height: `${Math.max(6, c.latestAvg)}%` }}
                    >
                      <span className="vchart-bar-value">{c.latestAvg}%</span>
                    </div>
                  </div>
                  <div className="vchart-xlabel">
                    <strong>{c.ten_mon_hoc}</strong>
                    {c.delta != null && c.delta !== 0 ? (
                      <small className={c.delta > 0 ? 'is-up' : 'is-down'}>
                        {c.delta > 0 ? `+${c.delta}%` : `${c.delta}%`}
                      </small>
                    ) : (
                      <small>{c.latestAvg >= 75 ? 'Tốt' : 'Cần ôn'}</small>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="overview-chart-legend">
        <span>
          <i className="legend-dot is-first-dot" /> Ban đầu
        </span>
        <span>
          <i className="legend-dot is-strong-dot" /> Nắm vững (≥75%)
        </span>
        <span>
          <i className="legend-dot is-moderate-dot" /> Đang củng cố (45–74%)
        </span>
        <span>
          <i className="legend-dot is-weak-dot" /> Còn yếu (&lt;45%)
        </span>
      </div>
    </div>
  );
}

export function StudentOverviewPage() {
  const { data: auth } = useAuth();
  const [selectedCourseId, setSelectedCourseId] = useState('all');
  const [setPage, setSetPage] = useState(1);
  const SETS_PER_PAGE = 6;

  const handleSelectCourse = (ma_mon_hoc) => {
    setSelectedCourseId(ma_mon_hoc);
    setSetPage(1);
  };

  const overview = useQuery({
    queryKey: ['student-overview', auth?.user.ma_nguoi_dung],
    queryFn: ({ signal }) => api('/users/me/overview', { signal }),
    retry: false,
  });

  const upcomingSchedule = useQuery({
    queryKey: ['overview-upcoming-sessions', auth?.user.ma_nguoi_dung],
    enabled: !!auth?.user.ma_nguoi_dung,
    queryFn: ({ signal }) => {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const nextWeek = new Date(startOfToday.getTime() + 7 * 86400000);
      return loadSessions(
        {
          from: startOfToday.toISOString(),
          to: nextWeek.toISOString(),
        },
        signal,
      );
    },
    retry: false,
    staleTime: 30000,
  });

  if (overview.isPending) {
    return <StatusPanel title="Đang tải tổng quan học tập & phân tích AI…" />;
  }
  if (overview.isError) {
    return (
      <StatusPanel title="Không thể tải tổng quan học tập" retry={() => overview.refetch()}>
        <p>{overview.error.message}</p>
      </StatusPanel>
    );
  }

  const {
    summary,
    courses,
    sets,
    aiEvaluation,
    heatmap90,
  } = overview.data;

  const filteredSets =
    selectedCourseId === 'all'
      ? sets
      : sets.filter((s) => s.ma_mon_hoc === selectedCourseId);

  const totalSetPages = Math.max(1, Math.ceil(filteredSets.length / SETS_PER_PAGE));
  const safeSetPage = Math.min(setPage, totalSetPages);
  const startIdx = (safeSetPage - 1) * SETS_PER_PAGE;
  const paginatedSets = filteredSets.slice(startIdx, startIdx + SETS_PER_PAGE);

  const allDiagnostics = (aiEvaluation?.courseDiagnostics || []).filter(
    (course) =>
      course.level !== 'unstarted' &&
      (course.level === 'weak' || course.level === 'moderate' || course.weakParts?.length > 0),
  );
  const visibleDiagnostics =
    selectedCourseId === 'all'
      ? [...allDiagnostics].sort((a, b) => a.latestAvg - b.latestAvg)
      : allDiagnostics.filter((c) => c.ma_mon_hoc === selectedCourseId);

  return (
    <section className="student-overview-page" aria-label="Tổng quan học tập">
      <div className="overview-top-bar">
        <SectionHeading
          icon={LayoutDashboard}
          eyebrow="KHÔNG GIAN CỦA BẠN"
          title="Tổng quan học tập & Tiến độ"
        />
        <Button
          disabled={overview.isFetching}
          onClick={() => overview.refetch({ cancelRefetch: false })}
        >
          <RefreshCw size={16} aria-hidden="true" />
          {overview.isFetching ? 'Đang cập nhật…' : 'Làm mới'}
        </Button>
      </div>
      <p className="hint">
        Theo dõi toàn bộ hoạt động môn học, sơ đồ tần suất học tập 90 ngày, sơ đồ năng lực trắc
        nghiệm và đánh giá cá nhân hóa từ Trợ lý AI.
      </p>

      {(() => {
        const allUpcoming = (upcomingSchedule.data?.sessions || [])
          .filter((s) => s.trang_thai !== 'cancelled')
          .sort((a, b) => new Date(a.bat_dau_luc) - new Date(b.bat_dau_luc));
        const vnDateKey = (iso) =>
          new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(iso));
        const todayKey = vnDateKey(new Date().toISOString());
        const todaySessions = allUpcoming.filter((s) => vnDateKey(s.bat_dau_luc) === todayKey);
        const nextSessions = allUpcoming
          .filter((s) => s.trang_thai === 'planned' && new Date(s.ket_thuc_luc) >= new Date())
          .slice(0, 3);
        const displaySessions = todaySessions.length > 0 ? todaySessions : nextSessions;

        return (
          <section className="overview-today-hub" aria-label="Việc học hôm nay">
            <div className="overview-today-head">
              <div>
                <h3>
                  <Clock3 size={20} aria-hidden="true" />
                  {todaySessions.length > 0
                    ? `Việc học hôm nay (${todaySessions.filter((s) => s.trang_thai === 'completed').length}/${todaySessions.length} buổi hoàn thành)`
                    : 'Kế hoạch học sắp tới'}
                </h3>
                <p className="hint">
                  {todaySessions.length > 0
                    ? 'Bấm vào buổi học để đọc tài liệu và làm bài luyện đạt ≥ 70%.'
                    : nextSessions.length > 0
                      ? 'Hôm nay bạn không có lịch cố định. Dưới đây là các buổi gần nhất tiếp theo:'
                      : 'Bạn chưa có buổi học nào trong 7 ngày tới.'}
                </p>
              </div>
              <Link className="overview-action-link" to="/app/study-calendar">
                Mở Lịch học
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            {displaySessions.length > 0 && (
              <div className="overview-today-grid">
                {displaySessions.map((s) => {
                  const durMin = Math.max(
                    1,
                    Math.round((new Date(s.ket_thuc_luc) - new Date(s.bat_dau_luc)) / 60000),
                  );
                  return (
                    <article
                      key={s.ma_buoi_hoc}
                      className={`overview-today-card ${s.trang_thai === 'completed' ? 'is-done' : ''}`}
                    >
                      <div className="overview-today-main">
                        <span className="overview-today-when">
                          {friendlySessionTime(s.bat_dau_luc)} · {durMin} phút
                        </span>
                        <strong>{s.tieu_de}</strong>
                      </div>
                      <Link
                        className="overview-action-link"
                        to={sessionStudyPath(s.ma_buoi_hoc)}
                      >
                        {s.trang_thai === 'completed' ? 'Xem lại' : 'Vào học ngay'}
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      <div className="overview-kpi-grid">
        <article className="overview-kpi-card">
          <div className="overview-kpi-top">
            <span className="overview-kpi-icon is-blue">
              <BookOpen size={20} aria-hidden="true" />
            </span>
            <small>Môn học & Tài liệu</small>
          </div>
          <strong className="overview-kpi-value">{summary.totalCourses} môn học</strong>
          <span className="overview-kpi-sub">{summary.readyDocuments} tài liệu PDF sẵn sàng</span>
        </article>

        <article className="overview-kpi-card">
          <div className="overview-kpi-top">
            <span className="overview-kpi-icon is-indigo">
              <MessageSquare size={20} aria-hidden="true" />
            </span>
            <small>Hỏi đáp cùng AI</small>
          </div>
          <strong className="overview-kpi-value">{summary.totalQuestions} câu hỏi</strong>
          <span className="overview-kpi-sub">Trong {summary.totalConversations} cuộc hội thoại</span>
        </article>

        <article className="overview-kpi-card">
          <div className="overview-kpi-top">
            <span className="overview-kpi-icon is-purple">
              <Layers size={20} aria-hidden="true" />
            </span>
            <small>Quiz & Flashcard</small>
          </div>
          <strong className="overview-kpi-value">{summary.so_lan_hoan_thanh} lượt làm</strong>
          <span className="overview-kpi-sub">
            {summary.totalSets} bộ · TB: {summary.averageScore != null ? `${summary.averageScore}%` : 'Chưa có'}
          </span>
        </article>

        <article className="overview-kpi-card">
          <div className="overview-kpi-top">
            <span className="overview-kpi-icon is-green">
              <CalendarDays size={20} aria-hidden="true" />
            </span>
            <small>Lịch học tập</small>
          </div>
          <strong className="overview-kpi-value">{summary.completedSessions} buổi xong</strong>
          <span className="overview-kpi-sub">{summary.plannedSessions} buổi đang lên lịch</span>
        </article>
      </div>

      {heatmap90 && <ActivityHeatmap90 heatmap={heatmap90} />}

      <div className="overview-charts-row">
        <section className="overview-panel overview-left-chart-panel">
          <div className="overview-panel-header">
            <h3>
              <BarChart3 size={20} aria-hidden="true" />
              Biểu đồ năng lực & tiến bộ theo Môn học
            </h3>
            <small className="hint">Bấm vào cột môn để lọc chi tiết</small>
          </div>
          <CourseVerticalChart
            courses={courses}
            sets={sets}
            selectedCourseId={selectedCourseId}
            onSelectCourse={handleSelectCourse}
          />

          {visibleDiagnostics.length > 0 && (
            <div className="vchart-ai-weakness-box" aria-label="Đánh giá AI theo môn và phần kiến thức">
              <div className="vchart-ai-header">
                <span className="vchart-ai-badge">
                  <Sparkles size={15} aria-hidden="true" />
                  Chẩn đoán AI: Môn còn yếu & Phần kiến thức cần bù đắp
                </span>
                {selectedCourseId !== 'all' && (
                  <button
                    type="button"
                    className="vchart-ai-reset-btn"
                    onClick={() => handleSelectCourse('all')}
                  >
                    Xem tất cả môn
                  </button>
                )}
              </div>

              <p className="vchart-ai-summary">
                {formatOverviewSummary(allDiagnostics)}
              </p>

              <div className="vchart-ai-course-list">
                {visibleDiagnostics.map((diag) => (
                  <article
                    key={diag.ma_mon_hoc}
                    className={`vchart-ai-course-card is-${diag.level}`}
                  >
                    <div className="vchart-ai-course-top">
                      <div className="vchart-ai-course-title">
                        <strong>Môn: {diag.ten_mon_hoc}</strong>
                        <span className={`quiz-topic-status-pill is-${diag.level}`}>
                          {diag.statusText || LEVEL_LABELS[diag.level] || LEVEL_LABELS.unstarted} ·{' '}
                          {diag.latestAvg}%
                        </span>
                        {diag.delta != null && diag.delta !== 0 && (
                          <span
                            className={`overview-delta-badge ${diag.delta > 0 ? 'is-up' : 'is-down'}`}
                          >
                            {diag.delta > 0 ? `Tiến bộ +${diag.delta}%` : `Giảm ${diag.delta}%`}
                          </span>
                        )}
                      </div>
                      {diag.level !== 'strong' && (
                        <div className="overview-diag-actions">
                          {diag.recommendedSetId && (
                            <Link
                              className="overview-action-link"
                              to={`/app/learning/${diag.recommendedSetId}`}
                            >
                              Ôn bộ cũ
                              <ArrowRight size={13} aria-hidden="true" />
                            </Link>
                          )}
                          <Link
                            className="overview-action-link is-primary-soft"
                            to={`/app/courses/${diag.ma_mon_hoc}?view=study${diag.weakParts?.[0]?.topic ? `&topic=${encodeURIComponent(diag.weakParts[0].topic)}` : ''}`}
                          >
                            <Plus size={13} aria-hidden="true" />
                            Tạo bài khắc phục
                          </Link>
                        </div>
                      )}
                    </div>

                    {diag.weakParts?.length > 0 ? (
                      <div className="vchart-ai-weak-parts">
                        <div className="vchart-ai-part-chips">
                          <small>Phần đang yếu:</small>
                          {diag.weakParts.map((part, pIdx) => (
                            <Link
                              key={pIdx}
                              to={`/app/learning/${part.ma_bai_on_tap}`}
                              className="vchart-weak-part-chip"
                              title="Bấm để luyện lại phần này"
                            >
                              <strong>{part.topic}</strong>
                              <span>
                                {part.accuracy}% đúng
                                {part.totalAnswers > 0
                                  ? ` (sai ${part.wrongAnswers}/${part.totalAnswers})`
                                  : ''}
                              </span>
                            </Link>
                          ))}
                        </div>

                        {diag.missedConcepts?.length > 0 && (
                          <ul className="vchart-ai-missed-list">
                            {diag.missedConcepts.slice(0, 3).map((concept, cIdx) => (
                              <li key={cIdx}>
                                <AlertTriangle size={13} aria-hidden="true" />
                                <span>{concept}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <p className="hint">
                        <span>
                          Kết quả luyện tập cho thấy môn <strong>{diag.ten_mon_hoc}</strong> cần
                          củng cố. Chưa đủ dữ liệu để xác định phần kiến thức cụ thể cần bù đắp.
                        </span>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="overview-panel overview-right-sets-panel">
          <div className="overview-panel-header">
            <h3>
              <Layers size={20} aria-hidden="true" />
              Bộ học Quiz & Flashcard ({filteredSets.length})
            </h3>
            <div className="overview-course-tabs" role="group" aria-label="Lọc theo môn học">
              <button
                type="button"
                className={`course-tab-chip ${selectedCourseId === 'all' ? 'is-active' : ''}`}
                aria-pressed={selectedCourseId === 'all'}
                onClick={() => handleSelectCourse('all')}
              >
                Tất cả
              </button>
              {courses.map((c) => (
                <button
                  key={c.ma_mon_hoc}
                  type="button"
                  className={`course-tab-chip ${selectedCourseId === c.ma_mon_hoc ? 'is-active' : ''}`}
                  aria-pressed={selectedCourseId === c.ma_mon_hoc}
                  title={c.ten_mon_hoc}
                  onClick={() => handleSelectCourse(c.ma_mon_hoc)}
                >
                  {c.ten_mon_hoc}
                </button>
              ))}
            </div>
          </div>

          {filteredSets.length === 0 ? (
            <p className="hint">Chưa có bộ Quiz hoặc Flashcard nào trong môn học này.</p>
          ) : (
            <div className="overview-sets-paginated-wrap">
              <ul className="overview-clean-set-list">
                {paginatedSets.map((set) => {
                  const score = set.diem_gan_nhat ?? 0;
                  const statusClass =
                    set.so_lan_hoan_thanh === 0
                      ? 'is-unstarted'
                      : score >= 75
                        ? 'is-strong'
                        : score >= 45
                          ? 'is-moderate'
                          : 'is-weak';
                  return (
                    <li key={set.ma_bai_on_tap} className="clean-set-row">
                      <div className="clean-set-main">
                        <div className="clean-set-header">
                          <span className={`overview-badge kind-${set.loai_bai}`}>
                            {set.loai_bai === 'quiz' ? 'Quiz' : 'Flashcard'}
                          </span>
                          <strong title={set.ten_bai_on_tap}>{set.ten_bai_on_tap}</strong>
                          <span className="quiz-topic-course">{set.ten_mon_hoc}</span>
                          {set.scoreDelta != null && set.scoreDelta !== 0 && (
                            <span
                              className={`overview-delta-badge ${set.scoreDelta > 0 ? 'is-up' : 'is-down'}`}
                            >
                              {set.scoreDelta > 0 ? `+${set.scoreDelta}%` : `${set.scoreDelta}%`}
                            </span>
                          )}
                        </div>
                        <div className="clean-set-bar-row">
                          <div className="clean-set-track">
                            <div
                              className={`quiz-topic-fill ${statusClass}`}
                              style={{
                                width: `${set.so_lan_hoan_thanh > 0 ? Math.max(5, score) : 0}%`,
                              }}
                            />
                          </div>
                          <span className="clean-set-score">
                            {set.so_lan_hoan_thanh > 0 ? `${score}%` : 'Chưa làm'}
                          </span>
                        </div>
                      </div>
                      <Link className="overview-action-link" to={`/app/learning/${set.ma_bai_on_tap}`}>
                        {set.so_lan_hoan_thanh > 0 ? 'Ôn tiếp' : 'Bắt đầu'}
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>

              <div className="overview-sets-pagination">
                <small className="pagination-count-info">
                  Hiển thị {startIdx + 1}–{Math.min(startIdx + SETS_PER_PAGE, filteredSets.length)}{' '}
                  trong tổng {filteredSets.length} bộ học
                </small>
                {totalSetPages > 1 && (
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="pagination-btn"
                      disabled={safeSetPage <= 1}
                      onClick={() => setSetPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={15} aria-hidden="true" />
                      Trước
                    </button>
                    <span className="pagination-page-indicator">
                      Trang {safeSetPage} / {totalSetPages}
                    </span>
                    <button
                      type="button"
                      className="pagination-btn"
                      disabled={safeSetPage >= totalSetPages}
                      onClick={() => setSetPage((p) => Math.min(totalSetPages, p + 1))}
                    >
                      Sau
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
