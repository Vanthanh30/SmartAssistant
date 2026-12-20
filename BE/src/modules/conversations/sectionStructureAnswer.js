import { cleanDocumentText } from './documentAnswer.js';
import { normalizeConceptText } from './queryTerms.js';
import { questionSectionScope } from './questionSectionScope.js';
import { documentOutlineEntries } from '../documents/documentOverview.js';

const fold = (value) =>
  normalizeConceptText(value || '')
    .replace(/\s+/gu, ' ')
    .trim();
const compact = (value) => fold(value).replace(/[^\p{L}\p{N}]/gu, '');
const units =
  '(?:phan|chuong|bai(?: hoc| giang)?|chu de|chuyen de|muc|noi dung|parts?|chapters?|lessons?|units?|topics?|modules?|sections?|contents?)';
const kindFor = (label) =>
  /^(?:chuong|chapters?)$/u.test(label)
    ? 'chapter'
    : /^(?:phan|parts?)$/u.test(label)
      ? 'part'
      : /^(?:chu de|chuyen de|topics?)$/u.test(label)
        ? 'topic'
        : /^modules?$/u.test(label)
          ? 'module'
          : /^(?:bai(?: hoc| giang)?|lessons?|units?|lectures?|weeks?)$/u.test(label)
            ? 'lesson'
            : /^(?:noi dung|contents?)$/u.test(label)
              ? 'content'
              : 'section';
const rank = { part: 10, chapter: 20, module: 30, topic: 40, lesson: 50, section: 60 };

// A request to enumerate headings is different from an giai_thich of their
// subject. Only explicit section references enter this deterministic path.
export function sectionStructureRequest(question) {
  if (!questionSectionScope(question)) return null;
  const text = fold(question).replace(/[.!?]+$/u, '');
  if (
    /(?:giai thich|vi sao|tai sao|chung minh|so sanh|cong thuc|bai tap|explain|why|compare|formula|exercise|problem)\b/u.test(
      text,
    )
  )
    return null;
  const count = text.match(new RegExp(`(?:bao nhieu|may|how many)\\s+(${units})(?![\\p{L}])`, 'u'));
  if (count) return { kind: 'count', unit: kindFor(count[1]) };
  const listing = text.match(new RegExp(`(?:nhung|cac|what|which)\\s+(${units})(?![\\p{L}])`, 'u'));
  if (
    listing &&
    /(?:gom|bao gom|co|chia thanh|liet ke|danh sach|include|contain|comprise|consist|what|which)\b/u.test(
      text,
    )
  )
    return { kind: 'list', unit: kindFor(listing[1]) };
  if (/(?:liet ke|danh sach|list|outline)\b/u.test(text)) return { kind: 'list', unit: 'content' };
  return null;
}

function parseHeading(value) {
  const title = cleanDocumentText(value)
    .replace(/^#{1,6}\s*/u, '')
    .trim();
  // Flattened table cells and damaged mathematical glyphs are not headings.
  if (/[\uFFFD\uE000-\uF8FF=≈∝+−→↔]/u.test(title)) return null;
  const normalized = fold(title);
  const named = normalized.match(
    /^(chuong|chapter|phan|part|bai(?: giang)?|lesson|unit|lecture|week|chu de|chuyen de|topic|module|muc|section)\s+(\d+(?:\.\d+)*|[ivxlcdm]+)(?:\s*[.):–—-]\s*|\s+)(.{2,140})$/u,
  );
  if (named && !/[=≈∝?]/u.test(named[3])) {
    const kind = kindFor(named[1]);
    return { title, kind, identifier: named[2], rank: rank[kind] };
  }
  const numbered = title.match(
    /^(\d+(?:\.\d+)*|[IVXLCDM]+|[A-Z])[.)]?\s+([\p{Lu}][^=≈∝?]{2,120})$/u,
  );
  if (!numbered) return null;
  const body = numbered[2];
  // Numbered body sentences and equations are not reliable heading evidence.
  if (
    /[.!;]$/u.test(body) ||
    /^(?:[A-Za-z]\s+){2,}[A-Za-z](?:\s|$)/u.test(title) ||
    body.split(/\s+/u).length > 16 ||
    /\b(?:is a|is the|are the|we have)\b|(?:là một|ta có|giả sử|suy ra|chứng minh|ví dụ)/iu.test(
      body,
    )
  )
    return null;
  const identifier = numbered[1];
  const style = /^[IVXLCDM]+$/u.test(identifier)
    ? 'roman'
    : /^[A-Z]$/u.test(identifier)
      ? 'alpha'
      : 'decimal';
  const depth = style === 'decimal' ? identifier.split('.').length : 1;
  return {
    title,
    kind: 'section',
    identifier,
    style,
    depth,
    rank: rank.section + (style === 'roman' ? 0 : style === 'alpha' ? 1 : depth + 1),
  };
}

