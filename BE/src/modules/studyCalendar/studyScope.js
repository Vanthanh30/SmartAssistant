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
        (origin) => origin.documentId === source.documentId && origin.chunkId === source.chunkId,
      );
    return {
      ...source,
      content: source.learningRanges
        .map((range) => source.content.slice(range.start, range.end))
        .join('\n\n'),
      pageFrom: Math.min(...origins.map((origin) => origin.pageFrom)),
      pageTo: Math.max(...origins.map((origin) => origin.pageTo)),
    };
  });
}

export function lessonWithinSelectedSources(lesson, sources) {
  return (
    Boolean(lesson?.resources?.length) &&
    lesson.resources.every((resource) => {
      const matched = sources.filter(
        (source) =>
          source.documentId === resource.documentId && resource.chunkIds.includes(source.chunkId),
      );
      return (
        resource.chunkIds.length > 0 &&
        resource.chunkIds.every((id) => matched.some((source) => source.chunkId === id)) &&
        resource.pageFrom >= Math.min(...matched.map((source) => source.pageFrom)) &&
        resource.pageTo <= Math.max(...matched.map((source) => source.pageTo))
      );
    })
  );
}

export async function scopedSession(input, sources, planLessons) {
  const duration = (new Date(input.end) - new Date(input.start)) / 60000;
  if (!Number.isInteger(duration) || duration < 15 || duration > 180)
    throw new AppError(
      422,
      'LESSON_DURATION',
      'Buổi học do AI chia nội dung cần dài từ 15 đến 180 phút.',
    );
  const [part] = await planLessons(
    {
      ...input.studyScope,
      courseId: input.courseId,
      goal: input.goal,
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
    documentId: primary.documentId,
    pageFrom: primary.pageFrom,
    pageTo: primary.pageTo,
    lesson: part.lesson,
  };
}
