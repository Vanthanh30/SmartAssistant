import { documentRequest } from './documentRequest.js';
import { questionSectionScope } from './questionSectionScope.js';
import { normalizeConceptText, requestContentTerms } from './queryTerms.js';
import { fallbackUnderstanding } from './questionUnderstanding.js';
import { listedSections } from './listedSections.js';

const normalized = (value) =>
  String(value || '')
    .normalize('NFC')
    .trim();
const fold = (value) =>
  normalizeConceptText(value)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
const successful = (value) => value === 'DA_TRA_LOI' || value === 'answered';
const failed = (value) =>
  ['KHONG_DU_NGU_CANH', 'THAT_BAI', 'insufficient_context', 'failed'].includes(value);

function wording(question) {
  return fold(question)
    .replace(/\b(?:cuthe|cu thehon)\b/gu, 'cu the')
    .replace(/\bchitiet\b/gu, 'chi tiet')
    .replace(/\bgiai thih\b/gu, 'giai thich')
    .replace(/\b(?:pls|plz)\b/gu, 'please')
    .replace(
      /^(?:(?:ban|hay|vui long|lam on|xin|giup|cho|toi|minh|em|co the|can you|could you|please)\s+)+/u,
      '',
    )
    .replace(/(?:\s+(?:di|nhe|nha|a|nua|cho toi|cho minh|giup toi|giup minh|please))+$/u, '')
    .trim();
}

// These are conversational actions, never a list of document subjects. A
// named topic left after the action is deliberately handled as a new request.
function actionFor(question) {
  const text = wording(question);
  if (pluralContentRequest(text)) return 'contents';
  const referent =
    '(?:phan|muc|noi dung|chu de|bai|chuong|y|lap luan|van de|cai) (?:do|nay|ay|tren|vua roi|vua noi|vua giai thich)';
  const previous = `(?:${referent}|(?:the )?(?:previous|last|above|that|this) (?:answer|giai_thich|section|part|topic|point)|no|chung|it|this|that)`;
  const target = `(?:\\s+(?:ve|cho|cua|about|on|of|for))?\\s*(?:${previous})?`;
  if (
    new RegExp(
      `^(?:cach (?:dung|su dung|ap dung)|cong dung|truong hop (?:su dung|ap dung)|usage|uses|how to use)${target}$`,
      'u',
    ).test(text)
  )
    return 'usage';
  if (new RegExp(`^(?:dau hieu(?: nhan biet)?|cach nhan biet)${target}$`, 'u').test(text))
    return 'recognition';
  if (new RegExp(`^(?:dieu kien(?: ap dung| su dung)?)${target}$`, 'u').test(text))
    return 'conditions';
  if (
    new RegExp(
      `^(?:${referent}) (?:gom|co|bao gom)(?: nhung| cac)? (?:gi|phan nao|muc nao|noi dung nao)$`,
      'u',
    ).test(text) ||
    /^(?:what does (?:it|that|this|that section|that chapter) (?:include|contain)|what are (?:its|their|the) parts)$/u.test(
      text,
    )
  )
    return 'structure';
  if (
    new RegExp(
      `^(?:(?:lay|neu|dua|them|cho)(?: them)? )?(?:(?:\\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|vai|mot vai) )?(?:cau )?(?:vi du|vd)(?: (?:them|nua|cu the(?: hon)?|de hieu(?: hon)?|minh hoa|don gian(?: hon)?|va))*${target}(?: (?:cu the|de hieu|minh hoa))?$`,
      'u',
    ).test(text) ||
    new RegExp(
      `^(?:(?:give|show)(?: me)? )?(?:more )?(?:an? |some |another |\\d+ )?examples?${target}$`,
      'u',
    ).test(text)
  )
    return 'example';
  if (
    new RegExp(
      `^(?:cu the(?: hon)?|chi tiet(?: hon)?|noi ro(?: hon)?|ro rang hon|ky hon|sau hon|phan tich(?: ky| sau)?(?: hon)?|dao sau|elaborate|more details?|in more detail|tell me more|go deeper|be more specific|expand)${target}$`,
      'u',
    ).test(text)
  )
    return 'detail';
  if (
    new RegExp(
      `^(?:giai thich(?: lai| them| ro hon| ky hon| chi tiet hon)?|trinh bay lai|explain(?: again| more| further)?|clarify|rephrase)${target}(?: again)?$`,
      'u',
    ).test(text)
  )
    return 'explain';
  if (
    new RegExp(
      `^(?:noi tiep|trinh bay tiep|viet tiep|tiep tuc|giai thich tiep|continue|go on|keep going|carry on)${target}$`,
      'u',
    ).test(text)
  )
    return 'continue';
  if (
    new RegExp(
      `^(?:ngan gon hon|ngan hon|rut gon(?: lai)?|tom tat(?: lai)?|make (?:it|this|that) shorter|shorter|more concise|summari[sz]e)${target}$`,
      'u',
    ).test(text)
  )
    return 'shorten';
  return null;
}

