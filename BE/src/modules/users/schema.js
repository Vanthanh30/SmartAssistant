import { z } from 'zod';
import { fullNameSchema, passwordSchema } from '../auth/schema.js';

export const profileSchema = z.object({ ho_ten: fullNameSchema }).strict();

export const changePasswordSchema = z
  .object({
    mat_khau_hien_tai: passwordSchema,
    mat_khau_moi: passwordSchema,
    xac_nhan_mat_khau: z.string(),
  })
  .strict()
  .refine((v) => v.mat_khau_moi === v.xac_nhan_mat_khau, {
    message: 'Xác nhận mật khẩu mới không khớp.',
    path: ['xac_nhan_mat_khau'],
  });
