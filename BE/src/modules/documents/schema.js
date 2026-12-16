import { z } from 'zod';
const id = z
  .string()
  .regex(/^[1-9][0-9]{0,19}$/)
  .pipe(z.string().refine((v) => BigInt(v) <= 18446744073709551615n, 'ID không hợp lệ.'));
export const documentIdSchema = z.object({ ma_tai_lieu: id });
