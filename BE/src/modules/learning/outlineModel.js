import { createHash } from 'node:crypto';
import { AppError } from '../../shared/AppError.js';

export const outlineDigest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const leafSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'passageIds'],
  properties: {
    title: { type: 'string' },
    passageIds: { type: 'array', items: { type: 'string' } },
  },
};
export const outlineSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'sections'],
  properties: {
    title: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'units'],
        properties: {
          title: { type: 'string' },
          units: { type: 'array', items: leafSchema },
        },
      },
    },
  },
};

export function assembleOutline(value, groups) {
  const byId = new Map(groups.map((group) => [group.id, group])),
    used = new Set();
  const validTitle = (title) =>
    typeof title === 'string' && title.trim().length > 0 && title.length <= 150;
  if (!validTitle(value?.title) || !Array.isArray(value.sections) || !value.sections.length)
    throw new AppError(
      502,
      'INVALID_STUDY_OUTLINE',
      'Chưa sắp xếp được các phần kiến thức. Hãy thử lại.',
    );
  const sections = value.sections.map((section) => {
    if (!validTitle(section.title) || !Array.isArray(section.units) || !section.units.length)
      throw new AppError(502, 'INVALID_STUDY_OUTLINE', 'Cấu trúc kiến thức chưa hợp lệ.');
    const children = section.units.map((unit) => {
      if (
        !validTitle(unit.title) ||
        !Array.isArray(unit.passageIds) ||
        !unit.passageIds.length ||
        unit.passageIds.some((id) => !byId.has(id) || used.has(id)) ||
        new Set(unit.passageIds).size !== unit.passageIds.length
      )
        throw new AppError(
          502,
          'INVALID_STUDY_OUTLINE',
          'Các phần kiến thức bị trùng hoặc không khớp nguồn.',
        );
      unit.passageIds.forEach((id) => used.add(id));
      const origins = unit.passageIds.flatMap((id) => byId.get(id).origins);
      return {
        id: outlineDigest([...unit.passageIds].sort()).slice(0, 24),
        title: unit.title.trim(),
        origins,
        documentCount: new Set(origins.map((o) => o.documentId)).size,
      };
    });
    return {
      id: outlineDigest(children.map((child) => child.id).sort()).slice(0, 24),
      title: section.title.trim(),
      children,
    };
  });
  if (used.size !== groups.length)
    throw new AppError(
      502,
      'INVALID_STUDY_OUTLINE',
      'Cây kiến thức chưa bao quát đủ nội dung nguồn.',
    );
  return { title: value.title.trim(), mode: 'unified', modeLabel: 'Các phần kiến thức', sections };
}

export function outlineLearningRanges(sources, nodes) {
  return sources.flatMap((source) => {
    const ranges = nodes
      .flatMap((node) => node.origins)
      .filter(
        (origin) => origin.chunkId === source.chunkId && origin.documentId === source.documentId,
      )
      .map((origin) => ({ start: origin.start, end: origin.end }))
      .sort((a, b) => a.start - b.start);
    const merged = [];
    for (const range of ranges) {
      const last = merged.at(-1);
      if (last && (range.start <= last.end || !source.content.slice(last.end, range.start).trim()))
        last.end = Math.max(last.end, range.end);
      else merged.push({ ...range });
    }
    return merged.length ? [{ ...source, learningRanges: merged }] : [];
  });
}

export function nativeOutline(snapshot) {
  if (!snapshot.documents.every((doc) => doc.structure.sections.length)) return null;
  const groups = [],
    sections = [];
  for (const doc of snapshot.documents)
    for (const section of doc.structure.sections) {
      const units = [];
      for (const unit of section.children?.length ? section.children : [section]) {
        const origins = [];
        for (const source of snapshot.sources.filter((source) => source.documentId === doc.id)) {
          const pages = (source.pageMap || []).filter(
            (page) => page.page >= unit.pageFrom && page.page <= unit.pageTo,
          );
          if (!pages.length || !Number.isFinite(source.sourceStart)) continue;
          const start =
            Math.max(source.sourceStart, Math.min(...pages.map((page) => page.start))) -
            source.sourceStart;
          const end =
            Math.min(
              source.sourceStart + source.content.length,
              Math.max(...pages.map((page) => page.end)),
            ) - source.sourceStart;
          if (end > start)
            origins.push({
              chunkId: source.chunkId,
              documentId: doc.id,
              start,
              end,
              pageFrom: Math.max(source.pageFrom, unit.pageFrom),
              pageTo: Math.min(source.pageTo, unit.pageTo),
            });
        }
        if (!origins.length) continue;
        const id = outlineDigest([doc.id, unit.id, unit.title, unit.pageFrom, unit.pageTo]).slice(
          0,
          24,
        );
        groups.push({ id, text: `${section.title}. ${unit.title}`, origins });
        units.push({ title: unit.title, passageIds: [id] });
      }
      if (units.length) sections.push({ title: section.title, units });
    }
  return { groups, value: { title: snapshot.courseTitle, sections } };
}
