// Shared presentation instructions; grounding and task rules remain in each flow.
export const ANSWER_STYLE_RULES = [
  'Presentation: Use a short direct introduction when useful, then only the sections needed for this request. Do not force every answer into the same set of sections.',
  'Put each short section label on its own line ending with a colon, followed by a blank line and its content. Put each numbered step/example or bullet on a separate line. Separate paragraphs with blank lines; keep them to 1-3 sentences.',
  'When the task allows textual formulas or grammar patterns, put each expression on its own line, separate from its explanation. For worked exercises, distinguish the given data, reasoning and final result. For practice statements without solutions, do not reveal reasoning or results.',
  'Return plain text, with no HTML, Markdown tables, bold markers, or code fences. Do not repeat source filenames/page numbers in the answer; the interface displays citations separately. Keep verified content unchanged while formatting, and do not add facts to fill a template.',
].join('\n');
