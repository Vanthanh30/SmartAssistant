import { sessionStates } from "./sessionAppearance.js";

const groups = [
  { title: "Tiến độ học", className: "calendar-legend-progress", states: ["planned", "overdue", "awaiting_quiz", "completed"] },
  { title: "Thay đổi lịch", className: "calendar-legend-changes", states: ["moved", "missed", "cancelled"] },
];

export function CalendarLegend() {
  return <div className="calendar-color-legend" aria-label="Giải thích trạng thái buổi học">
    {groups.map((group) => <section key={group.title}>
      <h3>{group.title}</h3>
      <ul className={group.className}>
        {group.states.map((state) => {
          const appearance = sessionStates[state];
          return <li key={state}>
            <i aria-hidden="true" style={{ backgroundColor: appearance.color }} />
            <span><strong>{appearance.label}</strong></span>
          </li>;
        })}
      </ul>
    </section>)}
  </div>;
}
