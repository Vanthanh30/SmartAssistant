import { cleanDocumentText } from './documentAnswer.js';
import { normalizeConceptText } from './queryTerms.js';
import { sourceFingerprint } from './sourceIntegrity.js';
import { documentOutlineEntries } from '../documents/documentOverview.js';

const labels =
  '(?:chuong|chapters?|phan|parts?|bai(?: giang)?|lessons?|units?|lectures?|weeks?|chu de|chuyen de|topics?|modules?|muc|sections?)';
const identifier = '(?:\\d+(?:\\.\\d+)*|[ivxlcdm]+)';
const level = { part: 10, chapter: 20, module: 30, topic: 40, lesson: 50, section: 60 };
const kindFor = (label) =>
  /^(?:chuong|chapters?)$/u.test(label)
    ? 'chapter'
    : /^(?:phan|parts?)$/u.test(label)
      ? 'part'
      : /^(?:chu de|chuyen de|topics?)$/u.test(label)
        ? 'topic'
        : /^modules?$/u.test(label)
          ? 'module'
          : /^(?:muc|sections?)$/u.test(label)
            ? 'section'
            : 'lesson';
const fold = (value) => normalizeConceptText(value).replace(/\s+/gu, ' ').trim();

function normalizedId(value) {
  if (/^\d/u.test(value)) return value.split('.').map(Number).join('.');
  const numbers = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let result = 0;
  for (let i = 0; i < value.length; i++)
    result +=
      numbers[value[i]] < (numbers[value[i + 1]] || 0) ? -numbers[value[i]] : numbers[value[i]];
  return String(result);
}

