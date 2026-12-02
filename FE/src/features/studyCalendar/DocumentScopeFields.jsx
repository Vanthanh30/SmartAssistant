import { useAuth } from '../auth/useAuth.js';
import { CalendarSourcePicker } from './CalendarSourcePicker.jsx';

export function DocumentScopeFields({ value, onChange }) {
  const { data: auth } = useAuth();
  if (auth?.schemaVersion !== 16) return null;
  return (
    <CalendarSourcePicker
      key={value.courseId}
      courseId={value.courseId}
      scope={
        value.studyScope ||
        (value.documentId
          ? {
              documentIds: [value.documentId],
              pageRange: { from: value.pageFrom || 1, to: value.pageTo || 1 },
            }
          : {})
      }
      onChange={(studyScope, primary) =>
        onChange({
          ...value,
          studyScope,
          documentId: primary?.id,
          pageFrom: 1,
          pageTo: primary?.pageCount || 1,
        })
      }
    />
  );
}
