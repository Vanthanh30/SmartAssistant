import { documentOutlineEntries } from '../documents/documentOverview.js';
import { cleanDocumentText } from '../conversations/documentAnswer.js';

const key = (value = '') =>
  cleanDocumentText(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()
    .replace(/^\s*(?:\d+(?:\.\d+)*|[ivxlcdm]+)[.)]?\s+/u, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// Use headings verified against the complete authorized corpus. A section
// continues through later chunks until the next heading of equal/higher rank.
export function lessonSections(sources) {
  // Selected outline origins can concatenate disjoint passages. They retain
  // learningRanges rather than a single absolute offset; do not infer wider
  // document sections from that transformed text.
  sources = sources.filter((source) => !source.learningRanges);
  const sections = [];
  for (const entry of documentOutlineEntries(sources)) {
    const source = sources.find(
      (s) =>
        s.ma_doan_tai_lieu === entry.evidence.ma_doan_tai_lieu &&
        s.ma_tai_lieu === entry.ma_tai_lieu,
    );
    if (!source || !Number.isFinite(source.sourceStart)) continue;
    const lines = [...source.noi_dung.matchAll(/[^\n]+/gu)];
    let start;
    for (let i = 0; i < lines.length && start === undefined; i++) {
      for (let width = 1; width <= 4 && i + width <= lines.length; width++) {
        if (
          key(
            lines
              .slice(i, i + width)
              .map((line) => line[0])
              .join(' '),
          ) !== key(entry.title)
        )
          continue;
        const offset = source.sourceStart + lines[i].index;
        if (
          source.pageMap?.length &&
          !source.pageMap.some(
            (p) => p.page === entry.trang_bat_dau && p.start <= offset && p.end > offset,
          )
        )
          continue;
        start = offset;
        break;
      }
    }
    if (start === undefined) continue;
    if (!sections.some((s) => s.ma_tai_lieu === entry.ma_tai_lieu && s.start === start))
      sections.push({
        title: entry.title,
        ma_tai_lieu: entry.ma_tai_lieu,
        start,
        rank: entry.child ? 2 : 1,
      });
  }
  for (const group of Map.groupBy(sections, (s) => s.ma_tai_lieu).values()) {
    group.sort((a, b) => a.start - b.start);
    const document = sources.filter((s) => s.ma_tai_lieu === group[0].ma_tai_lieu);
    const documentEnd = Math.max(...document.map((s) => s.sourceStart + s.noi_dung.length));
    group.forEach((section, index) => {
      section.end =
        group.slice(index + 1).find((next) => next.rank <= section.rank)?.start ?? documentEnd;
      const parts = document.flatMap((source) => {
        const start = Math.max(section.start, source.sourceStart);
        const end = Math.min(section.end, source.sourceStart + source.noi_dung.length);
        if (end <= start) return [];
        const text = source.noi_dung.slice(start - source.sourceStart, end - source.sourceStart);
        if (!text.trim()) return [];
        const pages = (source.pageMap || [])
          .filter((page) => {
            const from = Math.max(start, page.start) - source.sourceStart;
            const to = Math.min(end, page.end) - source.sourceStart;
            return to > from && source.noi_dung.slice(from, to).trim();
          })
          .map((p) => p.page);
        return [
          {
            id: source.ma_doan_tai_lieu,
            weight: text.trim().length,
            pages: pages.length ? pages : [source.trang_bat_dau, source.trang_ket_thuc],
          },
        ];
      });
      section.chunkIds = [...new Set(parts.map((p) => p.id))];
      section.weight = parts.reduce((sum, p) => sum + p.weight, 0);
      section.trang_bat_dau = Math.min(...parts.flatMap((p) => p.pages));
      section.trang_ket_thuc = Math.max(...parts.flatMap((p) => p.pages));
    });
  }
  return sections.filter((s) => s.chunkIds.length);
}

const matchesTitle = (section, title) =>
  [section.title, ...section.title.split(/\s+[-–—]\s+/u)].some(
    (alias) => key(alias) === key(title),
  );

export function requiredLessonSections(
  topics,
  sources,
  selectedIds,
  sections = lessonSections(sources),
) {
  const documents = new Set(
    sources.filter((s) => selectedIds.includes(s.ma_doan_tai_lieu)).map((s) => s.ma_tai_lieu),
  );
  return (topics || []).flatMap((topic) => {
    const matches = sections.filter(
      (s) => documents.has(s.ma_tai_lieu) && matchesTitle(s, topic.title),
    );
    if (matches.length <= 1) return matches;
    const anchored = matches.filter((s) => s.chunkIds.some((id) => selectedIds.includes(id)));
    return anchored.length === 1 ? anchored : [];
  });
}

export function completeLessonSources(topics, sources, selectedIds, sections) {
  const required = requiredLessonSections(topics, sources, selectedIds, sections);
  const ids = new Set([...selectedIds, ...required.flatMap((s) => s.chunkIds)]);
  return sources.filter((s) => ids.has(s.ma_doan_tai_lieu));
}

// Page ranges are for the PDF reader. Exact character intervals are the
// authority for retrieval and question generation when a page mixes topics.
export function lessonTopicResources(topics, sources, resources, sections) {
  const ids = resources.flatMap((r) => r.chunkIds);
  const required = requiredLessonSections(topics, sources, ids, sections);
  return [...new Set(resources.map((r) => r.ma_tai_lieu))].flatMap((document) => {
    const units = required.filter((s) => s.ma_tai_lieu === document);
    if (!units.length) return resources.filter((r) => r.ma_tai_lieu === document);
    const textRanges = [];
    const pages = new Set();
    for (const source of sources.filter((s) => s.ma_tai_lieu === document)) {
      const intervals = units
        .map((s) => ({
          start: Math.max(s.start, source.sourceStart),
          end: Math.min(s.end, source.sourceStart + source.noi_dung.length),
        }))
        .filter(
          (r) =>
            r.end > r.start &&
            source.noi_dung.slice(r.start - source.sourceStart, r.end - source.sourceStart).trim(),
        )
        .sort((a, b) => a.start - b.start);
      const merged = [];
      for (const interval of intervals) {
        const last = merged.at(-1);
        if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
        else merged.push({ ...interval });
      }
      for (const interval of merged) {
        textRanges.push({ ma_doan_tai_lieu: source.ma_doan_tai_lieu, ...interval });
        for (const p of source.pageMap || [])
          if (
            p.start < interval.end &&
            p.end > interval.start &&
            source.noi_dung
              .slice(
                Math.max(p.start, interval.start) - source.sourceStart,
                Math.min(p.end, interval.end) - source.sourceStart,
              )
              .trim()
          )
            pages.add(p.page);
      }
    }
    if (!textRanges.length || !pages.size)
      return resources.filter((r) => r.ma_tai_lieu === document);
    return [
      {
        ma_tai_lieu: document,
        ten_tai_lieu: resources.find((r) => r.ma_tai_lieu === document).ten_tai_lieu,
        trang_bat_dau: Math.min(...pages),
        trang_ket_thuc: Math.max(...pages),
        chunkIds: [...new Set(textRanges.map((r) => r.ma_doan_tai_lieu))],
        textRanges,
      },
    ];
  });
}

export function lessonTopicGaps(lesson, sources) {
  const selectedIds = (lesson.resources || []).flatMap((r) => r.chunkIds || []);
  const required = requiredLessonSections(lesson.topics, sources, selectedIds);
  const gaps = required.flatMap((section) => {
    const covered = section.chunkIds.every((id) => {
      const source = sources.find(
        (s) => s.ma_tai_lieu === section.ma_tai_lieu && s.ma_doan_tai_lieu === id,
      );
      const from = Math.max(section.trang_bat_dau, source.trang_bat_dau);
      const to = Math.min(section.trang_ket_thuc, source.trang_ket_thuc);
      const intervals = lesson.resources
        .filter((r) => r.ma_tai_lieu === section.ma_tai_lieu)
        .flatMap((r) => r.textRanges || [])
        .filter((r) => r.ma_doan_tai_lieu === id)
        .sort((a, b) => a.start - b.start);
      let end = Math.max(section.start, source.sourceStart);
      for (const interval of intervals)
        if (interval.start <= end) end = Math.max(end, interval.end);
      if (end < Math.min(section.end, source.sourceStart + source.noi_dung.length)) return false;
      return Array.from({ length: to - from + 1 }, (_, i) => from + i).every((page) =>
        lesson.resources.some(
          (r) =>
            r.ma_tai_lieu === section.ma_tai_lieu &&
            r.chunkIds.includes(id) &&
            r.trang_bat_dau <= page &&
            r.trang_ket_thuc >= page,
        ),
      );
    });
    return covered
      ? []
      : [
          {
            title: section.title,
            ma_tai_lieu: section.ma_tai_lieu,
            trang_bat_dau: section.trang_bat_dau,
            trang_ket_thuc: section.trang_ket_thuc,
            chunkIds: section.chunkIds,
          },
        ];
  });
  for (const resource of lesson.resources || []) {
    const units = required.filter((s) => s.ma_tai_lieu === resource.ma_tai_lieu);
    if (!units.length) continue;
    for (const id of resource.chunkIds) {
      const source = sources.find(
        (s) => s.ma_doan_tai_lieu === id && s.ma_tai_lieu === resource.ma_tai_lieu,
      );
      const actual = (resource.textRanges || []).filter((r) => r.ma_doan_tai_lieu === id);
      const expected = source
        ? units
            .map((s) => ({
              start: Math.max(s.start, source.sourceStart),
              end: Math.min(s.end, source.sourceStart + source.noi_dung.length),
            }))
            .filter((r) => r.end > r.start)
            .sort((a, b) => a.start - b.start)
        : [];
      if (
        !actual.length ||
        actual.some((range) => {
          let end = range.start;
          for (const interval of expected)
            if (interval.start <= end) end = Math.max(end, interval.end);
          return end < range.end;
        })
      )
        gaps.push({
          ma_tai_lieu: resource.ma_tai_lieu,
          chunkIds: [id],
          title: 'Phạm vi văn bản ngoài các chủ đề được giao',
          reason: 'outside_assigned_topics',
        });
    }
  }
  return gaps;
}
