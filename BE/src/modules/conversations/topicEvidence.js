import { cleanDocumentText } from './documentAnswer.js';
import { normalizeConceptText } from './queryTerms.js';

export const notFoundAnswer = () => ({
  trang_thai: 'insufficient_context',
  model: 'document-extractive',
  noi_dung_tra_loi: 'Không tìm thấy nội dung này trong tài liệu.',
  sources: [],
});

const fold = normalizeConceptText;
const stopWords = new Set(
  'la gi cua cac nhung mot trong tren ve cho toi minh ban hay nao va voi duoc neu giai thich trinh bay tim hieu cho biet'.split(
    ' ',
  ),
);

export function questionTopic(question = '') {
  return (fold(question).match(/[a-z0-9]+/g) || []).filter((word) => !stopWords.has(word));
}

export function topicEvidence(question, text) {
  const unique = [...new Set(questionTopic(question))];
  if (!unique.length) return { supported: false, score: 0 };
  const tokens = new Set(fold(cleanDocumentText(text || '')).match(/[a-z0-9]+/g) || []);
  const matched = unique.filter((word) => tokens.has(word)).length;
  const coverage = matched / unique.length;
  return {
    supported: coverage >= 0.5,
    score: coverage,
  };
}
