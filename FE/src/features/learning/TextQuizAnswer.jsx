import { useState } from 'react';
import { Button } from '../../components/ui/Button.jsx';

export function TextAnswerFeedback({ grade }) {
  if (!grade) return null;
  return (
    <div className="quiz-text-feedback">
      <p><strong>{grade.diem}/100 điểm</strong> · {grade.nhan_xet}</p>
      {grade.loi_nghiem_trong && <p className="quiz-text-error">Lỗi kiến thức cốt lõi: {grade.loi_nghiem_trong}</p>}
      <ul className="quiz-rubric-results">
        {grade.tieu_chi.map((criterion, index) => (
          <li key={index} className={`quiz-rubric-${criterion.trang_thai}`}>
            <strong>{criterion.trang_thai === 'met' ? 'Đạt' : criterion.trang_thai === 'contradicted' ? 'Sai ý' : 'Thiếu ý'} · {criterion.trang_thai === 'met' && !grade.loi_nghiem_trong ? criterion.diem : 0}/{criterion.diem} điểm</strong>
            <span>{criterion.noi_dung}</span>
            {criterion.bang_chung && <blockquote>{criterion.bang_chung}</blockquote>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TextAnswerPractice({ item }) {
  const [draft, setDraft] = useState('');
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="quiz-text-practice">
      <p>Ôn lại câu trả lời theo các ý chính. Phần ôn này không tính điểm; bắt đầu lượt mới để được AI chấm.</p>
      <label>Câu trả lời của bạn
        <textarea rows={5} maxLength={4000} value={draft} onChange={(e) => setDraft(e.target.value)} disabled={revealed} />
      </label>
      <Button onClick={() => setRevealed((value) => !value)}>{revealed ? 'Tự trả lời lại' : 'Xem đáp án và tiêu chí'}</Button>
      {revealed && <div className="study-answer">
        <p className="quiz-reference-answer"><strong>Đáp án tham khảo:</strong> {item.dap_an}</p>
        <ul>{item.tieu_chi?.map((c, i) => <li key={i}>{c.noi_dung} ({c.diem} điểm)</li>)}</ul>
      </div>}
    </div>
  );
}
