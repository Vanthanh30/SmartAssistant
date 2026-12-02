import { groupSources } from '../conversations/sourceGrouping.js';

// Split only the model-facing outline view. Translate every span back to the
// original chunk so generation/citations still use the unchanged raw snapshot.
export function outlinePassages(sources, policy) {
  const size = Math.max(1, Math.floor(policy.batchCharacters / 2) - 100);
  const views = [],
    positions = new Map();
  for (const source of sources) {
    for (let start = 0; start < source.content.length;) {
      let end = Math.min(source.content.length, start + size);
      if (end < source.content.length) {
        const boundary = source.content.slice(start, end).search(/\s+\S*$/u);
        if (boundary > size / 2) end = start + boundary;
        // Do not cut a surrogate pair in a word with no whitespace.
        if (/[\uD800-\uDBFF]/u.test(source.content[end - 1])) end--;
      }
      const chunkId = `${source.chunkId}@${start}`;
      positions.set(chunkId, { chunkId: source.chunkId, start });
      views.push({
        ...source,
        chunkId,
        content: source.content.slice(start, end),
        sourceStart: Number.isFinite(source.sourceStart) ? source.sourceStart + start : undefined,
        layoutWarnings: [],
      });
      start = end;
    }
  }
  return groupSources(views).map((group) => ({
    ...group,
    origins: group.origins.map((origin) => {
      const position = positions.get(origin.chunkId);
      return {
        ...origin,
        chunkId: position.chunkId,
        start: position.start + origin.start,
        end: position.start + origin.end,
      };
    }),
  }));
}
