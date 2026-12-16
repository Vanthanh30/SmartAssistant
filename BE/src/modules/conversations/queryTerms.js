export function normalizeConceptText(value = '') {
  return String(value).normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
}

const requestGlue = new Set(
  (
    'ban hay vui long giup toi minh em cho biet xin lam on ' +
    'la gi ve cua trong o voi please can could you me tell show what is are ' +
    'the a an of in on about for to'
  ).split(/\s+/u),
);

// These tokens establish the user's requested subject and conditions, rather
// than reusable facts. Keep numbers, negation and mathematical operators.
export function requestContentTerms(value, extraIgnored = []) {
  const ignored = extraIgnored.length ? new Set([...requestGlue, ...extraIgnored]) : requestGlue;
  return (normalizeConceptText(value).match(/[\p{L}\p{N}]+|[=<>≤≥≠±+*/^−-]/gu) || []).filter(
    (word) => !ignored.has(word),
  );
}

export function normalizeCountQuestion(question = '') {
  return String(question).normalize('NFC').trim();
}

export function questionParts(question = '') {
  return [
    ...new Set(
      String(question)
        .split(/\s+(?:và|đồng thời|cũng như)\s+|[;?\n]+/iu)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}
