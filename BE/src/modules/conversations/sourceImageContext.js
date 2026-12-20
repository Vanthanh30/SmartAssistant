import { cloudBuffer } from '../../integrations/cloudinary.js';
import { sourceFor } from './presentation.js';

// Only freshly authorized source crops may accompany an example request.
// The cloud loader checks the stored image hash and size before returning bytes.
export async function sourceImageContext(config, blocks, sources, { load = cloudBuffer } = {}) {
  const images = [],
    parts = [];
  for (const block of blocks.slice(0, 6)) {
    const source = sources.find(
      (s) =>
        s.ma_tai_lieu === block.source?.ma_tai_lieu &&
        s.ma_doan_tai_lieu === block.source?.ma_doan_tai_lieu,
    );
    const span = source && sourceFor(block.source.anchor, [source]);
    if (!span || !block.cloudImage?.sha256) continue;
    const asset = block.cloudImage;
    const bytes = await load(config, {
      public_id: asset.publicId,
      resource_type: 'image',
      format: asset.format || 'png',
      cloud_name: config.CLOUDINARY_CLOUD_NAME,
      state: 'uploaded',
      sha256: asset.sha256,
      size_bytes: asset.sizeBytes,
    });
    images.push({ id: block.id, ...span });
    parts.push(
      {
        type: 'input_text',
        text: `Ảnh nguồn ${block.id}, đoạn ${source.ma_doan_tai_lieu}, trang ${span.trang_bat_dau}`,
      },
      { type: 'input_image', image_url: `data:image/png;base64,${bytes.toString('base64')}` },
    );
  }
  return { images, parts };
}
