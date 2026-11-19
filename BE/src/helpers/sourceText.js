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

const GENERIC_HEADINGS =
  /^(?:khai niem|dinh nghia|cong thuc(?: thuong dung)?|cach dung|ung dung(?: thuc te)?|vi du|luu y|bai tap|tom tat|ket luan|y nghia|phan biet|so sanh|diem giong nhau|diem khac nhau|tinh chat(?: quan trong)?|nguyen tac|dien bien|cac thanh phan(?: tham gia)?)$/i;

export function extractDocumentTopics(pages = []) {
  if (!Array.isArray(pages)) return [];
  const topics = [];
  const seen = new Set();
  for (const page of pages) {
    const lines = cleanDocumentText(page?.text || '').split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.length > 110 || /[=\uFFFD\uE000-\uF8FF]/u.test(line)) continue;
      const m = line.match(
        /^(?:(?:CHƯƠNG|BÀI|CHỦ ĐỀ|CHUYÊN ĐỀ|PHẦN)\s+\d+(?:\s*[-–]\s*\d+)*\s*[:|.-]?\s*|[IVX]+[.)]\s+|\d+\s*\|\s*|\d+[.)]\s+)(.{4,95})$/iu,
      );
      if (!m) continue;
      const isMajor = /^(?:CHƯƠNG|BÀI|CHỦ ĐỀ|CHUYÊN ĐỀ|PHẦN|[IVX]+[.)]|\d+\s*\|)/iu.test(line);
      const title = m[1].trim().replace(/[:.;,-]+$/, '').trim();
      const letters = title.match(/\p{L}/gu) || [];
      const capitals = title.match(/\p{Lu}/gu) || [];
      const isAllCaps = letters.length >= 4 && capitals.length / letters.length > 0.7;
      if (!isMajor && !isAllCaps) {
        if (/[.!?]$/.test(line) || title.split(/\s+/u).length > 8) continue;
        if (
          /\b(?:diễn tả|nhấn mạnh|tả một|thường tiếp theo|cũng được dùng|khi đoán|khi chỉ dự định|trình bày|nêu rõ|có những loại nào|giúp tế bào|hỗ trợ các|kiểm soát các|ngăn cách|gồm những)\b/iu.test(
            title,
          )
        )
          continue;
      }
      if (/\b(?:gồm những nội dung|dưới đây là phần)\b/iu.test(title)) continue;
      const key = foldTopic(title);
      if (!key || key.length < 4 || GENERIC_HEADINGS.test(key) || seen.has(key)) continue;
      seen.add(key);
      topics.push(title);
      if (topics.length >= 24) break;
    }
    if (topics.length >= 24) break;
  }
  return topics;
}
