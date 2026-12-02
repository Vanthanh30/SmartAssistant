import { groupSources, normalizePassage } from './sourceGrouping.js';
import { sourceFor } from './presentation.js';

// Expand only already verified, exactly shared prose. Rebuild from the current
// authorized sources on every call; deleted/unselected documents cannot reappear.
export function sharedCitationEvidence(result, sources) {
  if (result.verification !== 'đạt' || !result.evidence?.length) return result;
  const groups = groupSources(sources).filter(group => group.shareable && group.origins.length > 1);
  const evidence = [...result.evidence];
  for (const item of result.evidence) {
    const quote = normalizePassage(item.quote);
    if (quote.length < 40) continue;
    for (const group of groups) {
      if (!group.origins.some(o => o.chunkId === item.chunkId) || !normalizePassage(group.text).includes(quote)) continue;
      for (const member of group.origins) {
        const source = sources.find(s => s.chunkId === member.chunkId && s.documentId === member.documentId);
        if (!source || evidence.some(e => e.chunkId === member.chunkId && normalizePassage(e.quote) === quote)) continue;
        const span = sourceFor(item.quote, [source]);
        if (span && span.start >= member.start && span.end <= member.end)
          evidence.push({ chunkId: member.chunkId, quote: source.content.slice(span.start, span.end) });
      }
    }
  }
  const cited = new Set(evidence.map(e => e.chunkId));
  return { ...result, evidence, sources: sources.filter(source => cited.has(source.chunkId)) };
}