function headings(sources) {
  const all = new Map();
  for (const source of sources) {
    for (const line of source.noi_dung.matchAll(/[^\r\n]+/gu)) {
      const parsed = parseHeading(line[0]);
      if (!parsed || /\.{2,}|…/u.test(line[0])) continue;
      const offset = Number.isFinite(source.sourceStart)
        ? source.sourceStart + line.index
        : line.index;
      const page =
        source.pageMap?.find((item) => item.start <= offset && item.end > offset)?.page ??
        source.trang_bat_dau;
      const key = `${source.ma_tai_lieu}:${Number.isFinite(source.sourceStart) ? offset : `${page}:${compact(parsed.title)}`}`;
      if (!all.has(key))
        all.set(key, {
          ...parsed,
          ma_tai_lieu: source.ma_tai_lieu,
          offset,
          page,
          evidence: { ma_doan_tai_lieu: source.ma_doan_tai_lieu, quote: line[0].trim() },
        });
    }
  }
  // Reuse wrapped-heading recognition and legacy-font repairs from the shared
  // inventory, while preserving its exact quotation from the original chunk.
  for (const entry of documentOutlineEntries(sources)) {
    const parsed = parseHeading(entry.title);
    if (!parsed) continue;
    const source = sources.find(
      (source) => source.ma_doan_tai_lieu === entry.evidence.ma_doan_tai_lieu,
    );
    if (!source) continue;
    const local = source.noi_dung.indexOf(entry.evidence.quote);
    if (local < 0) continue;
    const offset = (source.sourceStart || 0) + local;
    const same = [...all.entries()].find(
      ([, candidate]) =>
        candidate.ma_tai_lieu === entry.ma_tai_lieu &&
        candidate.page === entry.trang_bat_dau &&
        candidate.kind === parsed.kind &&
        candidate.identifier === parsed.identifier &&
        (compact(entry.title).startsWith(compact(candidate.title)) ||
          compact(candidate.title) === compact(entry.title)),
    );
    const key = same?.[0] || `${entry.ma_tai_lieu}:${offset}`;
    all.set(key, {
      ...parsed,
      ma_tai_lieu: entry.ma_tai_lieu,
      offset: same?.[1].offset ?? offset,
      page: entry.trang_bat_dau,
      evidence: entry.evidence,
    });
  }
  return [...all.values()].sort((a, b) => a.offset - b.offset);
}

