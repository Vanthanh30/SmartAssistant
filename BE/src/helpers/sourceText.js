import { cleanDocumentText } from '../modules/conversations/documentAnswer.js';

// Repair known Vietnamese glyph splits only. Never join/guess mathematical symbols.
export function learningText(value) {
  return cleanDocumentText(value || '');
}

export function readableProse(sentence) {
  if (!/^\p{Lu}/u.test(sentence) || /[\uFFFD\uE000-\uF8FF=≈∝]/u.test(sentence)) return false;
  if (/^(?:Gồm|Hợp bởi|Với|Ví dụ|Hình|Phương án|Đơn vị|Khi toàn bộ)\b/u.test(sentence)) return false;
  if (/\b(?:Hình|hình)\s+\d|https?:\/\/|www\./u.test(sentence)) return false;
  if (/[;:]$/.test(sentence) || (sentence.match(/[()]/g) || []).length % 2) return false;
  if ((sentence.match(/\p{L}/gu) || []).length / sentence.length < .7) return false;
  // Many title-case cells in one sentence indicate a flattened multi-column table.
  if ((sentence.match(/(?:^|\s)\p{Lu}\p{Ll}+/gu) || []).length > 4) return false;
  // Runs of isolated glyphs signal extraction damage, not reliable theory.
  return !/(?:\p{L}\s+){3,}\p{L}(?:\s|$)/u.test(sentence);
}

export function separateHeadings(text) {
  const lines = text.replace(/Hình\s+\d+(?:[.,]\d+)*[^\n]*/gu, '\n\n')
    .replace(/\nLà\s+/gu, ' là ').split('\n');
  return lines.map((line, index) => {
    const next = lines[index + 1] || '';
    // A short title followed by a new explicit assertion is not its subject.
    const heading = /^\p{Lu}/u.test(line) && line.length < 100 && !/[.!?;:]$/.test(line)
      && !/\s(?:là|có|gồm|được|thì|và|của)\s/u.test(line)
      && /^\p{Lu}/u.test(next) && /\s(?:là|có|được)(?:\s|$)/u.test(next);
    return heading ? `\n\n${line}\n\n` : line;
  }).join('\n');
}

export function topicHeading(line) {
  const match = line.match(/^(?:\d+[.)]|[IVX]+[.)])\s+(.{4,100})$/u);
  if (!match || /[=\uFFFD\uE000-\uF8FF]/u.test(match[1])) return null;
  return match[1].replace(/[:.]$/, '').trim();
}

const foldTopic = (value) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();

const MAJOR_SECTION_PREFIX =
  '(?:CHƯƠNG|BÀI|CHỦ ĐỀ|CHUYÊN ĐỀ|PHẦN|CHAPTER|UNIT|LESSON|TOPIC|SECTION|PART)';
const HEADING_LINE_RE = new RegExp(
  `^(?:${MAJOR_SECTION_PREFIX}\\s+\\d+(?:\\s*[-–]\\s*\\d+)*\\s*[:|.-]?\\s*|[IVX]+[.)]\\s+|[A-Z][.)]\\s+|\\d+\\s*\\|\\s*|\\d+[.)]\\s+)(.{4,95})$`,
  'iu',
);
const MAJOR_HEADING_RE = new RegExp(
  `^(?:${MAJOR_SECTION_PREFIX}|[IVX]+[.)]|[A-Z][.)]|\\d+\\s*\\|)`,
  'u',
);

export function extractDocumentTopics(pages = []) {
  if (!Array.isArray(pages)) return [];

  // Pass 0: Detect if the document is structured primarily as numbered Study Guide Questions ("Câu 1. ...", "Câu 2. ...").
  const questionHeadings = [];
  const seenQuestions = new Set();
  for (const page of pages) {
    const lines = cleanDocumentText(page?.text || '').split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.length > 140) continue;
      const qm = line.match(/^(Câu(?:\s+hỏi)?\s+\d+)\s*[:.)-]?\s+(.{6,115})$/iu);
      if (!qm) continue;
      const label = qm[1].replace(/\s+/g, ' ').trim();
      const body = qm[2].trim().replace(/[.]+$/, '').trim();
      const fullTitle = `${label}: ${body}`;
      const key = foldTopic(label);
      if (!seenQuestions.has(key)) {
        seenQuestions.add(key);
        questionHeadings.push(fullTitle);
      }
    }
  }
  if (questionHeadings.length >= 2) {
    return questionHeadings.slice(0, 24);
  }

  const candidates = [];
  const subHeadingFreq = new Map();

  for (const page of pages) {
    const lines = cleanDocumentText(page?.text || '').split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.length > 110 || /[=\uFFFD\uE000-\uF8FF]/u.test(line)) continue;
      if (/^[a-z][.)]\s+/u.test(line)) continue;
      const m = line.match(HEADING_LINE_RE);
      if (!m) continue;
      const isMajor = MAJOR_HEADING_RE.test(line);
      let title = m[1].trim().replace(/[:.;,-]+$/, '').trim();
      const mergedCapsMatch = title.match(/^([\p{Lu}\d\s–-]{6,}?)\s+(\p{Lu}\p{Ll}.{15,})$/u);
      if (mergedCapsMatch) {
        title = mergedCapsMatch[1].trim();
      }
      const letters = title.match(/\p{L}/gu) || [];
      const capitals = title.match(/\p{Lu}/gu) || [];
      const isAllCaps = letters.length >= 4 && capitals.length / letters.length > 0.7;
      if (!isMajor && !isAllCaps) {
        if (/[.!?]$/.test(line) || /[.:;?,()]/.test(title) || title.split(/\s+/u).length > 7) {
          continue;
        }
      } else if (!isAllCaps && title.split(/\s+/u).length > 10) {
        continue;
      }
      const key = foldTopic(title);
      if (!key || key.length < 4) continue;
      if (!isMajor && !isAllCaps) {
        subHeadingFreq.set(key, (subHeadingFreq.get(key) || 0) + 1);
      }
      candidates.push({ title, key, isMajor, isAllCaps });
    }
  }

  const topics = [];
  const seen = new Set();
  for (const { title, key, isMajor, isAllCaps } of candidates) {
    if (seen.has(key)) continue;
    // Sub-headings repeated across multiple sections (e.g., "1. Khái niệm", "4. Ý nghĩa")
    // or bare single-word numbered labels without a domain subject are structural templates, not standalone topics.
    if (!isMajor && !isAllCaps) {
      const wordCount = key.split(' ').length;
      if ((subHeadingFreq.get(key) || 0) >= 2 || wordCount < 3) continue;
    }
    seen.add(key);
    topics.push(title);
    if (topics.length >= 24) break;
  }
  return topics;
}
