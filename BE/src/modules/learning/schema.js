import { z } from 'zod';
export const quizAnswer = z
  .union([
    z.number().int().min(0).max(3),
    z
      .string()
      .max(4000)
      .transform((v) => v.normalize('NFC').trim()),
  ])
  .nullable();
const id = z
  .string()
  .regex(/^[1-9][0-9]{0,19}$/)
  .refine((v) => BigInt(v) <= 18446744073709551615n);
export const generationInput = z
  .object({
    requestId: z.uuid(),
    loai_bai: z.enum(['quiz', 'flashcards']),
    quizAnswerMode: z.enum(['choice', 'text', 'mixed']).default('choice'),
    ten_bai_on_tap: z
      .string()
      .transform((v) => v.trim().normalize('NFC'))
      .refine((v) => [...v].length <= 150, { message: 'Tiêu đề tối đa 150 ký tự.' })
      .optional()
      .default(''),
    count: z.number().int().min(1).max(29),
    danh_sach_ma_tai_lieu: z.array(id).min(1),
  })
  .strict()
  .refine((v) => new Set(v.danh_sach_ma_tai_lieu).size === v.danh_sach_ma_tai_lieu.length, {
    message: 'Không chọn trùng tài liệu.',
  });
export const startInput = z.object({ requestId: z.uuid() }).strict();
export const answersInput = z
  .object({
    answers: z
      .array(z.object({ ma_cau_hoi: id, tra_loi_nguoi_dung: quizAnswer }).strict())
      .min(1)
      .max(29),
  })
  .strict();