// Scope is independent of intent: a chapter can be summarized, compared,
// explained, or used to generate examples without becoming the entire PDF.
export function questionSectionScope(question) {
  const text = fold(question || '');
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(${labels})\\s*(?:(?:thu|so|number|no\\.?)\\s*)?(${identifier})(?![\\p{L}\\p{N}]|\\.\\d)`,
    'gu',
  );
  const selectors = [];
  let invalidRange = false;
  for (const match of text.matchAll(pattern)) {
    const kind = kindFor(match[1]);
    let previous = match[2],
      rest = text.slice(match.index + match[0].length);
    selectors.push({ kind, id: previous, normalizedId: normalizedId(previous) });
    const continuation = new RegExp(
      `^\\s*(,|va|and|&|[-–—]|den|to)\\s*(${identifier})(?![\\p{L}\\p{N}]|\\.\\d)`,
      'u',
    );
    for (let item = rest.match(continuation); item; item = rest.match(continuation)) {
      const next = item[2];
      if (/^(?:[-–—]|den|to)$/u.test(item[1])) {
        const from = normalizedId(previous).split('.').map(Number),
          to = normalizedId(next).split('.').map(Number);
        const prefix = from.slice(0, -1).join('.');
        if (
          from.length !== to.length ||
          prefix !== to.slice(0, -1).join('.') ||
          to.at(-1) <= from.at(-1) ||
          to.at(-1) - from.at(-1) > 20
        )
          invalidRange = true;
        else
          for (let value = from.at(-1) + 1; value <= to.at(-1); value++) {
            const id = [...from.slice(0, -1), value].join('.');
            selectors.push({ kind, id, normalizedId: id });
          }
      } else selectors.push({ kind, id: next, normalizedId: normalizedId(next) });
      previous = next;
      rest = rest.slice(item[0].length);
    }
  }
  // A reference to a generated exercise is not an uploaded lesson selector.
  if (
    selectors.every((selector) => selector.kind === 'lesson') &&
    /(?:^|\b)(?:giai(?! thich)|dap an|loi giai|lam|tinh|solve|answer|exercise|problem)\b/u.test(
      text,
    )
  )
    return null;
  if (!selectors.length) return null;
  const unique = [
    ...new Map(
      selectors.map((selector) => [`${selector.kind}:${selector.normalizedId}`, selector]),
    ).values(),
  ];
  return {
    selectors: unique,
    originalQuestion: question,
    ...(invalidRange ? { invalidRange: true } : {}),
    mode: new Set(unique.map((selector) => selector.kind)).size > 1 ? 'intersection' : 'union',
  };
}

function heading(line) {
  const text = fold(cleanDocumentText(line)).replace(/^#{1,6}\s*/u, '');
  const explicit = text.match(
    new RegExp(
      `^(${labels})\\s*(?:thu\\s+|so\\s+)?(${identifier})(?![\\p{L}\\p{N}]|\\.\\d)(?:\\s*[.):–—-]\\s*|\\s+|$)(.*)$`,
      'u',
    ),
  );
  if (explicit)
    return {
      kind: kindFor(explicit[1]),
      identifier: explicit[2],
      normalizedId: normalizedId(explicit[2]),
      title: cleanDocumentText(line).trim(),
    };
  const numbered = text.match(/^(\d+(?:\.\d+)*|[ivxlcdm]+)[.)]?\s+([\p{L}][^=≈∝?]{3,120})$/u);
  if (!numbered) return null;
  return {
    kind: 'section',
    identifier: numbered[1],
    normalizedId: normalizedId(numbered[1]),
    title: cleanDocumentText(line).trim(),
  };
}

function inventory(sources) {
  const groups = Map.groupBy(sources, (source) => source.ma_tai_lieu);
  const documents = [];
  const verified = documentOutlineEntries(sources);
  for (const [ma_tai_lieu, chunks] of groups) {
    const ordered = [...chunks].sort(
      (a, b) =>
        (a.sourceStart ?? a.thu_tu_doan ?? a.trang_bat_dau) -
        (b.sourceStart ?? b.thu_tu_doan ?? b.trang_bat_dau),
    );
    const anchors = new Map(),
      pageText = new Map();
    for (const source of ordered) {
      if (!Number.isFinite(source.sourceStart)) continue;
      const positions = source.pageMap?.length
        ? source.pageMap
        : [
            {
              page: source.trang_bat_dau,
              start: source.sourceStart,
              end: source.sourceStart + source.noi_dung.length,
            },
          ];
      for (const page of positions) {
        const start = Math.max(0, page.start - source.sourceStart);
        const end = Math.min(source.noi_dung.length, page.end - source.sourceStart);
        if (end > start)
          pageText.set(
            page.page,
            (pageText.get(page.page) || '') + '\n' + source.noi_dung.slice(start, end),
          );
      }
    }
    const tocPages = new Set(
      [...pageText]
        .filter(([, text]) =>
          cleanDocumentText(text)
            .split(/\r?\n/u)
            .some((line) => /^(?:muc luc|table of contents|contents)\s*[:.]?$/u.test(fold(line))),
        )
        .map(([page]) => page),
    );
    for (const source of ordered) {
      if (!Number.isFinite(source.sourceStart)) continue;
      for (const match of source.noi_dung.matchAll(/[^\r\n]+/gu)) {
        const parsed = heading(match[0]);
        if (!parsed) continue;
        const offset = source.sourceStart + match.index;
        const page =
          source.pageMap?.find((item) => item.start <= offset && item.end > offset)?.page ??
          source.trang_bat_dau;
        if (tocPages.has(page)) continue;
        // A TOC line is an index entry, not the beginning of its content.
        if (/\.{2,}|…|\s\d+\s*$/u.test(match[0]) && /\.{2,}|…/u.test(match[0])) continue;
        anchors.set(`${offset}:${parsed.kind}`, {
          ...parsed,
          ma_tai_lieu,
          offset,
          page,
          rank: level[parsed.kind] + parsed.normalizedId.split('.').length - 1,
          quote: match[0],
        });
      }
    }
    // The shared inventory verifies unnumbered major banners in the current
    // raw content too (appendices, special topics, slide headings). They are
    // boundaries even when they have no selector such as "Chapter 7".
    for (const entry of verified.filter((entry) => entry.ma_tai_lieu === ma_tai_lieu)) {
      if (tocPages.has(entry.trang_bat_dau)) continue;
      const source = ordered.find(
        (source) => source.ma_doan_tai_lieu === entry.evidence.ma_doan_tai_lieu,
      );
      if (!source || !Number.isFinite(source.sourceStart)) continue;
      const target = fold(entry.shortTitle || entry.title).replace(/\s/gu, '');
      const lines = [...entry.evidence.quote.matchAll(/[^\r\n]+/gu)];
      let localOffset = null;
      for (let width = 1; width <= 4 && localOffset === null; width++) {
        for (let index = 0; index + width <= lines.length; index++) {
          const text = lines
            .slice(index, index + width)
            .map((line) => line[0])
            .join('\n');
          if (fold(cleanDocumentText(text)).replace(/\s/gu, '').includes(target)) {
            localOffset = lines[index].index;
            break;
          }
        }
      }
      if (localOffset === null) continue;
      const quote = entry.evidence.quote.slice(localOffset);
      const offsets = [
        ...source.noi_dung.matchAll(
          new RegExp(quote.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'gu'),
        ),
      ]
        .map((match) => source.sourceStart + match.index)
        .filter(
          (offset) =>
            !source.pageMap?.length ||
            source.pageMap.some(
              (page) =>
                page.page === entry.trang_bat_dau && page.start <= offset && page.end > offset,
            ),
        );
      const offset = offsets[0];
      if (
        !Number.isFinite(offset) ||
        [...anchors.values()].some((anchor) => anchor.offset === offset)
      )
        continue;
      anchors.set(`${offset}:outline`, {
        ma_tai_lieu,
        offset,
        page: entry.trang_bat_dau,
        kind: 'outline',
        normalizedId: null,
        title: entry.title,
        quote,
        rank: entry.child ? level.lesson : level.chapter,
      });
    }
    const all = [...anchors.values()].sort((a, b) => a.offset - b.offset);
    // Ignore repeated page headers inside the same section. The next distinct
    // heading of equal or higher level is its exact raw-text boundary.
    const distinct = [];
    for (const anchor of all) {
      const previous = [...distinct].reverse().find((item) => item.rank <= anchor.rank);
      if (
        previous &&
        previous.kind === anchor.kind &&
        previous.normalizedId === anchor.normalizedId &&
        fold(previous.title) === fold(anchor.title)
      )
        continue;
      distinct.push(anchor);
    }
    const end = Math.max(
      ...ordered.map((source) => (source.sourceStart ?? 0) + source.noi_dung.length),
    );
    for (const [index, anchor] of distinct.entries()) {
      anchor.end =
        distinct.slice(index + 1).find((next) => next.rank <= anchor.rank)?.offset ?? end;
    }
    documents.push({ ma_tai_lieu, sources: ordered, anchors: distinct });
  }
  return documents;
}

function clip(source, begin, end) {
  const sourceEnd = source.sourceStart + source.noi_dung.length;
  const start = Math.max(source.sourceStart, begin),
    finish = Math.min(sourceEnd, end);
  if (!Number.isFinite(start) || finish <= start) return null;
  if (start === source.sourceStart && finish === sourceEnd) return source;
  const pages = source.pageMap?.filter((page) => page.start < finish && page.end > start);
  if (!pages?.length) return null;
  return {
    ...source,
    noi_dung: source.noi_dung.slice(start - source.sourceStart, finish - source.sourceStart),
    sourceStart: start,
    pageMap: pages,
    trang_bat_dau: Math.min(...pages.map((page) => page.page)),
    trang_ket_thuc: Math.max(...pages.map((page) => page.page)),
    scopeSnapshot: source.scopeSnapshot || sourceFingerprint(source.noi_dung, source),
  };
}

const failed = (clarification) => ({ sources: [], sections: [], resources: [], clarification });

function titleKey(value) {
  return fold(cleanDocumentText(value || ''))
    .replace(new RegExp(`^${labels}\\s+${identifier}(?:[.):–—-]\\s*|\\s+)`, 'u'), '')
    .replace(/^(?:\d+(?:\.\d+)*|[ivxlcdm]+)[.)]?\s+/u, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function matchesSelector(anchor, selector) {
  if (selector.kind !== 'heading')
    return anchor.kind === selector.kind && anchor.normalizedId === selector.normalizedId;
  const target = titleKey(selector.title);
  if (!target) return false;
  // Exact titles or complete bilingual aliases only. A shorter topic must not
  // select a different heading which merely starts with the same words.
  const aliases = [anchor.title, ...anchor.title.split(/\s+[-–—]\s+/u)];
  return aliases.some((alias) => titleKey(alias) === target);
}

// Input must already be restricted to authorized documents/pages/session. The
// resolver never fetches or expands that scope, even when a heading is absent.
export function resolveSectionScope(sources, scope) {
  if (!scope?.selectors?.length) return { sources, sections: [], resources: [] };
  if (scope.invalidRange)
    return failed('Khoảng chương hoặc mục chưa rõ. Bạn nêu từng chương hoặc mục cần hỏi nhé.');
  const documents = inventory(sources);
  const matches = scope.selectors.map((selector) => ({
    selector,
    anchors: documents.flatMap((document) =>
      document.anchors.filter((anchor) => matchesSelector(anchor, selector)),
    ),
  }));
  if (matches.some((match) => !match.anchors.length))
    return scope.optional && scope.selectors.every((selector) => selector.kind === 'heading')
      ? null
      : failed(
          'Chưa xác định được mục bạn hỏi trong phần tài liệu đang chọn. Bạn cho biết tên mục hoặc trang chứa mục đó nhé.',
        );
  let selected;
  if (scope.mode === 'intersection') {
    const deepest = Math.max(
      ...matches.flatMap((match) => match.anchors.map((anchor) => anchor.rank)),
    );
    selected = matches
      .flatMap((match) => match.anchors)
      .filter(
        (anchor) =>
          anchor.rank === deepest &&
          matches.every((match) =>
            match.anchors.some(
              (parent) =>
                parent.ma_tai_lieu === anchor.ma_tai_lieu &&
                parent.offset <= anchor.offset &&
                parent.end >= anchor.end,
            ),
          ),
      );
  } else selected = matches.flatMap((match) => match.anchors);
  selected = [
    ...new Map(
      selected.map((anchor) => [`${anchor.ma_tai_lieu}:${anchor.offset}`, anchor]),
    ).values(),
  ];
  if (!selected.length)
    return failed(
      'Các chương hoặc mục được nhắc tới chưa khớp với nhau. Bạn cho biết tên mục và chương chứa mục đó nhé.',
    );
  if (new Set(selected.map((anchor) => anchor.ma_tai_lieu)).size > 1)
    return failed(
      'Có nhiều PDF cùng chứa chương hoặc mục này. Bạn chọn một PDF để mình trả lời đúng tài liệu nhé.',
    );
  for (const match of matches) {
    const candidates = selected.filter((anchor) => matchesSelector(anchor, match.selector));
    if (candidates.length > 1)
      return failed(
        'Mục này xuất hiện ở nhiều chương. Bạn cho biết chương hoặc tên đầy đủ của mục cần hỏi nhé.',
      );
  }
  const clipped = [];
  for (const anchor of selected) {
    const document = documents.find((document) => document.ma_tai_lieu === anchor.ma_tai_lieu);
    const part = document.sources
      .map((source) => clip(source, anchor.offset, anchor.end))
      .filter(Boolean);
    if (!part.some((source) => source.noi_dung.includes(anchor.quote)))
      return failed(
        'Chưa xác định được ranh giới văn bản của mục này. Bạn chọn trang cần hỏi để mình tra cứu chính xác nhé.',
      );
    clipped.push(...part);
  }
  let unique = [
    ...new Map(
      clipped.map((source) => [
        `${source.ma_doan_tai_lieu}:${source.sourceStart}:${source.noi_dung.length}`,
        source,
      ]),
    ).values(),
  ];
  // Adjacent chapters can meet inside the same stored chunk. Merge only
  // touching/overlapping authorized intervals; never bridge an excluded section.
  const merged = [];
  for (const group of Map.groupBy(unique, (source) => source.ma_doan_tai_lieu).values()) {
    const ordered = group.toSorted((a, b) => a.sourceStart - b.sourceStart);
    let end = ordered[0].sourceStart + ordered[0].noi_dung.length;
    for (const source of ordered.slice(1)) {
      if (source.sourceStart > end)
        return failed(
          'Các mục được chọn nằm ở những đoạn tách rời trong cùng một nguồn. Bạn hỏi từng mục riêng để mình đối chiếu chính xác nhé.',
        );
      end = Math.max(end, source.sourceStart + source.noi_dung.length);
    }
    const original = documents
      .flatMap((document) => document.sources)
      .find((source) => source.ma_doan_tai_lieu === ordered[0].ma_doan_tai_lieu);
    merged.push(clip(original, ordered[0].sourceStart, end));
  }
  unique = merged;
  const sections = selected.map((anchor) => ({
    ma_tai_lieu: anchor.ma_tai_lieu,
    title: anchor.title,
    kind: anchor.kind,
    identifier: anchor.identifier,
    trang_bat_dau: anchor.page,
    trang_ket_thuc: Math.max(
      ...unique
        .filter(
          (source) =>
            source.ma_tai_lieu === anchor.ma_tai_lieu &&
            source.sourceStart < anchor.end &&
            source.sourceStart + source.noi_dung.length > anchor.offset,
        )
        .map((source) => source.trang_ket_thuc),
    ),
  }));
  return {
    sources: unique,
    sections,
    resources: sections.map((section) => ({
      ma_tai_lieu: section.ma_tai_lieu,
      trang_bat_dau: section.trang_bat_dau,
      trang_ket_thuc: section.trang_ket_thuc,
      chunkIds: [
        ...new Set(
          unique
            .filter(
              (source) =>
                source.ma_tai_lieu === section.ma_tai_lieu &&
                source.trang_ket_thuc >= section.trang_bat_dau &&
                source.trang_bat_dau <= section.trang_ket_thuc,
            )
            .map((source) => source.ma_doan_tai_lieu),
        ),
      ],
    })),
  };
}
