import { z } from 'zod';
import { fullNameSchema, passwordSchema } from '../auth/schema.js';

export const profileSchema = z.object({ fullName: fullNameSchema }).strict();

export const changePasswordSchema = z
  .object({
    currentPassword: passwordSchema,
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .strict()
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Xác nhận mật khẩu mới không khớp.',
    path: ['confirmPassword'],
  });
