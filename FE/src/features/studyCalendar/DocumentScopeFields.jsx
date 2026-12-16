import { useAuth } from '../auth/useAuth.js';
import { CalendarSourcePicker } from './CalendarSourcePicker.jsx';

export function DocumentScopeFields({ value, onChange }) {
  const { data: auth } = useAuth();
  if (auth?.schemaVersion !== 16) return null;
  return (
    <CalendarSourcePicker
      key={value.ma_mon_hoc}
      ma_mon_hoc={value.ma_mon_hoc}
      scope={
        value.studyScope ||
        (value.ma_tai_lieu
          ? {
              danh_sach_ma_tai_lieu: [value.ma_tai_lieu],
              pageRange: { from: value.trang_bat_dau || 1, to: value.trang_ket_thuc || 1 },
            }
          : {})
      }
      onChange={(studyScope, primary) =>
        onChange({
          ...value,
          studyScope,
          ma_tai_lieu: primary?.ma_tai_lieu,
          trang_bat_dau: 1,
          trang_ket_thuc: primary?.so_trang || 1,
        })
      }
    />
  );
}
