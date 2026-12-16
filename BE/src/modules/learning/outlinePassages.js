import { groupSources } from '../conversations/sourceGrouping.js';

// Split only the model-facing outline view. Translate every span back to the
// original chunk so generation/citations still use the unchanged raw snapshot.
export function outlinePassages(sources, policy) {
  const size = Math.max(1, Math.floor(policy.batchCharacters / 2) - 100);
  const views = [],
    positions = new Map();
  for (const source of sources) {
    for (let start = 0; start < source.noi_dung.length;) {
      let end = Math.min(source.noi_dung.length, start + size);
      if (end < source.noi_dung.length) {
        const boundary = source.noi_dung.slice(start, end).search(/\s+\S*$/u);
        if (boundary > size / 2) end = start + boundary;
        // Do not cut a surrogate pair in a word with no whitespace.
        if (/[\uD800-\uDBFF]/u.test(source.noi_dung[end - 1])) end--;
      }
      const ma_doan_tai_lieu = `${source.ma_doan_tai_lieu}@${start}`;
      positions.set(ma_doan_tai_lieu, { ma_doan_tai_lieu: source.ma_doan_tai_lieu, start });
      views.push({
        ...source,
        ma_doan_tai_lieu,
        noi_dung: source.noi_dung.slice(start, end),
        sourceStart: Number.isFinite(source.sourceStart) ? source.sourceStart + start : undefined,
        layoutWarnings: [],
      });
      start = end;
    }
  }
  return groupSources(views).map((group) => ({
    ...group,
    origins: group.origins.map((origin) => {
      const position = positions.get(origin.ma_doan_tai_lieu);
      return {
        ...origin,
        ma_doan_tai_lieu: position.ma_doan_tai_lieu,
        start: position.start + origin.start,
        end: position.start + origin.end,
      };
    }),
  }));
}
