import { z } from 'zod';
import { id } from '../../shared/idSchema.js';
export function documentsRequestSchemas() {
  const chunkParams = z.object({ ma_tai_lieu: id, ma_doan_tai_lieu: id });
  return { chunkParams };
}
