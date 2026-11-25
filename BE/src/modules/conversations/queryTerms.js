export function normalizeConceptText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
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
