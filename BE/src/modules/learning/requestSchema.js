import { z } from 'zod';
import { id } from '../../shared/idSchema.js';
import { generationInput, answersInput, quizAnswer } from './schema.js';
import { learningPolicy } from './policy.js';
export function learningRequestSchemas(config = {}) {
  const policy = learningPolicy(config);
  const createInput = generationInput
    .safeExtend({
      danh_sach_ma_tai_lieu: z.array(id).max(policy.maxDocuments).default([]),
      sourceMode: z.enum(['documents', 'general']).default('documents'),
      ma_hoi_thoai: id.optional(),
      ma_luot_hoi_dap_tham_chieu: id.optional(),
      trang_bat_dau: z.number().int().positive().optional(),
      trang_ket_thuc: z.number().int().positive().optional(),
      generationMode: z.literal('ai').default('ai'),
      forceNew: z.boolean().default(true),
      ma_buoi_hoc: id.optional(),
      topic: z.string().trim().min(1).max(150).optional(),
      topics: z.array(z.string().trim().min(1).max(150)).min(1).max(80).optional(),
      pageRanges: z
        .array(
          z.object({
            ma_tai_lieu: id.optional(),
            trang_bat_dau: z.number().int().positive(),
            trang_ket_thuc: z.number().int().positive(),
          }),
        )
        .min(1)
        .max(80)
        .optional(),
      strictTopicMatch: z.boolean().optional(),
      outlineFingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      unitIds: z
        .array(z.string().regex(/^[a-f0-9]{24}$/))
        .min(1)
        .refine((ids) => new Set(ids).size === ids.length)
        .optional(),
    })
    .superRefine((v, ctx) => {
      if (v.loai_bai !== 'quiz' && v.quizAnswerMode !== 'choice')
        ctx.addIssue({ code: 'custom', message: 'Chế độ tự nhập chỉ áp dụng cho quiz.' });
      if (v.quizAnswerMode === 'mixed' && v.count < 2)
        ctx.addIssue({
          code: 'custom',
          message: 'Quiz kết hợp cần ít nhất 2 câu để có cả hai hình thức.',
        });
      if (
        v.sourceMode === 'general'
          ? !v.ma_hoi_thoai ||
            !v.ma_luot_hoi_dap_tham_chieu ||
            v.danh_sach_ma_tai_lieu.length ||
            v.pageRanges ||
            v.trang_bat_dau ||
            v.trang_ket_thuc ||
            v.unitIds ||
            v.outlineFingerprint ||
            v.topics ||
            v.strictTopicMatch
          : !v.danh_sach_ma_tai_lieu.length || v.ma_hoi_thoai || v.ma_luot_hoi_dap_tham_chieu
      )
        ctx.addIssue({ code: 'custom', message: 'Nguồn tạo bộ học không hợp lệ.' });
      if (
        Boolean(v.unitIds) !== Boolean(v.outlineFingerprint) ||
        (v.unitIds && (v.ma_buoi_hoc || v.pageRanges || v.trang_bat_dau))
      )
        ctx.addIssue({ code: 'custom', message: 'Phạm vi kiến thức không hợp lệ.' });
      if (
        (v.trang_bat_dau === undefined) !== (v.trang_ket_thuc === undefined) ||
        (v.trang_bat_dau && v.trang_ket_thuc < v.trang_bat_dau)
      )
        ctx.addIssue({ code: 'custom', message: 'Khoảng trang không hợp lệ.' });
    });
  const confirmAnswer = z
    .object({
      ma_cau_hoi: id,
      tra_loi_nguoi_dung: quizAnswer.optional(),
      muc_do_ghi_nho: z.enum(['again', 'hard', 'good', 'easy']).optional(),
    })
    .strict();
  const submitAnswers = answersInput.safeExtend({
    answers: z.array(answersInput.shape.answers.element).max(29),
  });
  const outlineInput = z
    .object({
      danh_sach_ma_tai_lieu: z
        .array(id)
        .min(1)
        .max(policy.maxDocuments)
        .refine((ids) => new Set(ids).size === ids.length),
    })
    .strict();
  return { createInput, confirmAnswer, submitAnswers, outlineInput };
}