function pluralContentRequest(text) {
  const generic = new Set(
    'liet ke biet contents parts sections chapters topics summarize summarise'.split(' '),
  );
  return (
    /\b(?:(?:cac|nhung|tung|moi) (?:phan|muc|chuong|bai|chu de)|(?:those|these|the above|the listed) (?:parts|sections|chapters|topics))\b/u.test(
      text,
    ) &&
    /\b(?:do|nay|ay|tren|vua|da neu|da liet ke|those|these|above|listed)\b/u.test(text) &&
    /\b(?:noi dung|giai thich|trinh bay|tom tat|noi ro|phan tich|contents?|explain|describe|summari[sz]e)\b/u.test(
      text,
    ) &&
    text.split(' ').every((word) => referenceWords.has(word) || generic.has(word))
  );
}

function explicitScope(question) {
  return (
    !!questionSectionScope(question) ||
    !!documentRequest(question) ||
    /\b(?:trang|pages?)\s*(?:thu|so|number)?\s*\d/u.test(fold(question))
  );
}

// A semantic reference may use wording outside the fast-path patterns. Allow
// generic operations and facets, but do not let a demonstrative such as "này"
// silently attach a newly named subject to an unrelated earlier chapter.
const referenceWords = new Set(
  (
    'ban hay vui long lam on xin giup cho toi minh em muon can co the mot vai tung moi cac nhung ca tat ' +
    'cu the chi tiet hon nua them ky sau dao ro rang chut it lai de hieu don gian ngan gon rut tom tat ' +
    'noi trinh bay viet doc giai thich phan tich lam sang to lay neu dua vi du vd minh hoa tiep tuc ' +
    'phan muc noi dung chu de bai chuong y lap luan van de cai cau tra loi ket qua buoc cach ly do ' +
    'do nay ay no chung vay tren duoi vua roi truoc sau dau tien gan nhat da duoc dang la gi nao sao ' +
    'tai vi khi o ve cho cua bang tu den voi va hoac nhung ma nhu the nao nhu vay tai sao vi sao ' +
    'moi lien he giua khac nhau giong truong hop ap dung nguyen nhan uu nhuoc diem han che dac tinh ' +
    'hoc nen bat dau thu tu uu tien can nham tap trung on luyen ' +
    'please can could would you me i we us want need help tell show give explain clarify unpack elaborate ' +
    'expand describe discuss rephrase rewrite present make more less detail details specific specifically ' +
    'clear clearly easier simple simply simpler shorter concise deeply deeper further again continue ' +
    'go on keep going carry examples example another some each every all first last previous earlier ' +
    'above below that this it its their those these they them answer response giai_thich reasoning ' +
    'section part chapter topic subject content point argument step steps result results idea ideas ' +
    'what which why how when where does do did is are was were of for about on in to from with and or ' +
    'the a an as than then before after relation relationship between difference different similar ' +
    'application apply reason reasons advantage advantages disadvantage disadvantages limitation limitations ' +
    'learn learning study studying start begin should focus order priority priorities revise revision'
  ).split(/\s+/u),
);

