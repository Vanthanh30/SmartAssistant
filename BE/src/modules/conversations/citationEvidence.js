import { groupSources, normalizePassage } from './sourceGrouping.js';
import { sourceFor } from './presentation.js';

// Expand only already verified, exactly shared prose. Rebuild from the current
// authorized sources on every call; deleted/unselected documents cannot reappear.
export function sharedCitationEvidence(result, sources) {
  if (result.ket_qua_kiem_chung !== 'đạt' || !result.evidence?.length) return result;
  const groups = groupSources(sources).filter(
    (group) => group.shareable && group.origins.length > 1,
  );
  const evidence = [...result.evidence];
  for (const item of result.evidence) {
    const quote = normalizePassage(item.quote);
    if (quote.length < 40) continue;
    for (const group of groups) {
      if (
        !group.origins.some((o) => o.ma_doan_tai_lieu === item.ma_doan_tai_lieu) ||
        !normalizePassage(group.text).includes(quote)
      )
        continue;
      for (const member of group.origins) {
        const source = sources.find(
          (s) =>
            s.ma_doan_tai_lieu === member.ma_doan_tai_lieu && s.ma_tai_lieu === member.ma_tai_lieu,
        );
        if (
          !source ||
          evidence.some(
            (e) =>
              e.ma_doan_tai_lieu === member.ma_doan_tai_lieu && normalizePassage(e.quote) === quote,
          )
        )
          continue;
        const span = sourceFor(item.quote, [source]);
        if (span && span.start >= member.start && span.end <= member.end)
          evidence.push({
            ma_doan_tai_lieu: member.ma_doan_tai_lieu,
            quote: source.noi_dung.slice(span.start, span.end),
          });
      }
    }
  }
  const cited = new Set(evidence.map((e) => e.ma_doan_tai_lieu));
  return {
    ...result,
    evidence,
    sources: sources.filter((source) => cited.has(source.ma_doan_tai_lieu)),
  };
}
