import { CalendarSourcePicker } from './CalendarSourcePicker.jsx';

export function PlanDocuments({ value, onChange }) {
  return (
    <CalendarSourcePicker
      key={value.courseId}
      courseId={value.courseId}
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
          documentId: primary?.id,
          pageFrom: 1,
          pageTo: primary?.pageCount || 1,
        });
      }}
    />
  );
}