function semanticReference(question, understanding, history) {
  if (
    !understanding.referenceId ||
    understanding.needsClarification ||
    ![
      'knowledge',
      'explain',
      'continue',
      'example',
      'formula',
      'solve',
      'summary',
      'study_plan',
    ].includes(understanding.intent)
  )
    return null;
  const selected = history.find(
    (turn) => turn.role === 'assistant' && turn.id === understanding.referenceId,
  );
  if (!selected) return null;
  // An explicit semantic reference can support unfamiliar follow-up wording,
  // but cannot make a new named subject inherit the previous subject.
  const text = fold(question);
  const deictic =
    /\b(?:do|nay|ay|no|chung|vay|tren|vua|truoc|it|this|that|those|these|previous|earlier|above|its|their)\b/u.test(
      text,
    );
  if (
    (!deictic && !['explain', 'continue', 'example', 'summary'].includes(understanding.intent)) ||
    text.split(' ').some((word) => !referenceWords.has(word)) ||
    /\b(?:chuyen sang|chu de moi|noi dung moi|cau hoi moi|new topic|instead|switch to)\b/u.test(
      text,
    )
  )
    return null;
  return selected;
}

function clarification(question, understanding, action) {
  return {
    ...understanding,
    intent: 'clarify',
    query: question,
    resolvedQuestion: question,
    originalQuestion: question,
    referenceId: null,
    needsClarification: true,
    clarification:
      action === 'example'
        ? 'Bạn muốn mình lấy ví dụ về nội dung nào?'
        : action === 'continue'
          ? 'Bạn muốn mình tiếp tục nội dung nào?'
          : 'Bạn muốn mình giải thích thêm nội dung nào?',
    sectionScope: undefined,
    pageScope: undefined,
    overview: false,
    summaryScope: 'focused',
    structureRequest: undefined,
    exerciseContext: undefined,
  };
}

function previousTopic(turn) {
  const context = turn.context || {};
  return normalized(
    context.continuation?.cau_hoi ||
      context.continuity?.cau_hoi ||
      context.query ||
      context.cau_hoi,
  );
}

const repeatedTerms = requestContentTerms;

const shortened = (current, prior) =>
  current.length >= 2 &&
  prior.length > current.length &&
  prior.some((_, index) => current.every((word, offset) => prior[index + offset] === word));

function previousLiteral(history, index) {
  for (let earlier = index - 1; earlier >= 0; earlier--) {
    const turn = history[earlier];
    if (turn.role !== 'assistant' || turn.context?.knowledgeScope === 'casual') continue;
    return normalized(turn.context?.cau_hoi);
  }
  return '';
}

function requestSubject(history, index) {
  const context = history[index].context || {};
  const literal = normalized(context.cau_hoi);
  const canonical = normalized(context.continuity?.cau_hoi);
  if (canonical) return canonical;
  const query = normalized(context.query);
  // Older saved turns may have resolved the short request but not persisted
  // continuity. A rewritten query alone is not a trusted subject. Recover it
  // only when the immediately preceding actual user request establishes it.
  const literalKey = (value) => normalizeConceptText(value).replace(/\s+/gu, ' ').trim();
  if (
    query &&
    literalKey(query) === literalKey(previousLiteral(history, index)) &&
    shortened(repeatedTerms(literal), repeatedTerms(query))
  )
    return query;
  return literal;
}

