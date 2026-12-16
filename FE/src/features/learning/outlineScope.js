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
    if (!pages.has(origin.ma_tai_lieu)) pages.set(origin.ma_tai_lieu, new Set());
    for (let page = origin.trang_bat_dau; page <= origin.trang_ket_thuc; page++)
      pages.get(origin.ma_tai_lieu).add(page);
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
      return `${documents.find((doc) => doc.ma_tai_lieu === id)?.ten_tai_lieu || 'Tài liệu'} · tr. ${label}`;
    })
    .join('\n');
}
