const fold = (text = '') =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gu, 'd').toLowerCase();

// Source restrictions are deliberate user choices. Never silently answer a
// question about a particular PDF/page/lesson with unrelated model knowledge.
export function documentBound(question, options = {}) {
  return (
    options.answerMode === 'documents' ||
    Boolean(options.pageScope || options.sectionScope || options.ma_buoi_hoc) ||
    ['summary', 'study_plan'].includes(options.intent) ||
    /\b(?:pdf|tai lieu|trich dan|file|sach|giao trinh|slide|van ban|trong bang|bang tren|trang\s+\d|chuong\s+\d|bai\s+\d|phan\s+\d|documents?|textbook|handbook|according to|page\s+\d|chapter\s+\d)\b/u.test(
      fold(question),
    )
  );
}

export async function completeAutoAnswer(answer, question, options, generateGeneral) {
  if (answer.trang_thai !== 'insufficient_context' || options.needsClarification) return answer;
  // Translation and malformed/unsupported generated answers have their own
  // bounded repair and clarification. API failures propagate to the error UI.
  if (answer.sources?.length || answer.ket_qua_kiem_chung === 'không đạt') return answer;
  const reason = answer.failureReason || 'document_evidence_missing';
  const missingEvidence = ['document_evidence_missing', 'example_rules_missing'].includes(reason);
  if (options.answerMode !== 'general' && !documentBound(question, options) && missingEvidence) {
    const general = await generateGeneral();
    if (general.trang_thai !== 'answered') return general;
    return {
      ...general,
      sources: [],
      evidence: [],
      knowledgeScope: 'general',
      fallbackReason: reason,
      ket_qua_kiem_chung: 'chưa kiểm chứng',
      noi_dung_tra_loi:
        'Mình chưa tìm thấy đủ căn cứ trong tài liệu đã chọn. Phần dưới là kiến thức bổ sung ngoài tài liệu.\n\n' +
        general.noi_dung_tra_loi,
    };
  }
  if (answer.failureReason) return answer;
  return {
    ...answer,
    failureReason: reason,
    noi_dung_tra_loi:
      'Mình chưa tìm thấy bằng chứng cho nội dung này trong phạm vi tài liệu đang chọn. Bạn có thể chỉ rõ mục cần xem hoặc chọn “Giải thích bằng kiến thức chung” để mở rộng ngoài tài liệu.',
  };
}
