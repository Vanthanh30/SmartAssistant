export const outlineLeaves = (outline) =>
  (outline?.sections || []).flatMap((section) => section.children || [section]);

export function outlineScopePayload(outline, selectedIds) {
  const leaves = outlineLeaves(outline),
    valid = new Set(leaves.map((leaf) => leaf.id));
  const selected = [...new Set(selectedIds)].filter((id) => valid.has(id));
  return selected.length && selected.length < leaves.length
    ? { outlineFingerprint: outline.fingerprint, unitIds: selected.sort() }
    : {};
}

export function outlineSourceLabel(node, documents) {
  const pages = new Map();
  for (const origin of node.origins || node.children?.flatMap((child) => child.origins) || []) {
    if (!pages.has(origin.documentId)) pages.set(origin.documentId, new Set());
    for (let page = origin.pageFrom; page <= origin.pageTo; page++)
      pages.get(origin.documentId).add(page);
  }
  return [...pages]
    .map(([id, values]) => {
      const sorted = [...values].sort((a, b) => a - b),
        ranges = [];
      for (const page of sorted) {
        const last = ranges.at(-1);
        if (last && page === last[1] + 1) last[1] = page;
        else ranges.push([page, page]);
      }
      const label = ranges.map(([from, to]) => (from === to ? from : `${from}–${to}`)).join(', ');
      return `${documents.find((doc) => doc.id === id)?.fileName || 'Tài liệu'} · tr. ${label}`;
    })
    .join('\n');
}
