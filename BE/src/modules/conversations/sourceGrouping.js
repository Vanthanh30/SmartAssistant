import { createHash } from 'node:crypto';

// Never remove accents, punctuation, negation, numbers, signs or units.
export const normalizePassage = (text) => text.normalize('NFC').replace(/\s+/gu, ' ').trim();
const math = /[=≈∝√∛∜∫∑^_\uFFFD\uE000-\uF8FF]/u;

const spans = (text, pattern, offset = 0) =>
  [...text.matchAll(pattern)].map((match) => ({ text: match[0], start: offset + match.index }));

function passageSpans(source) {
  if (source.layoutWarnings?.length) return [{ text: source.noi_dung, start: 0 }];
  const blocks = spans(source.noi_dung, /[^\r\n]+(?:\r?\n(?!\r?\n)[^\r\n]+)*/gu);
  return blocks.flatMap((block) =>
    math.test(block.text) ? [block] : spans(block.text, /[^\r\n]+/gu, block.start),
  );
}

function origin(source, start, end) {
  const map =
    typeof source.pageMap === 'string' ? JSON.parse(source.pageMap) : source.pageMap || [];
  const pages = Number.isFinite(source.sourceStart)
    ? map
        .filter((p) => p.start < source.sourceStart + end && p.end > source.sourceStart + start)
        .map((p) => p.page)
    : [];
  return {
    ma_doan_tai_lieu: source.ma_doan_tai_lieu,
    ma_tai_lieu: source.ma_tai_lieu,
    start,
    end,
    trang_bat_dau: pages[0] || source.trang_bat_dau,
    trang_ket_thuc: pages.at(-1) || source.trang_ket_thuc,
  };
}

// Raw spans are preserved. Uncertain tables and math are indivisible and are
// never equated across PDFs from their potentially damaged extracted text.
export function groupSources(sources) {
  const groups = new Map();
  for (const source of sources) {
    const uncertain = source.layoutWarnings?.length > 0;
    for (const piece of passageSpans(source)) {
      const text = piece.text.trim();
      if (!text) continue;
      const start = piece.start + piece.text.indexOf(text),
        end = start + text.length;
      const canonical = normalizePassage(text);
      const shareable = !uncertain && !math.test(text) && canonical.length >= 40;
      const key = shareable
        ? canonical
        : JSON.stringify([source.ma_tai_lieu, source.ma_doan_tai_lieu, start, canonical]);
      if (!groups.has(key))
        groups.set(key, {
          id: createHash('sha256').update(key).digest('hex').slice(0, 24),
          text,
          shareable,
          origins: [],
        });
      const group = groups.get(key);
      if (
        !group.origins.some(
          (o) => o.ma_doan_tai_lieu === source.ma_doan_tai_lieu && o.start === start,
        )
      )
        group.origins.push(origin(source, start, end));
    }
  }
  return [...groups.values()];
}

// Similarity is only a comparison hint. It never deletes or merges evidence.
export function relatedPassages(groups, maxPairs = 24) {
  const index = new Map(),
    pairs = [];
  for (const group of groups) {
    if (!group.shareable) continue;
    const tokens = new Set(
      normalizePassage(group.text)
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) || [],
    );
    if (tokens.size < 6) continue;
    const candidates = new Map();
    for (const token of tokens)
      for (const candidate of index.get(token) || []) candidates.set(candidate.group.id, candidate);
    for (const candidate of [...candidates.values()].slice(-64)) {
      if (
        !group.origins.some((a) =>
          candidate.group.origins.some((b) => a.ma_tai_lieu !== b.ma_tai_lieu),
        )
      )
        continue;
      const common = [...tokens].filter((token) => candidate.tokens.has(token)).length;
      if (common / (tokens.size + candidate.tokens.size - common) >= 0.65)
        pairs.push({ left: candidate.group.id, right: group.id });
      if (pairs.length >= maxPairs) return pairs;
    }
    for (const token of tokens) {
      const entries = index.get(token) || [];
      entries.push({ group, tokens });
      index.set(token, entries.slice(-64));
    }
  }
  return pairs;
}

// This is a model-facing view, never a replacement for the authorized snapshots.
export function groupedSourceContext(sources, groups = groupSources(sources)) {
  const ids = new Set(groups.flatMap((group) => group.origins.map((o) => o.ma_doan_tai_lieu)));
  return {
    sources: sources
      .filter((source) => ids.has(source.ma_doan_tai_lieu))
      .map((source) => ({
        ma_doan_tai_lieu: source.ma_doan_tai_lieu,
        ma_tai_lieu: source.ma_tai_lieu,
        trang_bat_dau: source.trang_bat_dau,
        trang_ket_thuc: source.trang_ket_thuc,
        passageIds: groups
          .filter((group) =>
            group.origins.some((o) => o.ma_doan_tai_lieu === source.ma_doan_tai_lieu),
          )
          .map((group) => group.id),
        ...(source.layoutWarnings?.length ? { limitations: source.layoutWarnings } : {}),
        continuationUncertain: !!source.contextIncomplete,
      })),
    passages: groups.map(({ id, text, origins }) => ({ id, text, origins })),
    relatedPassages: relatedPassages(groups),
  };
}

export const SOURCE_GROUPING_RULES = [
  'SOURCES reference PASSAGES through passageIds. Each passage text occurs once; its origins give exact ma_doan_tai_lieu, ma_tai_lieu and page positions. citedChunkIds must contain the exact ma_doan_tai_lieu values from SOURCES. Never put a PASSAGES id or a passageIds value in citedChunkIds.',
  'State shared knowledge once, preserve unique additions and all conditions. RELATED_PASSAGES are unverified comparison candidates, not proof of equivalence. Compare them using their source context; retain differences in numbers, signs, units, conditions and conclusions. If sources conflict on a requested point, explicitly attribute the competing statements instead of silently choosing or combining them. Do not count duplicated evidence as independent proof.',
].join('\n');
