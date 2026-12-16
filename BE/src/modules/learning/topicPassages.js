import { decodeVniText } from '../conversations/documentAnswer.js';

const fold = (value) =>
  decodeVniText(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()
    .replace(/\bsimple future\b/g, 'tuong lai don simple future')
    .replace(/\bsimple present\b/g, 'hien tai don simple present')
    .replace(/\bsimple past\b/g, 'qua khu don simple past')
    .replace(/\bpast continuous\b/g, 'qua khu tiep dien past continuous')
    .replace(/\bpresent continuous\b/g, 'hien tai tiep dien present continuous')
    .replace(/\bfuture continuous\b/g, 'tuong lai tiep dien future continuous')
    .replace(/\bpresent perfect\b/g, 'hien tai hoan thanh present perfect')
    .replace(/\bpast perfect\b/g, 'qua khu hoan thanh past perfect')
    .replace(/\bfuture perfect\b/g, 'tuong lai hoan thanh future perfect')
    .replace(/\b(vat|inh|nguyen|hop|xu)\s+ly\b/g, '$1 li')
    .replace(/\bly\s+(thuyet|tuong|hoc|luong)\b/g, 'li $1')
    .replace(/\bky\s+(thuat|nang|luat|nguyen|tu)\b/g, 'ki $1')
    .replace(/\bdinh luat 1\b/g, 'dinh luat i')
    .replace(/\bdinh luat 2\b/g, 'dinh luat ii')
    .replace(/\bdinh luat 3\b/g, 'dinh luat iii')
    .replace(/\brna\b/g, 'arn')
    .replace(/\bdna\b/g, 'adn')
    .replace(/\s+/gu, ' ')
    .trim();

const STOP_WORDS = new Set([
  'thi',
  'bai',
  'chuong',
  'chu',
  'de',
  'chuyen',
  'phan',
  'muc',
  'cau',
  'hoi',
  'va',
  'cua',
  'cac',
  'trong',
  've',
  'la',
  'gi',
]);

function topicTokens(text) {
  return (fold(text).match(/[a-z0-9]+/g) || []).filter((w) => !STOP_WORDS.has(w));
}

function matchesTopic(targetText, topicNeedle, isHeading = false) {
  const foldedTarget = fold(targetText);
  const cleanNeedle = topicNeedle
    .replace(
      /^(?:(?:cau(?:\s+hoi)?|chuong|phan|bai|chu de|chuyen de|muc|chapter|part|unit|lesson|topic|module)\s+(?:[ivxlcdm]+|\d+(?:\s*[-–,]\s*\d+)*)\s*[:.)-]?\s*|thi\s+)/g,
      '',
    )
    .trim();
  if (!cleanNeedle) return false;
  if (foldedTarget.includes(topicNeedle) || foldedTarget.includes(cleanNeedle)) return true;
  if (!isHeading) return false;
  if (cleanNeedle.includes(foldedTarget) && foldedTarget.length >= 4) return true;

  // Token-level match on headings when exact phrase differs slightly (e.g. "tuong lai don" vs "THÌ TƯƠNG LAI")
  const nTokens = topicTokens(cleanNeedle);
  if (!nTokens.length) return false;
  const tTokens = new Set(topicTokens(foldedTarget));

  for (const mod of ['tiep', 'hoan']) {
    if (tTokens.has(mod) && !nTokens.includes(mod)) return false;
  }
  const hits = nTokens.filter((t) => tTokens.has(t)).length;
  const coreTokens = nTokens.filter((t) => t !== 'don');
  const coreHits = coreTokens.filter((t) => tTokens.has(t)).length;
  return hits === nTokens.length || (coreTokens.length >= 2 && coreHits === coreTokens.length);
}

// Select exact named sections before sending evidence to AI. Original text/offsets stay intact.
export function topicRanges(content, topics) {
  if (!topics?.length) return [{ start: 0, end: content.length }];
  const decodedContent = decodeVniText(content);
  const headings = [
    ...decodedContent.matchAll(
      /^\s*(?:#{1,3}\s+|(?:CÂU(?:\s+HỎI)?|CHƯƠNG|BÀI|CHỦ ĐỀ|CHUYÊN ĐỀ|PHẦN|MỤC|VẤN ĐỀ|CHAPTER|UNIT|LESSON|TOPIC|SECTION|MODULE|PART)\s+(?:[IVXLCDM]+|\d+(?:\s*[-–]\s*\d+)*)\s*[:|.-]?\s*|[IVX]+[.)]\s+|[A-Z][.)]\s+|\d+(?:\.\d+)*\s*(?:[.)|])\s+)([^\n]+)$/gimu,
    ),
  ].filter((m) => {
    const title = m[1].trim();
    const isMajor =
      /^\s*(?:#{1,3}\s+|[IVX]+[.)]\s+|[A-Z][.)]\s+|\d+\s*\|\s+|(?:CÂU(?:\s+HỎI)?|CHƯƠNG|BÀI|CHỦ ĐỀ|CHUYÊN ĐỀ|PHẦN|MỤC|VẤN ĐỀ|CHAPTER|UNIT|LESSON|TOPIC|SECTION|MODULE|PART)\s)/iu.test(
        m[0],
      );
    const letters = title.match(/\p{L}/gu) || [];
    const capitals = title.match(/\p{Lu}/gu) || [];
    const isAllCaps = letters.length >= 4 && capitals.length / letters.length > 0.7;
    return isMajor || isAllCaps || (!/[.!?]$/.test(title) && title.split(/\s+/u).length <= 10);
  });
  const needles = topics.map(fold).filter(Boolean);
  const matches = headings.filter((match) =>
    needles.some(
      (topic) => matchesTopic(match[0], topic, true) || matchesTopic(match[1], topic, true),
    ),
  );
  if (matches.length)
    return matches.map((match) => ({
      start: match.index,
      end: headings.find((next) => next.index > match.index)?.index ?? content.length,
    }));
  // Unstructured chunks may not expose section boundaries. Keep only chunks naming a topic;
  // generation and semantic ket_qua_kiem_chung still enforce exact requested topics.
  return needles.some((topic) => matchesTopic(content, topic, false))
    ? [{ start: 0, end: content.length }]
    : [];
}

export function topicsCovered(verdict, topics, so_cau_hoi = Infinity) {
  if (!topics?.length) return true;
  const covered = verdict?.coveredTopicIndices;
  if (!Array.isArray(covered)) return false;
  if (topics.length > so_cau_hoi) {
    return new Set(covered).size >= Math.min(topics.length, Math.max(1, so_cau_hoi));
  }
  return topics.every((_, index) => covered.includes(index));
}
