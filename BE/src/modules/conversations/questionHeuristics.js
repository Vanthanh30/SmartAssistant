// Deterministic fallback for unavailable or invalid semantic classification.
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
  return (
    isDocumentSummary(question) &&
    /tom tat\s+lai|tao lai\s+(?:ban\s+)?tom tat/iu.test(fold(question))
  );
}

export function resolveFollowup(question = '', history = []) {
  const cleaned = normalizeUserQuestion(question);
  if (!cleaned) return { query: cleaned, needsClarification: true };
  const reference = resolveExerciseReference(cleaned, history);
  if (reference) return reference;
  const ambiguousAlone = /^(?:tính giúp|cái gì|như thế nào)[?.!]*$/iu.test(cleaned);
  if (ambiguousAlone && !history.length) {
    return { query: cleaned, needsClarification: true };
  }
  return { query: cleaned, needsClarification: false };
}

function isShortExerciseRequest(question = '') {
  const text = fold(question)
    .trim()
    .replace(/[.!?]+$/u, '')
    .replace(/\s+/gu, ' ');
  return (
    /^(?:(?:hay|vui long) )?(?:giai(?: tiep| chi tiet)?|tinh|lam)(?: giup| ho)?(?: (?:toi|minh|em))?(?: di| nhe| a)?$/u.test(
      text,
    ) || /^(?:cho|dua) (?:loi giai|dap an)(?: di| nhe)?$/u.test(text)
  );
}

export function isExerciseRequest(question = '') {
  const text = fold(question);
  return (
    isShortExerciseRequest(question) ||
    /\b(?:giai\s+(?:(?:giup|ho)\s+)?(?:bai|vi du)|loi giai|giai chi tiet|tinh\s+(?:giup|ho)|lam\s+bai|dap an\s+(?:bai|vi du))\b/u.test(
      text,
    ) ||
    (/^tinh\b/u.test(text) && /\d/u.test(text))
  );
}

export function resolveExerciseReference(question = '', history = []) {
  const text = fold(question);
  const implicit = isShortExerciseRequest(question);
  if (
    !isExerciseRequest(question) ||
    (!implicit &&
      !/\b(?:tren|vua|do|nay|vua roi|ban dua|da neu|(?:vi du|bai(?: tap)?)\s+(?:(?:thu|so)\s+)?\d+)\b/u.test(
        text,
      ))
  )
    return null;
  if (/[:\n].*\d.*[=°]|\b(?:cho|biet|tha)\b.*\d/u.test(text)) return null;
  const previous = [...history]
    .reverse()
    .find(
      (turn) =>
        turn.role === 'assistant' &&
        typeof turn.content === 'string' &&
        /\b(?:vi du|bai tap|de bai)\b/u.test(fold(turn.content)) &&
        !/chua ro noi dung|vui long cung cap.*de bai|chua co de bai/u.test(fold(turn.content)),
    );
  if (!previous)
    return {
      query: question,
      needsClarification: true,
      clarification:
        'Mình chưa thấy đề bài hoặc ví dụ được nhắc tới trong hội thoại này. Bạn gửi đề bài cần giải nhé.',
    };
  const headings = [...previous.content.matchAll(/(?:^|\n|[.!?:]\s+)\d+[.)]\s+([^:\n]{4,160})/gu)]
    .map((match) => match[1].trim())
    .slice(0, 4);
  const topic = headings.length ? headings.join('; ') : previous.content.slice(0, 350);
  return {
    query: `${implicit ? 'Giải bài tập vừa nêu' : question}\nNội dung bài tập đang trao đổi: ${topic}`,
    needsClarification: false,
    exerciseContext: previous.content,
  };
}

export const clarificationAnswer = (message) => ({
  trang_thai: 'insufficient_context',
  noi_dung_tra_loi:
    message ||
    'Bạn muốn hỏi về khái niệm hoặc đối tượng nào trong tài liệu? Vui lòng nêu rõ tên để mình tra cứu đúng nguồn.',
  sources: [],
  model: null,
  ket_qua_kiem_chung: 'không đủ ngữ cảnh',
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

export function isFormulaRequest(question = '') {
  return /cong thuc|bieu thuc|so mol/u.test(fold(question));
}
