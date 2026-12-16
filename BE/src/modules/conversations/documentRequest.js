import { normalizeConceptText } from './queryTerms.js';

export const DOCUMENT_STRUCTURE_REQUESTS = Object.freeze([
  'none',
  'outline',
  'count_parts',
  'count_chapters',
  'count_lessons',
  'count_topics',
  'count_sections',
]);

export function structureUnderstanding(kind, question) {
  if (!DOCUMENT_STRUCTURE_REQUESTS.includes(kind) || kind === 'none') return null;
  return {
    intent: 'summary',
    overview: true,
    structureRequest: kind,
    query: question,
    understandingSource: 'document-request',
  };
}

// Deliberately narrow: named-topic summaries and referential follow-ups still
// go through semantic understanding rather than losing their scope.
export function documentRequest(question) {
  const text = normalizeConceptText(question)
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[.!?]+$/u, '')
    .replace(/^(?:hay|vui long|giup (?:toi|minh)|cho (?:toi|minh) biet) /u, '');
  const target =
    '(?:(?:tat ca |cac |nhung )?(?:tai lieu|pdf|file pdf|file|van ban)(?: (?:nay|tren|da tai len|da chon|dang chon))?)';
  const units = '(phan(?: chinh)?|chuong|bai(?: hoc)?|chu de|chuyen de|muc(?: lon)?)';
  const count = text.match(
    new RegExp(
      `^(?:${target} (?:bao gom|gom|co|duoc chia (?:lam|thanh)) (?:tong cong )?(?:bao nhieu|may) ${units}|(?:trong )?${target} co (?:tat ca )?(?:bao nhieu|may) ${units}|(?:co )?(?:bao nhieu|may) ${units} (?:cua|trong) ${target})(?: (?:va do la nhung (?:phan|chuong|bai|muc) nao|tat ca))?$`,
      'u',
    ),
  );
  if (count) {
    const unit = count.slice(1).find(Boolean);
    const kind = /^chuong/u.test(unit)
      ? 'chapters'
      : /^bai/u.test(unit)
        ? 'lessons'
        : /^(?:chu de|chuyen de)/u.test(unit)
          ? 'topics'
          : /^muc/u.test(unit)
            ? 'sections'
            : 'parts';
    return structureUnderstanding(`count_${kind}`, question);
  }
  if (
    new RegExp(
      `^(?:${target} (?:gom|co|de cap|trinh bay)(?: nhung| cac)? (?:noi dung|chu de|chuong|phan)(?: chinh)? nao|(?:liet ke |cho (?:toi|minh) biet )?(?:cac |nhung )?(?:noi dung|chu de|chuong|phan)(?: chinh)? (?:cua|trong) ${target}|(?:muc luc|tong quan) (?:cua |ve )?${target})$`,
      'u',
    ).test(text)
  )
    return structureUnderstanding('outline', question);
  if (
    new RegExp(
      `^(?:(?:hay|vui long|giup toi|giup minh) )?(?:tom tat|tom tat lai|tao lai (?:ban )?tom tat) (?:cac y chinh va kien thuc trong tam cua |(?:noi dung |toan bo |ngan gon )?)${target}(?: (?:cho toi|cho minh|ngan gon))?$`,
      'u',
    ).test(text)
  )
    return {
      intent: 'summary',
      overview: false,
      query: question,
      regenerateSummary: /tom tat lai|tao lai/u.test(text),
      understandingSource: 'document-request',
    };
  return null;
}
