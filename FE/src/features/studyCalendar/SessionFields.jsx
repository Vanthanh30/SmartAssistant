import { DocumentScopeFields } from './DocumentScopeFields.jsx';
import { useAuth } from '../auth/useAuth.js';
import { LessonContent } from './LessonContent.jsx';
export function SessionFields({ value, onChange, courses = [] }) {
  const { data: auth } = useAuth();
  const supportsCourseBasedScheduling = auth?.schemaVersion === 16;
  const update = (key, val) =>
    onChange({
      ...value,
      [key]: val,
      ...(key === 'ma_mon_hoc'
        ? {
            ma_tai_lieu: undefined,
            studyScope: undefined,
            lesson: undefined,
            trang_bat_dau: 1,
            trang_ket_thuc: 1,
          }
        : {}),
    });
  return (
    <div className="calendar-form-grid">
      <label>
        Tiêu đề
        <input
          required
          maxLength={200}
          value={value.tieu_de}
          onChange={(e) => update('tieu_de', e.target.value)}
        />
      </label>
      <label>
        Môn học
        <select
          value={value.ma_mon_hoc || ''}
          onChange={(e) => update('ma_mon_hoc', e.target.value || null)}
        >
          <option value="">{supportsCourseBasedScheduling ? 'Chọn môn học' : 'Tự do'}</option>
          {courses.map((c) => (
            <option key={c.ma_mon_hoc} value={c.ma_mon_hoc}>
              {c.ten_mon_hoc}
            </option>
          ))}
        </select>
      </label>
      {value.lesson ? (
        <div className="calendar-wide">
          <LessonContent
            lesson={value.lesson}
            onChange={(lesson) =>
              onChange({ ...value, lesson, noi_dung_can_hoc: lesson.objectives.join('\n') })
            }
          />
        </div>
      ) : (
        <DocumentScopeFields value={value} onChange={onChange} />
      )}
      <label>
        Bắt đầu
        <input
          type="datetime-local"
          required
          value={value.bat_dau_luc}
          onChange={(e) => update("bat_dau_luc", e.target.value)}
        />
      </label>
      <label>
        Kết thúc
        <input
          type="datetime-local"
          required
          value={value.ket_thuc_luc}
          onChange={(e) => update("ket_thuc_luc", e.target.value)}
        />
      </label>
      <label className="calendar-wide">
        Mục tiêu
        <textarea
          maxLength={5000}
          value={value.noi_dung_can_hoc}
          onChange={(e) => update('noi_dung_can_hoc', e.target.value)}
        />
      </label>
      <label>
        Nhắc trước
        <select
          value={value.nhac_truoc_phut ?? 'none'}
          onChange={(e) =>
            update('nhac_truoc_phut', e.target.value === 'none' ? null : Number(e.target.value))
          }
        >
          <option value="none">Không nhắc trước</option>
          {[0, 10, 15, 30, 60].map((v) => (
            <option key={v} value={v}>
              {v === 0 ? 'Chỉ đúng giờ' : `${v} phút`}
            </option>
          ))}
        </select>
      </label>
      {!supportsCourseBasedScheduling && (
        <label className="calendar-check">
          <input
            type="checkbox"
            checked={value.googleSync}
            onChange={(e) => update('googleSync', e.target.checked)}
          />
          Đồng bộ Google
        </label>
      )}
    </div>
  );
}
