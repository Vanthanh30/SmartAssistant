import { cleanDocumentText } from './documentAnswer.js';
import { normalizeConceptText } from './queryTerms.js';
import { questionTopic } from './topicEvidence.js';
import { groupSources, normalizePassage } from './sourceGrouping.js';

// Recover only explicit, intact prose definitions, never reconstructed table cells.
// Keep each PDF's statement separate so conflicting sources are not silently merged.
export function definitionRecovery(question, sources) {
  const intent = normalizeConceptText(question).trim();
  if (
    /cong thuc|bao nhieu|so sanh|phan biet|tai sao|vi sao|tinh |tom tat|va |hay |hoac |cua no/.test(
      intent,
    )
  )
    return null;
  const terms = questionTopic(question);
  if (!terms.length || terms.length > 6 || /[\d=+*/]/.test(intent)) return null;
  const subject = terms.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const start = new RegExp(
    `^${subject}(?:\\s*\\([^()]+\\))?\\s+(?:la|duoc dinh nghia|ton tai|xuat hien|chi|cho biet)\\b`,
  );
  const selected = new Map();
  for (const source of sources) {
    for (const block of (source.content || '').split(/\n\s*\n/)) {
      // Do not remove layout evidence before checking it.
      if (/[\t|\uE000-\uF8FF]|\S {3,}\S/u.test(block)) continue;
      const text = cleanDocumentText(block);
      for (const passage of text.split(/\n|(?<=[.!?])\s+/u)) {
        const quote = passage.replace(/^(?:Khái niệm|Định nghĩa)\s*:?\s*/iu, '').trim();
        if (quote.length < 30 || quote.length > 650 || !/[.!]$/.test(quote)) continue;
        if (/[?=≈∝]|https?:/iu.test(quote) || !start.test(normalizeConceptText(quote))) continue;
        if (!selected.has(source.documentId)) selected.set(source.documentId, { source, quote });
      }
    }
  }
  if (!selected.size) return null;
  const passages = [...selected.values()];
  const distinct = [...new Map(passages.map(passage => [normalizePassage(passage.quote), passage])).values()];
  return {
    status: 'answered',
    model: 'document-extractive',
    verification: 'chưa kiểm chứng',
    answer: distinct
      .map(({ quote }, i) => (distinct.length > 1 ? `Nguồn ${i + 1}: ${quote}` : quote))
      .join('\n\n'),
    sources: passages.map(({ source }) => source),
    evidence: passages.map(({ source, quote }) => ({ chunkId: source.chunkId, quote })),
  };
}

// Reserve room for each PDF before spending the context budget on more chunks
// from a single PDF. Context expansion groups stay together when budgeted.
export function synthesisSources(question, sources) {
  const definitions = new Set(
    (definitionRecovery(question, sources)?.sources || []).map((s) => s.chunkId),
  );
  const documents = new Map();
  for (const source of sources) {
    if (!documents.has(source.documentId)) documents.set(source.documentId, []);
    documents.get(source.documentId).push(source);
  }
  for (const chunks of documents.values())
    chunks.sort((a, b) => Number(definitions.has(b.chunkId)) - Number(definitions.has(a.chunkId)));
  const ordered = [];
  for (let i = 0; ordered.length < sources.length; i++)
    for (const chunks of documents.values()) if (chunks[i]) ordered.push(chunks[i]);
  return ordered;
}

// Spend the generation budget on new evidence, not on copies from another PDF.
// Keep continuation units intact and retain every origin for selected passages.
export function selectSynthesisContext(question, sources, maxUnits = 4) {
  const ordered = synthesisSources(question, sources), groups = groupSources(ordered);
  const units = new Map();
  for (const source of ordered) {
    const key = `${source.documentId}:${source.contextGroup || source.chunkId}`;
    if (!units.has(key)) units.set(key, new Set());
    for (const group of groups) if (group.origins.some(o => o.chunkId === source.chunkId)) units.get(key).add(group.id);
  }
  const terms = new Set(questionTopic(question)), selected = new Set(), chosen = [];
  const remaining = [...units.values()];
  while (remaining.length && chosen.length < maxUnits) {
    const ranked = remaining.map((ids, index) => ({ ids, index, gain: groups.reduce((sum, group) => {
      if (!ids.has(group.id) || selected.has(group.id)) return sum;
      const words = new Set(questionTopic(group.text));
      const relevance = [...terms].filter(term => words.has(term)).length / Math.max(1, terms.size);
      return sum + Math.min(group.text.length, 800) * (1 + relevance * 4);
    }, 0) })).sort((a, b) => b.gain - a.gain || a.index - b.index);
    if (!ranked[0]?.gain) break;
    const next = ranked[0];
    chosen.push([...next.ids]);
    for (const id of next.ids) selected.add(id);
    remaining.splice(next.index, 1);
  }
  return { groups, units: chosen, limited: groups.some(group => !selected.has(group.id)) };
}
