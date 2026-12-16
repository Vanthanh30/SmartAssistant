import { Button } from '../../components/ui/Button.jsx';
import { WEEKDAYS } from './chatPlan.js';

export function SchedulingWindowForm({ label, action, value, onChange, onSubmit }) {
  return (
    <form
      className="scheduling-visual-box"
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="scheduling-visual-row">
        <span>{label}:</span>
        <div className="scheduling-chip-group">
          {WEEKDAYS.map((day) => {
            const selected = value.days.includes(day.value);
            return (
              <button
                key={day.value}
                type="button"
                aria-label={day.name}
                aria-pressed={selected}
                className={`scheduling-chip ${selected ? 'is-active' : ''}`}
                onClick={() =>
                  onChange({
                    ...value,
                    days: selected
                      ? value.days.filter((current) => current !== day.value)
                      : [...value.days, day.value],
                  })
                }
              >
                {day.label}
              </button>
            );
          })}
          <Button
            className="scheduling-chip"
            onClick={() => onChange({ ...value, days: WEEKDAYS.map((day) => day.value) })}
          >
            Cả tuần
          </Button>
        </div>
      </div>
      <div className="scheduling-visual-row">
        <span>Khung giờ:</span>
        <div className="scheduling-time-inputs">
          <input
            type="time"
            required
            aria-label="Từ giờ"
            value={value.bat_dau_luc}
            onChange={(event) => onChange({ ...value, bat_dau_luc: event.target.value })}
          />
          <span>đến</span>
          <input
            type="time"
            required
            aria-label="Đến giờ"
            value={value.ket_thuc_luc}
            onChange={(event) => onChange({ ...value, ket_thuc_luc: event.target.value })}
          />
        </div>
      </div>
      <Button type="submit" variant="primary">
        {action}
      </Button>
    </form>
  );
}
