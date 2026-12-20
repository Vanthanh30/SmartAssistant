export function answerActions(message) {
  if (!message || message.role !== "assistant" ||
      !["answered", "insufficient_context"].includes(message.trang_thai))
    return { scope: null, canExplain: false, canExample: false, canQuiz: false };
  const scope = message.knowledgeScope ||
    (message.citations?.length ? "documents" : null);
  const hasContent = scope === "general" || (scope === "documents" &&
    (message.trang_thai === "answered" || message.ket_qua_kiem_chung === "đạt"));
  return {
    scope,
    canExplain: scope === "unanswered" && message.trang_thai === "insufficient_context",
    canExample: hasContent && message.responseTask !== "examples" && !message.examples?.generated,
    canQuiz: hasContent,
  };
}