function shortenedRequest(question, history, answerMode) {
  const current = repeatedTerms(question);
  // A lone word is too little evidence; an explicitly broader request or a
  // different qualifier is not a shortened repetition of the previous task.
  if (current.length < 2) return null;
  for (let index = history.length - 1; index >= 0; index--) {
    const turn = history[index];
    if (turn.role !== 'assistant') continue;
    const context = turn.context || {};
    if (context.knowledgeScope === 'casual') continue;
    if (answerMode === 'documents' && context.knowledgeScope === 'general') return null;
    if (!['documents', 'general', 'unanswered'].includes(context.knowledgeScope)) return null;
    // Only this latest request can provide omitted words. Never jump across
    // an unrelated newer question to recover a convenient older subject.
    const question = requestSubject(history, index);
    const prior = repeatedTerms(question);
    if (!question || !shortened(current, prior)) return null;
    if (!successful(context.trang_thai) && !failed(context.trang_thai)) return null;
    return { turn, cau_hoi: question, context };
  }
  return null;
}

function repeatedRequest(question, history, understanding, answerMode) {
  const previous = shortenedRequest(question, history, answerMode);
  if (!previous) return null;
  const { turn, context } = previous;
  // The user request supplies only the omitted subject/conditions. In
  // particular an unanswered reply supplies no facts or reusable evidence.
  // Keep a user reference separately so generation cannot pin that error as
  // if it were a substantive assistant answer.
  const requestReferenceId = turn.id?.replace(/:assistant$/u, ':user');
  const inherited = context.sectionScope?.selectors?.length
    ? context.sectionScope
    : questionSectionScope(previous.cau_hoi);
  const sectionScope = inherited?.selectors?.length
    ? {
        selectors: structuredClone(inherited.selectors),
        mode: inherited.mode || 'union',
        originalQuestion: previous.cau_hoi,
        overview: inherited.overview === true,
      }
    : undefined;
  const knowledgeScope = context.knowledgeScope === 'general' ? 'general' : 'documents';
  const task = fallbackUnderstanding(previous.cau_hoi);
  return {
    ...task,
    ...understanding,
    intent: task.intent,
    originalQuestion: question,
    query: previous.cau_hoi,
    resolvedQuestion: previous.cau_hoi,
    referenceId: null,
    needsClarification: false,
    clarification: undefined,
    overview: false,
    summaryScope: 'focused',
    structureRequest: undefined,
    exerciseContext: undefined,
    sectionScope,
    ...(context.pageScope
      ? { pageScope: structuredClone(context.pageScope) }
      : { pageScope: undefined }),
    continuity: {
      requestReferenceId,
      cau_hoi: previous.cau_hoi,
      knowledgeScope,
      action: 'repeat',
      requestOnly: true,
    },
    understandingSource: 'conversation-context',
    ...(knowledgeScope === 'general' && answerMode === 'auto' ? { answerMode: 'general' } : {}),
  };
}

function latestReference(history, selected, answerMode) {
  for (const turn of [...history].reverse()) {
    if (turn.role !== 'assistant') continue;
    const context = turn.context || {};
    if (context.knowledgeScope === 'casual') continue;
    if (failed(context.trang_thai) || context.knowledgeScope === 'clarification') {
      // A failed generic request can still refer to the last good answer. A
      // failed new subject is a boundary; do not silently answer an older one.
      if (
        actionFor(context.cau_hoi) ||
        context.continuation?.referenceId ||
        context.continuity?.referenceId
      )
        continue;
      return null;
    }
    if (!successful(context.trang_thai) || !previousTopic(turn) || !normalized(turn.content))
      continue;
    if (!['documents', 'general'].includes(context.knowledgeScope)) continue;
    if (context.knowledgeScope === 'general' && answerMode === 'documents') return null;
    if (selected && turn.id !== selected.id) continue;
    return turn;
  }
  return null;
}

function scopedTopic(context, canonical) {
  const sections = context.sectionScope?.sections;
  if (Array.isArray(sections) && sections.length)
    return (
      sections
        .map((section) => normalized(section.title))
        .filter(Boolean)
        .join('; ')
        .slice(0, 700) || canonical
    );
  return canonical.slice(0, 700);
}

