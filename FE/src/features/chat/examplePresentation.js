import { isStandaloneExpression } from './answerFormat.js';

export function exampleItems(message) {
  if (!message.examples?.generated) return null;
  const saved = message.examples.items;
  if (Array.isArray(saved) && saved.length && saved.every(item =>
    typeof item.text === 'string' && item.text.trim() && typeof item.explanation === 'string'))
    return saved;

  // Older answers stored each numbered example followed by its explanation.
  // Read those original blocks before the generic list formatter splits them.
  const content = message.blocks?.length
    ? message.blocks.map(block => block.text || '').join('\n')
    : message.noi_dung_tra_loi || '';
  const items = [];
  for (const line of content.split(/\r?\n+/u).map(line => line.trim()).filter(Boolean)) {
    const numbered = line.match(/^(\d{1,2})[.)]\s+(.+)$/u);
    if (numbered && Number(numbered[1]) === items.length + 1)
      items.push({ text: numbered[2], explanation: '' });
    else if (items.length) {
      const current = items.at(-1);
      current.explanation += `${current.explanation ? '\n' : ''}${line}`;
    }
  }
  return items.length && items.length === message.examples.count ? items : null;
}

// Sentence and expression boundaries affect display only. Keep all numbers,
// units and punctuation from the verified example unchanged.
export function exampleTextBlocks(text) {
  return text.split(/\r?\n+/u).flatMap(line =>
    line.split(/(?<=[.!?])\s+(?=[\p{Lu}][\p{L}]{1,})/u))
    .map(line => line.trim()).filter(Boolean).map(line => {
      const match = line.match(/(?:^|[\s:])([A-Za-zα-ωΑ-Ω][A-Za-z0-9_]*\s*[=≈∝][\s\S]*)$/u);
      if (!match || !isStandaloneExpression(match[1])) return { text: line };
      const start = match.index + match[0].length - match[1].length;
      return { text: line.slice(0, start).trim(), expression: match[1] };
    });
}
