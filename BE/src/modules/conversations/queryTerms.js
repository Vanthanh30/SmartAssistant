// Only unambiguous terminology aliases. Never fuzzy-match identifiers such as ADN/ARN.
export function normalizeConceptText(value) {
  const aliases = { rna: 'arn', dna: 'adn', mrna: 'marn', trna: 'tarn', rrna: 'rarn' };
  const phraseAliases = [
    [/\b(?:simple present|present simple)\b/g, 'hien tai don'],
    [/\b(?:present continuous|present progressive)\b/g, 'hien tai tiep dien'],
    [/\b(?:present perfect continuous|present perfect progressive)\b/g, 'hien tai hoan thanh tiep dien'],
    [/\bpresent perfect\b/g, 'hien tai hoan thanh'],
    [/\b(?:simple past|past simple)\b/g, 'qua khu don'],
    [/\b(?:past continuous|past progressive)\b/g, 'qua khu tiep dien'],
    [/\b(?:past perfect continuous|past perfect progressive)\b/g, 'qua khu hoan thanh tiep dien'],
    [/\bpast perfect\b/g, 'qua khu hoan thanh'],
    [/\b(?:simple future|future simple)\b/g, 'tuong lai don'],
    [/\b(?:future continuous|future progressive)\b/g, 'tuong lai tiep dien'],
    [/\b(?:future perfect continuous|future perfect progressive)\b/g, 'tuong lai hoan thanh tiep dien'],
    [/\bfuture perfect\b/g, 'tuong lai hoan thanh'],
    [/\bthi tuong lai\b(?!\s+(?:don|tiep dien|hoan thanh|gan))/g, 'thi tuong lai don'],
  ];
  let normalized = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\b(?:mrna|trna|rrna|rna|dna)\b/g, (term) => aliases[term]);
  for (const [pattern, replacement] of phraseAliases) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized;
}
// Correct only a count question's mistaken "lại"; never replace the word in prose.
export function normalizeCountQuestion(question) {
  return question
    .normalize('NFC')
    .replace(/^(\s*(?:có\s+)?(?:bao nhiêu|mấy)\s+)lại(?=\s)/iu, '$1loại')
    .replace(/(\s+có\s+(?:bao nhiêu|mấy)\s+)lại([?.!]*\s*)$/iu, '$1loại$2');
}

// Keep each subject and its intent together; never carry "là gì" into another question.
export function questionParts(question) {
  return [
    ...new Set(
      question
        .split(/\s+(?:và|đồng thời|cũng như)\s+|[;?\n]+/iu)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}
