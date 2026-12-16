import { CalendarSourcePicker } from './CalendarSourcePicker.jsx';

export function PlanDocuments({ value, onChange }) {
  return (
    <CalendarSourcePicker
      key={value.ma_mon_hoc}
      ma_mon_hoc={value.ma_mon_hoc}
      scope={value}
      onChange={(scope, primary) => {
        const {
          unitIds: _unitIds,
          outlineFingerprint: _fingerprint,
          pageRange: _pageRange,
          ...rest
        } = value;
        onChange({
          ...rest,
          ...scope,
          ma_tai_lieu: primary?.ma_tai_lieu,
          trang_bat_dau: 1,
          trang_ket_thuc: primary?.so_trang || 1,
        });
      }}
    />
  );
}
