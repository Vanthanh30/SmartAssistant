import { json, missing } from '../../shared/repository.js';
import { AppError } from '../../shared/AppError.js';
import { createHash } from 'node:crypto';
export function sessionScopeFingerprint(resources) {
  if (!resources?.some((r) => r.textRanges)) return null;
  const rows = resources
    .map((r) => [
      String(r.ma_tai_lieu),
      r.trang_bat_dau,
      r.trang_ket_thuc,
      [...(r.chunkIds || [])].map(String).sort(),
      (r.textRanges || [])
        .map((t) => [String(t.ma_doan_tai_lieu), t.start, t.end])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0])) || a[1] - b[1]),
    ])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
export async function sessionChatScope(
  repo,
  ma_nguoi_dung,
  ma_mon_hoc,
  ma_buoi_hoc,
  danh_sach_ma_tai_lieu,
  ma_hoi_thoai,
) {
  if (!ma_buoi_hoc) return undefined;
  const row = await repo.session(ma_nguoi_dung, ma_buoi_hoc);
  if (String(row.ma_mon_hoc) !== String(ma_mon_hoc)) throw missing();
  const saved = json(row.dieu_kien_hoc)?.sessions?.[ma_buoi_hoc];
  if (ma_hoi_thoai && String(saved?.chatConversationId) !== String(ma_hoi_thoai))
    throw new AppError(
      422,
      'LESSON_CONVERSATION',
      'Hội thoại không thuộc buổi học này. Mở lại khung hỏi đáp trong buổi học.',
    );
  const resources =
    saved?.lesson?.resources ||
    (saved?.trang_bat_dau > 0 && saved.trang_ket_thuc >= saved.trang_bat_dau
      ? [
          {
            ma_tai_lieu: String(row.ma_tai_lieu),
            trang_bat_dau: saved.trang_bat_dau,
            trang_ket_thuc: saved.trang_ket_thuc,
            chunkIds: null,
          },
        ]
      : []);
  if (!resources.length)
    throw new AppError(422, 'LESSON_SCOPE', 'Buổi học chưa có phạm vi tài liệu để hỏi đáp.');
  if (danh_sach_ma_tai_lieu?.some((id) => !resources.some((r) => r.ma_tai_lieu === id)))
    throw new AppError(422, 'LESSON_SCOPE', 'Chỉ hỏi tài liệu thuộc buổi học này.');
  return resources.filter(
    (r) => !danh_sach_ma_tai_lieu || danh_sach_ma_tai_lieu.includes(r.ma_tai_lieu),
  );
}
export function sessionSqlScope(resources) {
  if (!resources) return { sql: '', args: [] };
  if (!resources.length) return { sql: ' AND 1=0', args: [] };
  const args = [];
  const parts = resources.map((r) => {
    args.push(r.ma_tai_lieu, r.trang_ket_thuc, r.trang_bat_dau, ...(r.chunkIds || []));
    return `(ch.ma_tai_lieu=? AND ch.trang_bat_dau<=? AND ch.trang_ket_thuc>=?${r.chunkIds?.length ? ` AND ch.ma_doan_tai_lieu IN (${r.chunkIds.map(() => '?').join(',')})` : ''})`;
  });
  return { sql: ` AND (${parts.join(' OR ')})`, args };
}
