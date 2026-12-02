import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Modal } from '../../components/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { SessionFields } from './SessionFields.jsx';
import { localNow, localInput, fromInput } from './dates.js';
import { calendarWrite } from './api.js';
import { CalendarError } from './CalendarError.jsx';
import { useAuth } from '../auth/useAuth.js';
export function StudySessionForm({ session, initialSlot, courses, csrfToken, onClose, onSaved }) {
  const { data: auth } = useAuth();
  const [value, setValue] = useState(() =>
    session
      ? { ...session, start: localInput(session.start), end: localInput(session.end) }
      : {
          requestId: crypto.randomUUID(),
          courseId: null,
          title: '',
          goal: '',
          start: localNow().plus({ hours: 1 }).startOf('hour').toFormat("yyyy-MM-dd'T'HH:mm"),
          end: localNow().plus({ hours: 2 }).startOf('hour').toFormat("yyyy-MM-dd'T'HH:mm"),
          reminderMinutes: 10,
          googleSync: false,
          ...(initialSlot
            ? {
                ...initialSlot,
                requestId: crypto.randomUUID(),
                start: localInput(initialSlot.start),
                end: localInput(initialSlot.end),
                courseId: initialSlot.courseId || null,
              }
            : {}),
        },
  );
  const mutation = useMutation({
    mutationFn: () => {
      if ((auth?.schemaVersion === 16 && !value.documentId) || value.studyScope?.unitIds?.length === 0)
        throw Error('Chọn tài liệu và ít nhất một phần muốn học.');
      const body = {
        requestId: value.requestId,
        courseId: value.courseId,
        title: value.title,
        goal: value.goal,
        start: fromInput(value.start),
        end: fromInput(value.end),
        reminderMinutes: value.reminderMinutes,
        googleSync: value.googleSync,
        ...(value.studyScope ? { studyScope: value.studyScope } : {}),
        ...(value.lesson ? { lesson: value.lesson } : {}),
        ...(value.documentId
          ? { documentId: value.documentId, pageFrom: value.pageFrom, pageTo: value.pageTo }
          : {}),
      };
      return calendarWrite(
        session ? `/lich-hoc/${session.id}` : '/lich-hoc',
        session ? { version: session.version, session: body } : body,
        csrfToken,
        session ? 'PATCH' : 'POST',
      );
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
      title={session ? 'Sửa buổi học' : 'Thêm buổi học'}
      description="Chọn môn học, tài liệu và khung giờ học phù hợp."
    >
      <form
        className="calendar-session-form"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <fieldset disabled={mutation.isPending}>
          <SessionFields value={value} onChange={setValue} courses={courses} />
          <p className="hint">
            {value.studyScope
              ? 'AI tạo nội dung từ các phần đã chọn cho một buổi dài 15–180 phút. '
              : ''}
            Hệ thống tự kiểm tra để không trùng với các buổi học đã có trên lịch.
          </p>
          <CalendarError error={mutation.error} />
          <div className="actions">
            <Button type="submit" variant="primary">
              {mutation.isPending
                ? value.studyScope
                  ? 'AI đang chuẩn bị nội dung…'
                  : 'Đang lưu…'
                : value.studyScope
                  ? 'Tạo nội dung và lưu buổi học'
                  : 'Lưu buổi học'}
            </Button>
            <Button onClick={onClose}>Đóng</Button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
