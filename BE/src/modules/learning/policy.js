// Resource budgets are independent of document subjects and file counts.
// The upload policy is the single source of truth for selectable documents.
export function learningPolicy(config = {}) {
  const outputTokens = config.LLM_MAX_OUTPUT_TOKENS || 8000;
  return {
    maxDocuments: config.MAX_DOCUMENTS_PER_COURSE || 50,
    maxSourceCharacters: config.LEARNING_OUTLINE_MAX_SOURCE_CHARS || 2000000,
    batchCharacters: Math.max(2000, Math.floor((config.LLM_CONTEXT_BUDGET_TOKENS || 6000) * 1.5)),
    batchItems: Math.max(2, Math.floor(outputTokens / 100)),
    concurrency: config.LEARNING_OUTLINE_CONCURRENCY || 2,
    timeoutMs: config.LEARNING_OUTLINE_TIMEOUT_MS || 180000,
  };
}
