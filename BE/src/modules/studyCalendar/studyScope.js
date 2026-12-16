import { AppError } from '../../shared/AppError.js';
import { outlineLearningRanges } from '../learning/outlineModel.js';

// Resolve only server-owned outline origins. Do not widen disjoint selections
// into all intervening text just because they occupy the same PDF/chunk.
export function selectedCalendarSources(sources, nodes) {
  if (!nodes) return sources;
  return outlineLearningRanges(sources, nodes).map((source) => {
    const origins = nodes
      .flatMap((node) => node.origins)
      .filter(
        (origin) =>
          origin.ma_tai_lieu === source.ma_tai_lieu &&
          origin.ma_doan_tai_lieu === source.ma_doan_tai_lieu,
      );
    return {
      ...source,
      noi_dung: source.learningRanges
        .map((range) => source.noi_dung.slice(range.start, range.end))
        .join('\n\n'),
      trang_bat_dau: Math.min(...origins.map((origin) => origin.trang_bat_dau)),
      trang_ket_thuc: Math.max(...origins.map((origin) => origin.trang_ket_thuc)),
    };
  });
}

export function lessonWithinSelectedSources(lesson, sources) {
  return (
    Boolean(lesson?.resources?.length) &&
    lesson.resources.every((resource) => {
      const matched = sources.filter(
        (source) =>
          source.ma_tai_lieu === resource.ma_tai_lieu &&
          resource.chunkIds.includes(source.ma_doan_tai_lieu),
      );
      return (
        resource.chunkIds.length > 0 &&
        resource.chunkIds.every((id) => matched.some((source) => source.ma_doan_tai_lieu === id)) &&
        resource.trang_bat_dau >= Math.min(...matched.map((source) => source.trang_bat_dau)) &&
        resource.trang_ket_thuc <= Math.max(...matched.map((source) => source.trang_ket_thuc))
      );
    })
  );
}

export async function scopedSession(input, sources, planLessons) {
  const duration = (new Date(input.ket_thuc_luc) - new Date(input.bat_dau_luc)) / 60000;
  if (!Number.isInteger(duration) || duration < 15 || duration > 180)
    throw new AppError(
      422,
      'LESSON_DURATION',
      'Buổi học do AI chia nội dung cần dài từ 15 đến 180 phút.',
    );
  const [part] = await planLessons(
    {
      ...input.studyScope,
      ma_mon_hoc: input.ma_mon_hoc,
      noi_dung_can_hoc: input.noi_dung_can_hoc,
      sessions: 1,
      duration,
      fullCoverageRequired: true,
    },
    sources,
  );
  if (!part?.lesson?.resources?.length)
    throw new AppError(502, 'INVALID_LESSON_PLAN', 'Chưa tạo được nội dung cho các phần đã chọn.');
  const primary = part.lesson.resources[0];
  return {
    ...input,
    ma_tai_lieu: primary.ma_tai_lieu,
    trang_bat_dau: primary.trang_bat_dau,
    trang_ket_thuc: primary.trang_ket_thuc,
    lesson: part.lesson,
  };
}
