import { documentRequest } from './documentRequest.js';
import { questionSectionScope } from './questionSectionScope.js';
import { normalizeConceptText, requestContentTerms } from './queryTerms.js';
import { sectionStructureRequest } from './sectionStructureAnswer.js';

// Rewriting may add search terms, normalize accents, or remove polite wording.
// It must not silently discard the requested object, a subtype, a condition,
// negation or a number. A direct request remains a useful search query itself.
const requestTerms = (value) => requestContentTerms(value, ['nhu', 'nao', 'va']);

function directQuery(question, understanding) {
  if (
    understanding.referenceId ||
    understanding.continuity ||
    understanding.needsClarification ||
    !understanding.query
  )
    return understanding;
  const rewritten = new Set(requestTerms(understanding.query));
  return requestTerms(question).every((word) => rewritten.has(word))
    ? understanding
    : { ...understanding, query: question };
}

function globalStructureQuestion(question) {
  const text = normalizeConceptText(question);
  if (
    !/\b(?:tai lieu|pdf|file|van ban|documents?|handbooks?|textbooks?|books?|reports?|manuals?|syllabus|slides?)\b/u.test(
      text,
    )
  )
    return false;
  // Semantic structure labels alone are insufficient to widen scope. A named
  // subject left in the question must go through focused answer ket_qua_kiem_chung.
  const remaining = text
    .replace(
      /\b(?:tai lieu|van ban|noi dung|chu de|chuyen de|muc luc|bao nhieu|tong quan|tong cong|cau truc|tat ca|toan bo|da tai len|dang chon|da chon|trong tam|y chinh)\b/gu,
      ' ',
    )
    .replace(
      /\b(?:pdf|file|documents?|handbooks?|textbooks?|books?|reports?|manuals?|syllabus|slides?|chuong|phan|bai|muc|chinh|hay|vui|long|cho|toi|minh|ban|biet|gom|co|bao|may|nao|gi|cua|trong|nay|tren|ve|la|cac|nhung|nhu|the|va|de|cap|trinh|bay|liet|ke|noi|tom|tat|please|can|could|you|tell|me|show|list|give|how|many|what|which|main|parts?|chapters?|sections?|lessons?|units?|topics?|contents?|outline|structure|overview|does|do|is|are|the|my|this|these|that|those|uploaded|selected|all|of|in|on|about|and|its|it|contain|contains|include|includes|consist|consists|discuss|discusses|discussed|cover|covers|covered)\b/gu,
      ' ',
    )
    .replace(/[^\p{L}\p{N}]+/gu, '');
  return !remaining;
}

// Classifier intent describes an action, not how much of a PDF may be used.
// The explicit scope in the learner's latest question takes precedence over
// semantic labels, history references and reusable whole-document summaries.
export function constrainQuestionFocus(question, understanding = {}) {
  if (understanding.intent === 'translate') return { ...understanding, query: question };
  understanding = directQuery(question, understanding);
  const sectionScope = questionSectionScope(question);
  const structureRequest = sectionScope ? sectionStructureRequest(question) : null;
  const overview =
    !!structureRequest ||
    understanding.sectionScope?.overview === true ||
    understanding.intent === 'summary' ||
    /tom tat|tong quan|noi dung chinh|noi ve.*(?:gi|nao)|\b(?:co|gom|hoc)\s+(?:nhung\s+)?gi\b|(?:what|overview|summary|summari[sz]e)/u.test(
      normalizeConceptText(question),
    );
  if (sectionScope)
    return {
      ...understanding,
      intent:
        !!structureRequest ||
        understanding.intent === 'summary' ||
        understanding.intent === 'casual' ||
        (overview && understanding.intent === 'clarify')
          ? 'knowledge'
          : understanding.intent || 'knowledge',
      query: question,
      overview: false,
      structureRequest: undefined,
      summaryScope: 'focused',
      sectionScope: {
        ...sectionScope,
        overview,
        ...(structureRequest ? { structureRequest } : {}),
      },
      referenceId: null,
      ...(overview
        ? { needsClarification: false, clarification: undefined, exerciseContext: undefined }
        : {}),
    };
  const document = documentRequest(question);
  if (document) return { ...document, summaryScope: 'documents' };
  if (understanding.overview && !globalStructureQuestion(question))
    return {
      ...understanding,
      intent: 'knowledge',
      overview: false,
      structureRequest: undefined,
      summaryScope: 'focused',
      query: question,
    };
  // A topic summary must preserve its question and pass the normal relevance
  // verifier. It cannot read a cached summary of every chapter in the PDF.
  if (understanding.intent === 'summary' && !understanding.overview)
    return {
      ...understanding,
      intent: 'knowledge',
      summaryScope: 'focused',
      query: understanding.referenceId ? understanding.query : question,
    };
  return understanding;
}
