import { planQuestion } from '../../rag/questionPlan.js';
import { topicEvidence } from './topicEvidence.js';

// NotebookLM-style coverage: accept both lexical matches and hybrid/semantic retrieval candidates.
export function answerCoverage(question, sources) {
  const plan = planQuestion(question);
  const items = plan.items.map((item) => {
    const lexical = sources.filter(
      (source) => topicEvidence(item.query, source.noi_dung).supported,
    );
    const semantic = sources.filter(
      (source) =>
        source.retrievalMethod === 'hybrid' ||
        source.retrievalMethod === 'context' ||
        (Number.isFinite(source.score) && source.score >= 0.65),
    );
    const selected = [
      ...new Map([...lexical, ...semantic].map((s) => [s.ma_doan_tai_lieu, s])).values(),
    ];
    return {
      ...item,
      sourceIds: selected.map((s) => s.ma_doan_tai_lieu),
      ...(lexical.length === 0 && selected.length > 0 ? { semanticOnly: true } : {}),
    };
  });
  return {
    plan,
    items,
    supported: items.filter((i) => i.sourceIds.length),
    missing: items.filter((i) => !i.sourceIds.length),
  };
}

export function missingCoverageText(missing, label = 'Tài liệu chưa có đủ bằng chứng cho các ý') {
  return missing.length ? `${label}: ${missing.map((i) => i.query).join('; ')}.` : '';
}