function resolvedTask(action, topic, question) {
  switch (action) {
    case 'usage':
      return `Cách dùng của ${topic}?`;
    case 'recognition':
      return `Dấu hiệu nhận biết của ${topic}?`;
    case 'conditions':
      return `Điều kiện áp dụng của ${topic}?`;
    case 'detail':
      return `Giải thích cụ thể hơn nội dung đang trao đổi: ${topic}. Trình bày các ý chính và giải thích từng ý.`;
    case 'contents':
      return `Trình bày nội dung của TẤT CẢ các phần vừa liệt kê: ${topic}. Mỗi phần cần có tiêu đề riêng và giải thích các nội dung chính dựa trên nguồn, không chỉ liệt kê tên và không chỉ trả lời phần đầu.`;
    case 'example':
      return `${question}\nChủ đề đang trao đổi: ${topic}.`;
    case 'explain':
      return `Giải thích lại cho dễ hiểu nội dung đang trao đổi: ${topic}.`;
    case 'continue':
      return `Tiếp tục trình bày nội dung đang trao đổi: ${topic}.`;
    case 'shorten':
      return `Tóm tắt ngắn gọn nội dung đang trao đổi: ${topic}.`;
    case 'structure':
      return `${topic} gồm những phần nào?`;
    default:
      return `${question}\nNội dung đang trao đổi: ${topic}`;
  }
}

function requestTask(action, topic, question, requestReferenceId, understanding) {
  const resolvedQuestion = resolvedTask(action, topic, question);
  const sectionScope = questionSectionScope(topic);
  return {
    ...understanding,
    intent:
      action === 'structure'
        ? 'knowledge'
        : action === 'example'
          ? 'example'
          : action === 'continue'
            ? 'continue'
            : 'explain',
    query: topic,
    resolvedQuestion,
    originalQuestion: question,
    referenceId: null,
    needsClarification: false,
    clarification: undefined,
    overview: false,
    summaryScope: 'focused',
    structureRequest: undefined,
    exerciseContext: undefined,
    sectionScope: sectionScope
      ? { ...sectionScope, overview: true, originalQuestion: resolvedQuestion }
      : undefined,
    continuity: {
      requestReferenceId,
      cau_hoi: resolvedQuestion,
      knowledgeScope: 'documents',
      action,
      requestOnly: true,
    },
    understandingSource: 'conversation-context',
  };
}

function clarificationReply(question, history, understanding) {
  const latest = [...history]
    .reverse()
    .find(
      (turn) =>
        turn.role === 'assistant' &&
        !(
          failed(turn.context?.trang_thai) &&
          turn.context?.knowledgeScope !== 'clarification' &&
          fold(turn.context?.cau_hoi || '') === fold(question)
        ),
    );
  if (latest?.context?.knowledgeScope !== 'clarification') return null;
  const pendingAction = actionFor(latest.context.cau_hoi || '');
  const text = fold(question);
  // A brief subject supplies the missing slot. An independently phrased new
  // task takes precedence, even while a clarification is pending.
  if (
    !pendingAction ||
    !text ||
    question.length > 180 ||
    /[?？]/u.test(question) ||
    /\b(?:tom tat|giai thich|cho vi du|vi du|so sanh|phan biet|giai bai|tinh|chung minh|liet ke|noi ve|la gi|gom|bao nhieu|tai sao|vi sao|summari[sz]e|explain|example|compare|solve|calculate|list|what|why|how)\b/u.test(
      text,
    )
  )
    return null;
  return requestTask(
    pendingAction,
    question,
    question,
    latest.id?.replace(/:assistant$/u, ':user'),
    understanding,
  );
}