function childrenOf(section, all, request) {
  const title = compact(section.title);
  const anchors = all.filter((item) => item.ma_tai_lieu === section.ma_tai_lieu);
  const parent =
    anchors.find((item) => compact(item.title) === title) ||
    anchors.find(
      (item) =>
        item.kind === section.kind &&
        item.page === section.trang_bat_dau &&
        String(item.identifier).toLowerCase() === String(section.identifier).toLowerCase(),
    );
  if (!parent) return null;
  const next = anchors.find((item) => item.offset > parent.offset && item.rank <= parent.rank);
  const begin = section.offset ?? section.sourceStart ?? parent.offset;
  const end = section.end ?? section.sourceEnd ?? next?.offset ?? Infinity;
  const candidates = anchors.filter(
    (item) =>
      item.offset > begin &&
      item.offset < end &&
      item.page >= section.trang_bat_dau &&
      item.page <= section.trang_ket_thuc &&
      item.rank > parent.rank,
  );
  let selected;
  const specific =
    request.unit !== 'content' && request.unit !== 'part' && request.unit !== 'section';
  if (specific) selected = candidates.filter((item) => item.kind === request.unit);
  else {
    const named = candidates.filter((item) => item.kind !== 'section');
    if (named.length) {
      const directRank = Math.min(...named.map((item) => item.rank));
      selected = named.filter((item) => item.rank === directRank);
    } else {
      const numbered = candidates.filter((item) => item.kind === 'section');
      const style = ['roman', 'alpha', 'decimal'].find((style) =>
        numbered.some((item) => item.style === style),
      );
      const eligible = numbered.filter((item) => item.style === style);
      const minDepth = Math.min(...eligible.map((item) => item.depth));
      selected = eligible.filter((item) => item.depth === minDepth);
    }
  }
  const seen = new Set();
  selected = selected.filter((item) => {
    const key = compact(item.title);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!selected.length) return null;
  return { parent, selected };
}

const unitName = {
  chapter: 'chương',
  module: 'mô-đun',
  lesson: 'bài học',
  topic: 'chủ đề',
  part: 'mục chính',
  section: 'mục',
  content: 'mục chính',
};
const parentName = {
  part: 'Phần',
  chapter: 'Chương',
  module: 'Mô-đun',
  topic: 'Chủ đề',
  lesson: 'Bài',
  section: 'Mục',
};
const listName = {
  chapter: 'chương',
  module: 'mô-đun',
  topic: 'chủ đề',
  lesson: 'bài',
  section: 'mục',
};

// The caller must resolve and authorize the complete requested section first.
// No document fetch, semantic retrieval, or broadening of scope happens here.
export function sectionStructureAnswer(question, sources, sections) {
  const request = sectionStructureRequest(question);
  if (!request || !sources?.length || !sections?.length) return null;
  const all = headings(sources);
  const groups = sections.map((section) => childrenOf(section, all, request));
  if (groups.some((group) => !group)) return null;
  const lines = [],
    evidence = [],
    cited = new Set();
  for (const { parent, selected } of groups) {
    const label = `${parentName[parent.kind]} ${parent.identifier}`;
    const childKinds = new Set(selected.map((item) => item.kind));
    const childName = childKinds.size === 1 ? listName[selected[0].kind] || 'mục' : 'mục';
    lines.push(
      request.kind === 'count'
        ? `Trong ${label}, nhận diện được ${selected.length} ${unitName[request.unit]}:`
        : `${label} có các ${childName} sau:`,
      '',
    );
    evidence.push(parent.evidence);
    cited.add(parent.evidence.ma_doan_tai_lieu);
    for (const [index, item] of selected.entries()) {
      lines.push(`${index + 1}. ${item.title}`);
      evidence.push(item.evidence);
      cited.add(item.evidence.ma_doan_tai_lieu);
    }
    lines.push('');
  }
  const uniqueEvidence = [
    ...new Map(evidence.map((item) => [`${item.ma_doan_tai_lieu}:${item.quote}`, item])).values(),
  ];
  return {
    trang_thai: 'answered',
    ket_qua_kiem_chung: 'đạt',
    model: 'section-outline',
    summaryKind: request.kind === 'count' ? 'section_structure_count' : 'section_outline',
    listedSections: groups.flatMap(({ parent, selected }) =>
      selected.map((item) => ({
        ma_tai_lieu: parent.ma_tai_lieu,
        title: item.title,
      })),
    ),
    noi_dung_tra_loi: lines.join('\n').trim(),
    evidence: uniqueEvidence,
    sources: sources.filter((source) => cited.has(source.ma_doan_tai_lieu)),
  };
}
