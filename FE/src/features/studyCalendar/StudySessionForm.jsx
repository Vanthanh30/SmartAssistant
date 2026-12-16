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
      ? { ...session, bat_dau_luc: localInput(session.bat_dau_luc), ket_thuc_luc: localInput(session.ket_thuc_luc) }
      : {
          requestId: crypto.randomUUID(),
          ma_mon_hoc: null,
          tieu_de: '',
          noi_dung_can_hoc: '',
          bat_dau_luc: localNow().plus({ hours: 1 }).startOf('hour').toFormat("yyyy-MM-dd'T'HH:mm"),
          ket_thuc_luc: localNow().plus({ hours: 2 }).startOf('hour').toFormat("yyyy-MM-dd'T'HH:mm"),
          nhac_truoc_phut: 10,
          googleSync: false,
          ...(initialSlot
            ? {
                ...initialSlot,
                requestId: crypto.randomUUID(),
                bat_dau_luc: localInput(initialSlot.bat_dau_luc),
                ket_thuc_luc: localInput(initialSlot.ket_thuc_luc),
                ma_mon_hoc: initialSlot.ma_mon_hoc || null,
              }
            : {}),
        },
  );
  const mutation = useMutation({
    mutationFn: () => {
      if ((auth?.schemaVersion === 16 && !value.ma_tai_lieu) || value.studyScope?.unitIds?.length === 0)
        throw Error('Chọn tài liệu và ít nhất một phần muốn học.');
      const body = {
        requestId: value.requestId,
        ma_mon_hoc: value.ma_mon_hoc,
        tieu_de: value.tieu_de,
        noi_dung_can_hoc: value.noi_dung_can_hoc,
        bat_dau_luc: fromInput(value.bat_dau_luc),
        ket_thuc_luc: fromInput(value.ket_thuc_luc),
        nhac_truoc_phut: value.nhac_truoc_phut,
        googleSync: value.googleSync,
        ...(value.studyScope ? { studyScope: value.studyScope } : {}),
        ...(value.lesson ? { lesson: value.lesson } : {}),
        ...(value.ma_tai_lieu
          ? { ma_tai_lieu: value.ma_tai_lieu, trang_bat_dau: value.trang_bat_dau, trang_ket_thuc: value.trang_ket_thuc }
          : {}),
      };
      return calendarWrite(
        session ? `/lich-hoc/${session.ma_buoi_hoc}` : '/lich-hoc',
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
