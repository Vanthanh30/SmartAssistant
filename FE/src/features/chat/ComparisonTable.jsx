import { AnswerText } from './AnswerText.jsx';

export function ComparisonTable({ block }) {
  const valid = Array.isArray(block.subjects) && block.subjects.length >= 2 && block.subjects.length <= 6
    && block.subjects.every(subject => typeof subject === 'string' && subject.trim())
    && Array.isArray(block.rows) && block.rows.length > 0 && block.rows.length <= 20
    && block.rows.every(row => row && typeof row.criterion === 'string' && row.criterion.trim()
      && Array.isArray(row.values) && row.values.length === block.subjects.length
      && row.values.every(value => typeof value === 'string' && value.trim()));
  if (!valid) return <p className="hint">Chưa hiển thị được bảng so sánh. Bạn có thể đối chiếu nguồn gốc bên dưới.</p>;
  return (
    <div className="answer-comparison-scroll" role="region" aria-label="Bảng so sánh" tabIndex={0}>
      <table className="answer-comparison-table" aria-label="Bảng so sánh">
        <thead>
          <tr>
            <th scope="col">Tiêu chí</th>
            {block.subjects.map((subject, index) => <th scope="col" key={index}><AnswerText text={subject} /></th>)}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              <th scope="row"><AnswerText text={row.criterion} /></th>
              {row.values.map((value, index) => <td key={index}><AnswerText text={value} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
