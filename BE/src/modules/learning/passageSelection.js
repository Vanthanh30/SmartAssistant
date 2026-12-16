import { normalizePassage } from '../conversations/sourceGrouping.js';
import { interleaveDocuments } from './documentBalance.js';

export function learningCandidates(source, ranges) {
  const candidates = [];
  for (const range of ranges) {
    const paragraphs = source.noi_dung.slice(range.start, range.end).split(/\n\s*\n/);
    let cursor = range.start;
    for (const [index, text] of paragraphs.entries()) {
      const start = source.noi_dung.indexOf(text, cursor);
      cursor = start + text.length;
      const next = paragraphs[index + 1];
      const end =
        text.length < 70 && next && next.length + text.length < 450
          ? source.noi_dung.indexOf(next, cursor) + next.length
          : cursor;
      if (start < range.start || end > range.end) continue;
      const quote = source.noi_dung.slice(start, end);
      if (quote.trim().length < 20 || quote.length > 600) continue;
      candidates.push({
        id: `${source.ma_doan_tai_lieu}:${start}`,
        ma_doan_tai_lieu: source.ma_doan_tai_lieu,
        ma_tai_lieu: source.ma_tai_lieu,
        quote,
      });
    }
  }
  return candidates;
}

// Group before the evidence budget is applied, keeping all original citations.
export function selectLearningPassages(groups, { maxCharacters = 12800, maxPassages = 64 } = {}) {
  const byText = new Map(),
    ordered = [];
  for (let index = 0; index < Math.max(0, ...groups.map((group) => group.length)); index++) {
    for (const group of groups) {
      const passage = group[index];
      if (!passage) continue;
      const text = normalizePassage(passage.quote);
      const safe = text.length >= 40 && !/[=≈∝√∫∑^_\uFFFD\uE000-\uF8FF]/u.test(text);
      const key = safe ? text : passage.id;
      const existing = byText.get(key);
      if (existing) {
        if (!existing.aliases.some((alias) => alias.id === passage.id))
          existing.aliases.push(passage);
        continue;
      }
      const entry = { ...passage, aliases: [passage] };
      byText.set(key, entry);
      ordered.push(entry);
    }
  }
  let characters = 0;
  return interleaveDocuments(ordered).filter((passage) => {
    if (characters + passage.quote.length > maxCharacters || maxPassages <= 0) return false;
    characters += passage.quote.length;
    maxPassages--;
    return true;
  });
}
