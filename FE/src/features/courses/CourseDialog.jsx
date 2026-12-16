import { useState, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../../components/Modal.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormField } from '../../components/FormField.jsx';
import { useAuth } from '../auth/useAuth.js';
import { courseSchema } from './schema.js';
import { Plus, Pencil } from 'lucide-react';
import { createCourse, updateCourse } from './api.js';
export function CourseDialog({ course, trigger, onSaved, compact = false }) {
  const [open, setOpen] = useState(false);
  const triggerButton = useRef(null);
  return <>
    {course && compact ? (
      <button type="button" className="course-edit" ref={triggerButton} onClick={() => setOpen(true)}>
        <Pencil size={15} aria-hidden="true"/>{trigger}
      </button>
    ) : (
      <Button variant={course ? undefined : 'primary'} ref={triggerButton} onClick={() => setOpen(true)}>
        {course ? <Pencil size={17} aria-hidden="true"/> : <Plus size={18} aria-hidden="true"/>}{trigger}
      </Button>
    )}
    {open && <CourseEditor course={course} onSaved={onSaved} close={() => { setOpen(false); queueMicrotask(() => triggerButton.current?.focus()); }} />}</>;
}
function CourseEditor({ course, close, onSaved }) {
  const { data: auth } = useAuth();
  const client = useQueryClient();
  const lock = useRef(false);
  const { register, handleSubmit, setError, formState: { errors } } = useForm({ resolver: zodResolver(courseSchema), defaultValues: { ten_mon_hoc: course?.ten_mon_hoc ?? '', mo_ta: course?.mo_ta ?? '' } });
  const mutation = useMutation({
    mutationFn: input => course ? updateCourse(course.ma_mon_hoc, input, auth.csrfToken) : createCourse(input, auth.csrfToken),
    onSuccess: async data => { client.setQueryData(['courses', 'detail', auth.user.ma_nguoi_dung, data.ma_mon_hoc], data); await client.invalidateQueries({ queryKey: ['courses', 'list'] }); onSaved?.(data); close(); },
    onError: error => { for (const [name, message] of Object.entries(error.fields ?? {})) setError(name, { message }); }
  });
  const submit = async input => {
    if (lock.current) return; lock.current = true;
    try { await mutation.mutateAsync(input); } catch { /* Display mutation error. */ } finally { lock.current = false; }
  };
  return <Modal open title={course ? 'Sửa môn học' : 'Tạo môn học'} description="Môn học chỉ thuộc tài khoản của bạn." onOpenChange={value => { if (!value && !mutation.isPending) close(); }}>
    <form onSubmit={event => { void handleSubmit(submit)(event); }} noValidate>
      <FormField label="Tên môn học" id="course-name" error={errors.ten_mon_hoc?.message}><input id="course-name" {...register("ten_mon_hoc")} aria-invalid={!!errors.ten_mon_hoc} aria-describedby={errors.ten_mon_hoc ? 'course-name-error' : undefined} /></FormField>
      <FormField label="Mô tả" id="course-description" error={errors.mo_ta?.message}><textarea id="course-description" {...register("mo_ta")} rows={4} aria-invalid={!!errors.mo_ta} /></FormField>
      {mutation.isError && <p role="alert" className="field-error">{mutation.error.message}</p>}
      <div className="actions"><button type="button" onClick={close} disabled={mutation.isPending}>Hủy</button><button className="primary" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Đang lưu…' : 'Lưu môn học'}</button></div>
    </form></Modal>;
}
