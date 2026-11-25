import { normalizeConceptText } from './queryTerms.js';

const fold = normalizeConceptText;

export function normalizeUserQuestion(question = '') {
  return String(question).trim().normalize('NFC');
}

export function understandFromSources(question) {
  return { query: normalizeUserQuestion(question), changes: [] };
}

export function isDocumentSummary(question = '') {
  const text = fold(question).trim();
  return /^(?:(?:hay|vui long|giup toi|giup minh)\s+)*(?:tom tat\s+(?:lai\s+)?|tao lai\s+(?:ban\s+)?tom tat\s+)(?:(?:ngan gon|toan bo|noi dung)\s+)*(?:tai lieu|cac tai lieu|pdf|file pdf|file|van ban)(?:\s+(?:tren|nay|da tai len|da cung cap|cho toi|cho minh|ngan gon))*[.!?]*$/.test(
    text,
  );
}

export function regenerateSummary(question = '') {
  return isDocumentSummary(question) && /tom tat\s+lai|tao lai\s+(?:ban\s+)?tom tat/iu.test(fold(question));
}

export function resolveFollowup(question = '', history = []) {
  const cleaned = normalizeUserQuestion(question);
  if (!cleaned) return { query: cleaned, needsClarification: true };
  const ambiguousAlone = /^(?:tính giúp|cái gì|như thế nào)[?.!]*$/iu.test(cleaned);
  if (ambiguousAlone && !history.length) {
    return { query: cleaned, needsClarification: true };
  }
  return { query: cleaned, needsClarification: false };
}

export const clarificationAnswer = (message) => ({
  status: 'insufficient_context',
  answer:
    message ||
    'Bạn muốn hỏi về khái niệm hoặc đối tượng nào trong tài liệu? Vui lòng nêu rõ tên để mình tra cứu đúng nguồn.',
  sources: [],
  model: null,
  verification: 'không đủ ngữ cảnh',
});

export function isCasualQuestion(question = '') {
  const cleaned = question.trim().replace(/[?.!,~]+$/u, '');
  const text = fold(cleaned).replace(/\s+/g, ' ');
  if (
    /\b(?:la gi|cong thuc|cach dung|cach su dung|dau hieu|vi du|so sanh|phan biet|tom tat|dinh nghia|khai niem|bai tap|giai thich)\b/u.test(
      text,
    )
  )
    return false;
  return (
    /^(?:hi|hello|hey|alo|xin chao|chao|chao ban|chao tro ly|chao ai|chao buoi sang|chao buoi trua|chao buoi chieu|chao buoi toi|tam biet|bye|goodbye|cam on|cam on ban|cam on nha|cam on nhieu|thanks|thank you|ok|oke|okay|da hieu|hieu roi)(?:\s+(?:ban|tro ly|ai|nha|nhe|a))?$/u.test(
      text,
    ) ||
    /^(?:ban la ai|ban ten la gi|ban ten gi|ban co the lam gi|ban giup gi duoc|ban biet lam gi|ban khoe khong|hom nay ban the nao|khoe khong|ban co buon khong|ke chuyen vui|ke chuyen cuoi|noi chuyen vui|tam su|buon qua|chan qua|met qua|hoc met qua|ap luc qua|co gang len)(?:[\s,]+.*)?$/u.test(
      text,
    ) ||
    /\b(?:hom nay.*(?:met|buon|chan|vui)|hoc.*(?:met|chan|ap luc|nang qua)|ke chuyen\s+(?:vui|cuoi)|tro chuyen|tam su)\b/u.test(
      text,
    )
  );
}

export function isExampleRequest(question = '') {
  const text = fold(question);
  return /\b(?:vi du|cho vi du|lay vi du|neu vi du|dua vi du|minh hoa|bai tap vi du|cau vi du|viet cau)\b/.test(
    text,
  );
}
