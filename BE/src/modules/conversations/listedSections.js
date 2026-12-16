// History identifies the requested sections; only current authorized source
// text can establish their existence, boundaries and contents.
export function listedSections(turn) {
  const saved = turn.context?.listedSections;
  if (Array.isArray(saved) && saved.length)
    return saved.filter((section) => typeof section?.title === 'string' && section.title.trim());
  if (
    !['structure_count', 'outline', 'section_structure_count', 'section_outline'].includes(
      turn.context?.responseTask,
    )
  )
    return [];
  // Compatibility with outline replies saved before structured references.
  // Read only displayed list entries, never arbitrary prose or a new full-PDF
  // inventory: "those parts" can refer to a subset of the document.
  return String(turn.content || '')
    .split('\n')
    .flatMap((line) => {
      const match = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.+?)\s*\(trang\s+\d+\)\s*$/iu);
      return match ? [{ title: match[1].replace(/\*\*/gu, '').trim() }] : [];
    });
}
