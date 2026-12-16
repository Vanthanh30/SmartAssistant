import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import luxonPlugin from "@fullcalendar/luxon3";
import interactionPlugin from "@fullcalendar/interaction";
import { DateTime } from "luxon";
import vi from "@fullcalendar/core/locales/vi";
import { sessionAppearance } from "./sessionAppearance.js";

export function CalendarView({
  date,
  view,
  sessions,
  drafts = [],
  onSelect,
  onCreate,
  onMoveSession,
  now,
}) {
  const first = sessions
    .filter((s) => s.trang_thai !== "cancelled")
    .slice()
    .sort((a, b) => new Date(a.bat_dau_luc) - new Date(b.bat_dau_luc))[0];
  const scrollTime = first
    ? DateTime.fromISO(first.bat_dau_luc, { zone: "Asia/Ho_Chi_Minh" })
        .minus({ hours: 1 })
        .toFormat("HH:mm:ss")
    : "07:00:00";
  const events = [
    ...sessions.map((s) => {
      const appearance = sessionAppearance(s, now);
      const canDrag = !!onMoveSession && s.trang_thai === "planned";
      return {
        id: s.ma_buoi_hoc,
        title: `${appearance.state === "planned" ? "" : appearance.label + " · "}${s.tieu_de}`,
        start: s.bat_dau_luc,
        end: s.ket_thuc_luc,
        startEditable: canDrag,
        durationEditable: canDrag,
        backgroundColor: appearance.color,
        borderColor: appearance.color,
        textColor: "#ffffff",
        classNames: [`calendar-event-${appearance.state}`],
        extendedProps: { session: s },
      };
    }),
    ...drafts.map((s) => ({
      id: s.requestId,
      title: `Nháp · ${s.tieu_de}`,
      start: s.bat_dau_luc,
      end: s.ket_thuc_luc,
      startEditable: false,
      durationEditable: false,
      classNames: ["calendar-event-draft"],
      extendedProps: { draft: true, session: s },
    })),
  ];

  const handleEventMoveOrResize = async (info) => {
    const session = info.event.extendedProps.session;
    if (!onMoveSession || !session || session.trang_thai !== "planned") {
      info.revert();
      return;
    }
    const nextStart = info.event.start?.toISOString();
    const nextEnd = info.event.end?.toISOString();
    if (!nextStart || !nextEnd || new Date(nextStart) <= new Date()) {
      info.revert();
      void onMoveSession(session, nextStart, nextEnd, "PAST_SESSION");
      return;
    }
    const ok = await onMoveSession(session, nextStart, nextEnd, null);
    if (!ok) info.revert();
  };

  return (
    <div
      className={`study-calendar-grid calendar-view-${view}${onCreate ? " calendar-can-create" : ""}`}
    >
      <FullCalendar
        key={`${date}:${view}`}
        plugins={[
          dayGridPlugin,
          timeGridPlugin,
          listPlugin,
          luxonPlugin,
          interactionPlugin,
        ]}
        initialView={view}
        initialDate={date}
        timeZone="Asia/Ho_Chi_Minh"
        locale={vi}
        firstDay={1}
        headerToolbar={false}
        height={view === "timeGridWeek" ? 650 : "auto"}
        scrollTime={scrollTime}
        allDaySlot={false}
        nowIndicator
        editable={!!onMoveSession}
        dayMaxEvents={3}
        events={events}
        eventInteractive
        eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
        dateClick={(info) => {
          if (!onCreate) return;
          const date = DateTime.fromISO(info.dateStr, {
            zone: "Asia/Ho_Chi_Minh",
          });
          const start = info.allDay ? date.set({ hour: 9, minute: 0 }) : date;
          onCreate({
            bat_dau_luc: start.toUTC().toISO(),
            ket_thuc_luc: start.plus({ minutes: 60 }).toUTC().toISO(),
          });
        }}
        eventDrop={handleEventMoveOrResize}
        eventResize={handleEventMoveOrResize}
        eventClick={(info) => {
          info.jsEvent.preventDefault();
          onSelect?.(
            info.event.extendedProps.session,
            info.event.extendedProps.draft,
          );
        }}
      />
    </div>
  );
}