// The caller must first authorize and filter history for the current selected
// documents, lesson and page scope. History supplies the referent, never facts
// or reusable citation evidence. Source retrieval must run again for this turn.
export function resolveConversationFollowup(
  question,
  history = [],
  understanding = {},
  { answerMode = 'auto' } = {},
) {
  const originalQuestion = normalized(question);
  if (!originalQuestion) return null;
  const clarified = clarificationReply(originalQuestion, history, understanding);
  if (clarified) return clarified;
  if (explicitScope(originalQuestion)) return null;
  const action = actionFor(originalQuestion);
  const latest = [...history]
    .reverse()
    .find((turn) => turn.role === 'assistant' && turn.context?.knowledgeScope !== 'casual');
  if (
    action &&
    latest &&
    failed(latest.context?.trang_thai) &&
    latest.context?.knowledgeScope !== 'clarification' &&
    explicitScope(latest.context?.cau_hoi || '') &&
    latest.context?.knowledgeScope !== 'general'
  ) {
    // The failed USER request identifies the subject, never factual evidence.
    return requestTask(
      action,
      latest.context.cau_hoi,
      originalQuestion,
      latest.id?.replace(/:assistant$/u, ':user'),
      understanding,
    );
  }
  const repeated = !action && repeatedRequest(originalQuestion, history, understanding, answerMode);
  if (repeated) return repeated;
  const selected = action ? null : semanticReference(originalQuestion, understanding, history);
  if (!action && !selected) return null;
  const reference = latestReference(history, selected, answerMode);
  if (!reference) return clarification(originalQuestion, understanding, action);
  const context = reference.context;
  const listed = action === 'contents' ? listedSections(reference) : [];
  if (action === 'contents' && !listed.length && !context.sectionScope?.selectors?.length)
    return clarification(originalQuestion, understanding, action);
  if (
    context.sectionScope?.sections?.length > 1 &&
    /\b(?:no|it|this|that)\b/u.test(fold(originalQuestion))
  )
    return clarification(originalQuestion, understanding, action);
  const canonical = previousTopic(reference).slice(0, 700);
  const topic = listed.length
    ? listed.map((section) => section.title).join('; ')
    : scopedTopic(context, canonical);
  const resolvedQuestion = resolvedTask(action, topic, originalQuestion).slice(0, 1000);
  const inherited = listed.length
    ? {
        selectors: listed.map((section) => ({ kind: 'heading', title: section.title })),
        mode: 'union',
      }
    : context.sectionScope?.selectors?.length
      ? context.sectionScope
      : questionSectionScope(canonical);
  const sectionScope = inherited?.selectors?.length
    ? {
        selectors: structuredClone(inherited.selectors),
        mode:
          inherited.mode ||
          (new Set(inherited.selectors.map((item) => item.kind)).size > 1
            ? 'intersection'
            : 'union'),
        originalQuestion: resolvedQuestion,
        overview:
          action === 'contents' ||
          !inherited.selectors.some((selector) => selector.kind === 'heading'),
      }
    : context.knowledgeScope === 'documents'
      ? {
          selectors: [{ kind: 'heading', title: topic }],
          mode: 'union',
          originalQuestion: resolvedQuestion,
          overview: false,
          optional: true,
        }
      : undefined;
  const intent =
    action === 'example'
      ? 'example'
      : action === 'continue'
        ? 'continue'
        : action === 'structure'
          ? 'knowledge'
          : action
            ? 'explain'
            : understanding.intent;
  // Generic operations add no new subject. Search for the established topic;
  // keep the full requested operation for generation and independent review.
  const query = action ? topic : resolvedQuestion;
  return {
    ...understanding,
    intent,
    query,
    resolvedQuestion,
    originalQuestion,
    referenceId: reference.id,
    needsClarification: false,
    clarification: undefined,
    overview: false,
    summaryScope: 'focused',
    structureRequest: undefined,
    sectionScope,
    ...(context.pageScope
      ? { pageScope: structuredClone(context.pageScope) }
      : { pageScope: undefined }),
    continuity: {
      referenceId: reference.id,
      cau_hoi: canonical,
      knowledgeScope: context.knowledgeScope,
      action: action || understanding.intent,
    },
    understandingSource: 'conversation-context',
    ...(context.knowledgeScope === 'general' && answerMode === 'auto'
      ? { answerMode: 'general' }
      : {}),
  };
}
