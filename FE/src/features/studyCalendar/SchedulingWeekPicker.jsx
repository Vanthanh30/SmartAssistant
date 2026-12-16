import { useId, useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';
import { localNow } from './dates.js';
import { selectedStudyWeek } from './chatPlan.js';

export function SchedulingWeekPicker({ date, onChange, onChoose }) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const now = localNow();
  let selection;
  try { selection = selectedStudyWeek(date, now); } catch { /* The parent validates submission. */ }
  return (
    <>
      <Button onClick={() => onChoose(now.startOf('week').toISODate(), 'Tuần này')}>Tuần này</Button>
      <Button onClick={() => onChoose(now.startOf('week').plus({ weeks: 1 }).toISODate(), 'Tuần sau')}>Tuần sau</Button>
      <Button aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded(value => !value)}>
        Chọn tuần khác
      </Button>
      {expanded && <form id={panelId} className="scheduling-visual-box" aria-label="Chọn tuần học"
        onSubmit={event => { event.preventDefault(); onChoose(date); }}>
        <label>
          Ngày trong tuần muốn học
          <input type="date" required min={now.startOf('week').toISODate()} value={date}
            onChange={event => onChange(event.target.value)} />
        </label>
        <p className="hint">Chọn một ngày bất kỳ trong tuần muốn học. Tuần tính từ thứ Hai đến Chủ nhật; lịch chỉ được xếp vào thời gian chưa qua.</p>
        <p role="status">{selection ? `Tuần tương ứng: ${selection.label}` : 'Chọn ngày để xem khoảng tuần.'}</p>
        <Button type="submit" variant="primary">Áp dụng tuần đã chọn →</Button>
      </form>}
    </>
  );
}
