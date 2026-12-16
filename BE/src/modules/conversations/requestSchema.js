import { z } from 'zod';
import { id } from '../../shared/idSchema.js';
export function conversationsRequestSchemas(config) {
  const createConversation = z
    .object({ tieu_de: z.string().trim().min(1).max(150).optional() })
    .strict();
  const renameConversation = z.object({ tieu_de: z.string().trim().min(1).max(150) }).strict();
  const formulaParams = z.object({
    ma_hoi_thoai: id,
    ma_luot_hoi_dap: id,
    blockId: z.string().regex(/^[a-f0-9]{24}$/),
  });
  const askQuestion = z
    .object({
      cau_hoi: z.string().trim().min(1).max(config.ASK_MAX_QUESTION_CHARS),
      requestId: z.uuid(),
      ma_buoi_hoc: id.optional(),
      danh_sach_ma_tai_lieu: z
        .array(id)
        .min(1)
        .max(50)
        .refine((v) => new Set(v).size === v.length)
        .optional(),
      answerMode: z.enum(['documents', 'auto', 'general']).default('auto'),
      pageScope: z
        .object({
          ma_tai_lieu: id,
          trang_bat_dau: z.number().int().positive(),
          trang_ket_thuc: z.number().int().positive(),
        })
        .strict()
        .refine((v) => v.trang_ket_thuc >= v.trang_bat_dau, {
          message: 'Khoảng trang không hợp lệ.',
        })
        .optional(),
      ma_luot_hoi_dap_tham_chieu: id.optional(),
      followupAction: z.enum(['explain', 'example', 'quiz']).optional(),
    })
    .strict()
    .refine((v) => Boolean(v.ma_luot_hoi_dap_tham_chieu) === Boolean(v.followupAction), {
      message: 'Hành động cần chỉ rõ câu trả lời tham chiếu.',
    })
    .refine((v) => !v.followupAction || v.answerMode === 'general', {
      message: 'Hành động kiến thức bổ sung cần chọn chế độ general.',
    });
  return { createConversation, renameConversation, formulaParams, askQuestion };
}
