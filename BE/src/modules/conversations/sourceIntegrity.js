import { createHash } from 'node:crypto';
import { json } from '../../shared/repository.js';

export const sourceFingerprint = (content, position) =>
  createHash('sha256')
    .update(JSON.stringify([content, position?.sourceStart, position?.pageMap]))
    .digest('hex');
export function clipSessionSource(source, resources) {
  if (!resources) return source;
  const ranges = resources.filter(
    (r) =>
      r.ma_tai_lieu === source.ma_tai_lieu &&
      (!r.chunkIds || r.chunkIds.includes(source.ma_doan_tai_lieu)),
  );
  const exact = ranges.some((r) => r.textRanges);
  if (
    !exact &&
    ranges.some(
      (r) => source.trang_bat_dau >= r.trang_bat_dau && source.trang_ket_thuc <= r.trang_ket_thuc,
    )
  )
    return source;
  if (exact) {
    if (!Number.isFinite(source.sourceStart) || !source.pageMap?.length) return null;
    const intervals = ranges
      .flatMap((r) => {
        const allowed = r.textRanges
          ? r.textRanges.filter((t) => t.ma_doan_tai_lieu === source.ma_doan_tai_lieu)
          : [{ start: source.sourceStart, end: source.sourceStart + source.noi_dung.length }];
        return allowed.flatMap((t) =>
          source.pageMap
            .filter((p) => p.page >= r.trang_bat_dau && p.page <= r.trang_ket_thuc)
            .map((p) => ({
              start: Math.max(source.sourceStart, p.start, t.start),
              end: Math.min(source.sourceStart + source.noi_dung.length, p.end, t.end),
            })),
        );
      })
      .filter((r) => r.end > r.start)
      .sort((a, b) => a.start - b.start);
    const merged = [];
    for (const interval of intervals) {
      const last = merged.at(-1);
      if (
        last &&
        (interval.start <= last.end ||
          !source.noi_dung
            .slice(last.end - source.sourceStart, interval.start - source.sourceStart)
            .trim())
      )
        last.end = Math.max(last.end, interval.end);
      else merged.push({ ...interval });
    }
    if (!merged.length) return null;
    const begin = merged[0].start,
      end = merged.at(-1).end;
    const pages = source.pageMap.filter((p) =>
      merged.some((r) => p.start < r.end && p.end > r.start),
    );
    return {
      ...source,
      noi_dung: maskScopedText(
        source.noi_dung.slice(begin - source.sourceStart, end - source.sourceStart),
        begin,
        merged,
      ),
      sourceStart: begin,
      pageMap: pages,
      trang_bat_dau: Math.min(...pages.map((p) => p.page)),
      trang_ket_thuc: Math.max(...pages.map((p) => p.page)),
      scopeSnapshot: source.scopeSnapshot || sourceFingerprint(source.noi_dung, source),
      scopeTextRanges: merged,
    };
  }
  const pages = (source.pageMap || []).filter((p) =>
    ranges.some((r) => p.page >= r.trang_bat_dau && p.page <= r.trang_ket_thuc),
  );
  if (!pages.length || !Number.isFinite(source.sourceStart)) return null;
  const begin = Math.max(source.sourceStart, Math.min(...pages.map((p) => p.start))),
    end = Math.min(
      source.sourceStart + source.noi_dung.length,
      Math.max(...pages.map((p) => p.end)),
    );
  // Never include an intervening page outside the authorized lesson range.
  if (source.pageMap.some((p) => p.start < end && p.end > begin && !pages.includes(p))) return null;
  if (end <= begin) return null;
  return {
    ...source,
    noi_dung: source.noi_dung.slice(begin - source.sourceStart, end - source.sourceStart),
    sourceStart: begin,
    pageMap: pages,
    trang_bat_dau: Math.min(...pages.map((p) => p.page)),
    trang_ket_thuc: Math.max(...pages.map((p) => p.page)),
    scopeSnapshot: sourceFingerprint(source.noi_dung, source),
  };
}
function maskScopedText(content, start, ranges) {
  let result = '',
    cursor = 0;
  for (const range of ranges) {
    const from = Math.max(0, range.start - start),
      to = Math.min(content.length, range.end - start);
    result += content.slice(cursor, from).replace(/[^\r\n]/g, ' ') + content.slice(from, to);
    cursor = to;
  }
  return result + content.slice(cursor).replace(/[^\r\n]/g, ' ');
}
export function matchesScopedSource(content, position, saved) {
  if (sourceFingerprint(content, position) !== saved.scopeSnapshot) return false;
  const offset = saved.sourceStart - position.sourceStart;
  const textRanges = saved.scopeTextRanges;
  if (
    textRanges &&
    (!Array.isArray(textRanges) ||
      !textRanges.length ||
      textRanges.some(
        (r, i) =>
          !Number.isInteger(r.start) ||
          !Number.isInteger(r.end) ||
          r.start < saved.sourceStart ||
          r.end > saved.sourceStart + saved.noi_dung.length ||
          r.end <= r.start ||
          (i && r.start < textRanges[i - 1].end),
      ))
  )
    return false;
  const expected = content.slice(offset, offset + saved.noi_dung.length);
  return (
    Number.isInteger(offset) &&
    offset >= 0 &&
    offset + saved.noi_dung.length <= content.length &&
    (textRanges ? maskScopedText(expected, saved.sourceStart, textRanges) : expected) ===
      saved.noi_dung &&
    saved.pageMap?.every((p) =>
      position.pageMap?.some((q) => JSON.stringify(p) === JSON.stringify(q)),
    )
  );
}

// Reuse the existing sourceDeleted flag/DTO to prevent opening a changed live PDF.
export function snapshotUnavailable(row) {
  const scoped = json(row.vi_tri_trich_dan) || {};
  if (scoped.scopeSnapshot)
    return Boolean(
      row.ngay_xoa ||
      row.trang_thai_tai_lieu_hien_tai !== 'SAN_SANG' ||
      (scoped.ma_bam_tap_tin && scoped.ma_bam_tap_tin !== row.ma_bam_tap_tin_hien_tai) ||
      !matchesScopedSource(row.noi_dung_hien_tai, json(row.vi_tri_tren_trang_hien_tai), {
        ...scoped,
        noi_dung: row.noi_dung_ngu_canh,
      }),
    );
  if (
    row.ngay_xoa ||
    row.trang_thai_tai_lieu_hien_tai !== 'SAN_SANG' ||
    row.noi_dung_hien_tai !== row.noi_dung_ngu_canh
  )
    return true;
  const saved = json(row.vi_tri_trich_dan) || {},
    current = json(row.vi_tri_tren_trang_hien_tai) || {};
  if (saved.ma_bam_tap_tin && saved.ma_bam_tap_tin !== row.ma_bam_tap_tin_hien_tai) return true;
  if (!Array.isArray(saved.pageMap) || !Array.isArray(current.pageMap)) return true;
  return (
    saved.sourceStart !== current.sourceStart ||
    JSON.stringify(saved.pageMap) !== JSON.stringify(current.pageMap)
  );
}
