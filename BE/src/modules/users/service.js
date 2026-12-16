import {
  cloudBuffer,
  uploadCloudBuffer,
  cloudPublicId,
  cloudEnabled,
  destroyCloudAsset,
} from '../../integrations/cloudinary.js';
import sharp from 'sharp';
import bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { AppError } from '../../shared/AppError.js';
import { userDto } from './dto.js';
import { evaluateOverview } from './overviewEvaluator.js';
const allowed = {
  jpeg: { mime: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
  png: { mime: 'image/png', extensions: ['.png'] },
  webp: { mime: 'image/webp', extensions: ['.webp'] },
};

export function userService(repository, config) {
  return {
    async profile(id) {
      return userDto(await repository.get(id));
    },
    async overview(id) {
      const data = await repository.overview(id);
      return {
        ...data,
        aiEvaluation: await evaluateOverview(data, config),
      };
    },
    async update(id, input) {
      return userDto(await repository.updateName(id, input.ho_ten));
    },
    async changePassword(id, input) {
      const creds = await repository.getCredentials(id);
      if (!creds) throw new AppError(404, 'NOT_FOUND');
      const matched = await bcrypt.compare(input.mat_khau_hien_tai, creds.mat_khau);
      if (!matched) throw new AppError(401, 'INVALID_CURRENT_PASSWORD');
      if (input.mat_khau_hien_tai === input.mat_khau_moi) {
        throw new AppError(422, 'SAME_PASSWORD');
      }
      const hashed = await bcrypt.hash(input.mat_khau_moi, config.BCRYPT_ROUNDS || 12);
      await repository.updatePassword(id, hashed);
      return { updated: true };
    },
    async uploadAvatar(id, file) {
      if (!file) throw new AppError(422, 'AVATAR_REQUIRED');
      let output;
      try {
        const image = sharp(file.buffer, { limitInputPixels: 16000000, failOn: 'warning' });
        const metadata = await image.metadata();
        const kind = allowed[metadata.format];
        if (
          !kind ||
          kind.mime !== file.mimetype ||
          !kind.extensions.includes(extname(file.originalname).toLowerCase()) ||
          (metadata.pages ?? 1) !== 1
        ) {
          throw new Error('Invalid avatar type');
        }
        // Full decode and re-encode strips EXIF/ICC and avoids serving original bytes.
        output = await image
          .rotate()
          .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 85 })
          .toBuffer();
      } catch {
        throw new AppError(422, 'INVALID_AVATAR');
      }
      const key = `${randomUUID()}.webp`;
      if (!cloudEnabled(config)) throw new AppError(503, 'CLOUDINARY_NOT_CONFIGURED');
      const sha256 = createHash('sha256').update(output).digest('hex');

      try {
        await uploadCloudBuffer(
          config,
          {
            public_id: cloudPublicId(config, key, 'avatars'),
            cloud_name: config.CLOUDINARY_CLOUD_NAME,
            resource_type: 'image',
            size_bytes: output.length,
            sha256,
          },
          output,
        );
        await repository.replaceAvatar(id, cloudPublicId(config, key, 'avatars'));
      } catch (error) {
        if (!error.commitOutcomeUnknown)
          await destroyCloudAsset(config, {
            public_id: cloudPublicId(config, key, 'avatars'),
            cloud_name: config.CLOUDINARY_CLOUD_NAME,
            resource_type: 'image',
          }).catch(() => {});
        throw error;
      }
      return this.profile(id);
    },
    async avatar(id) {
      const user = await repository.get(id);
      if (!user.anh_dai_dien) throw new AppError(404, 'AVATAR_NOT_FOUND');
      const asset = {
        public_id: user.anh_dai_dien,
        cloud_name: config.CLOUDINARY_CLOUD_NAME,
        resource_type: 'image',
        state: 'uploaded',
      };
      return cloudBuffer(config, asset);
    },
  };
}
