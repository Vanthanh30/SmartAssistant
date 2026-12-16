import { learningText, readableProse, separateHeadings } from '../../helpers/sourceText.js';

const key = (value) => value.normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
const MAX_TEXT_PER_DOCUMENT = 128000;
const MAX_FACTS_PER_DOCUMENT = 128;
const MAX_FACTS_PER_SAMPLE = 4;
// Bounded source facts feed explicit-relation and full-statement questions.
export function extractFacts(sources) {
  const facts = [];
  const seen = new Set();
  const budgets = new Map();
  for (const source of sources) {
    const usage = budgets.get(source.ma_tai_lieu) || { text: 0, facts: 0 };
    budgets.set(source.ma_tai_lieu, usage);
    const remaining = MAX_TEXT_PER_DOCUMENT - usage.text;
    if (remaining <= 0 || usage.facts >= MAX_FACTS_PER_DOCUMENT) continue;
    const raw = source.noi_dung || '';
    const limit = Math.min(remaining, 4000);
    const bounded =
      raw.length > limit ? raw.slice(0, Math.max(0, raw.lastIndexOf('\n', limit))) : raw;
    usage.text += bounded.length;
    let sampleFacts = 0;
    const text = separateHeadings(learningText(bounded))
      .split('\n')
      .filter((line) => {
        const letters = line.match(/\p{L}/gu) || [];
        const capitals = line.match(/\p{Lu}/gu) || [];
        return (
          !/^(?:BÀI|CHƯƠNG|CHỦ ĐỀ|TỔNG HỢP|TỔNG HỢ P)\b/u.test(line) &&
          !(letters.length > 15 && capitals.length / letters.length > 0.7)
        );
      })
      .join('\n')
      .replace(/\n(?=[*•●▪◦]|\d+[.)]\s|[a-z][.)]\s)/g, '\n\n');
    for (const block of text.split(/\n\n+/)) {
      const prose = block.replace(/\n/g, ' ').replace(/\s+/g, ' ');
      for (const part of prose.split(/(?<=[.!?;])\s+|[•●▪◦]|\s\*\s/u)) {
        const sentence = part.replace(/^(?:[*•●▪◦+−-]\s*|\(?\d+[.)]\s*|[a-z][.)]\s*)/, '').trim();
        if (
          sentence.length < 25 ||
          sentence.length > 500 ||
          /[=≈∝]|https?:\/\/|www\./i.test(sentence)
        )
          continue;
        if (!/[.!?]$/.test(sentence) || !readableProse(sentence)) continue;
        if ((sentence.match(/\p{L}/gu) || []).length / sentence.length < 0.65) continue;
        const identity = key(sentence);
        if (seen.has(identity)) continue;
        seen.add(identity);
        facts.push({ sentence, source });
        usage.facts++;
        sampleFacts++;
        if (usage.facts >= MAX_FACTS_PER_DOCUMENT || sampleFacts >= MAX_FACTS_PER_SAMPLE) break;
      }
      if (usage.facts >= MAX_FACTS_PER_DOCUMENT || sampleFacts >= MAX_FACTS_PER_SAMPLE) break;
    }
  }
  return facts;
}
