import { sourceRepository } from '../conversations/sourceRepository.js';
import { studyAssistantRepository } from '../../shared/repository.js';
import { cloudBuffer } from '../../integrations/cloudinary.js';
export function sourceService(pool, config) {
  return {
    async chunk(ma_nguoi_dung, ma_tai_lieu, ma_doan_tai_lieu) {
      const rows = await studyAssistantRepository(pool).chunks(ma_nguoi_dung, ma_tai_lieu);
      const ch = rows.find((c) => String(c.ma_doan_tai_lieu) === ma_doan_tai_lieu);
      return ch;
    },
    async formula(ma_nguoi_dung, ids) {
      await studyAssistantRepository(pool).conversation(ma_nguoi_dung, ids.ma_hoi_thoai);
      const [rows] = await sourceRepository.answerPayload(pool, [
        ids.ma_luot_hoi_dap,
        ids.ma_hoi_thoai,
      ]);
      const payload = rows[0]?.noi_dung_tra_loi;
      const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
      const block = data?.blocks?.find((b) => b.id === ids.blockId);
      if (!block?.cloudImage) return null;
      const a = block.cloudImage,
        bytes = await cloudBuffer(config, {
          public_id: a.publicId,
          resource_type: 'image',
          format: a.format || 'png',
          cloud_name: config.CLOUDINARY_CLOUD_NAME,
          state: 'uploaded',
          sha256: a.sha256,
          size_bytes: a.sizeBytes,
        });
      return bytes;
    },
  };
}
