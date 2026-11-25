import { responsesCaller } from '../../integrations/llm/caller.js';
export { responsesCaller } from '../../integrations/llm/caller.js';
import { AppError } from '../../shared/AppError.js';
import { sourceLayoutPolicy } from '../../rag/sourceLimitations.js';
import { log } from '../../config/logger.js';
import { synthesisSources } from './sourceSelection.js';
import {
  groundedPrompt,
  casualPrompt,
  generalPrompt,
  INSUFFICIENT_CONTEXT_FALLBACK,
} from './prompts.js';

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficientContext', 'answer', 'citedChunkIds'],
  properties: {
    insufficientContext: { type: 'boolean' },
    answer: { type: 'string' },
    citedChunkIds: { type: 'array', items: { type: 'string' } },
  },
};

export function llmProvider(config) {
  const caller = responsesCaller(config);
  const call = async (path, body, signal) => {
    const started = performance.now();
    try {
      return await caller(path, body, signal);
    } finally {
      log('qa', 'llm-stage-finished', {
        stage: path === '/input_tokens' ? 'count-answer-tokens' : 'generate-answer',
        elapsedMs: Math.round(performance.now() - started),
      });
    }
  };

  function payload(question, sources, history, repair = false, limited = false, coverage) {
    const required = coverage?.items || [];
    const formatSchema = required.length
      ? {
          ...schema,
          required: [...schema.required, 'answeredPartIds'],
          properties: {
            ...schema.properties,
            answeredPartIds: { type: 'array', items: { type: 'string' } },
          },
        }
      : schema;
    return {
      model: config.LLM_MODEL,
      instructions: groundedPrompt({ layoutPolicy: sourceLayoutPolicy, coverage, repair }),
      input: [
        {
          role: 'user',
          content: JSON.stringify({
            QUESTION: question,
            HISTORY: history,
            CONTEXT_LIMITED: limited,
            ...(required.length
              ? {
                  REQUESTED_PARTS: required,
                  MISSING_PARTS: coverage.missing || [],
                  REPAIR_MISSING_PARTS: coverage.repairMissing || [],
                }
              : {}),
            SOURCES: sources.map((s) => ({
              id: s.chunkId,
              documentId: s.documentId,
              pageFrom: s.pageFrom,
              pageTo: s.pageTo,
              text: s.content,
              ...(s.layoutWarnings?.length ? { limitations: s.layoutWarnings } : {}),
              continuationUncertain: !!s.contextIncomplete,
            })),
          }),
        },
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'grounded_answer',
          strict: true,
          schema: formatSchema,
        },
      },
    };
  }

  async function fit(question, sources, history, repair, signal, coverage) {
    const retained = synthesisSources(question, sources).slice(0, 4);
    const turns = history.slice(-4).map((h) => ({
      role: h.role,
      content: typeof h.content === 'string' ? h.content.slice(0, 450) : '',
    }));
    const budget = Math.min(
      config.LLM_CONTEXT_BUDGET_TOKENS,
      config.LLM_MODEL_CONTEXT_TOKENS - config.LLM_MAX_OUTPUT_TOKENS,
    );
    let limited = false;
    const estimateTokens = (obj) => Math.ceil(JSON.stringify(obj).length / 2.8);
    while (retained.length) {
      const body = payload(question, retained, turns, repair, limited, coverage);
      const estimated = estimateTokens(body);
      if (estimated <= budget * 0.85) return { body, sources: retained, limited };
      const count = await call('/input_tokens', body, signal);
      if (!Number.isSafeInteger(count.input_tokens) || count.input_tokens < 0)
        throw new AppError(502, 'LLM_INVALID_RESPONSE');
      if (count.input_tokens <= budget) return { body, sources: retained, limited };
      if (turns.length) turns.shift();
      else {
        const groups = new Map();
        for (let i = 0; i < retained.length; i++) {
          const key = retained[i].contextGroup || retained[i].chunkId;
          if (!groups.has(key)) groups.set(key, i);
        }
        const group = [...groups.keys()].at(-1);
        for (let i = retained.length - 1; i >= 0; i--)
          if ((retained[i].contextGroup || retained[i].chunkId) === group) retained.splice(i, 1);
        limited = true;
      }
    }
    throw new AppError(422, 'CONTEXT_BUDGET_EXCEEDED');
  }

  return {
    async generalAnswer(question, options = {}) {
      const { courseName = '', history = [], casual = false } = options;
      const historyText = history.length
        ? '\n\nRecent conversation:\n' +
          history
            .slice(-6)
            .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
            .join('\n')
        : '';
      const result = await call(
        '',
        {
          model: config.LLM_MODEL,
          instructions: casual ? casualPrompt(courseName) : generalPrompt(courseName),
          input: [{ role: 'user', content: question + historyText }],
          store: false,
          max_output_tokens: config.LLM_MAX_OUTPUT_TOKENS,
          ...(config.LLM_TEMPERATURE !== undefined ? { temperature: config.LLM_TEMPERATURE } : {}),
        },
        AbortSignal.timeout(config.LLM_TIMEOUT_MS),
      );
      if (result.status !== 'completed' || !Array.isArray(result.output))
        throw new AppError(502, 'LLM_INCOMPLETE');
      const content = result.output.flatMap((item) =>
        Array.isArray(item?.content) ? item.content : [],
      );
      if (content.some((item) => item.type === 'refusal'))
        throw new AppError(502, 'LLM_REFUSED');
      const answer = content
        .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
        .map((item) => item.text)
        .join('')
        .trim();
      if (!answer || answer.length > 16000) throw new AppError(502, 'LLM_INVALID_RESPONSE');
      return {
        answer,
        status: 'answered',
        sources: [],
        model: result.model || config.LLM_MODEL,
        verification: 'chưa kiểm chứng',
      };
    },

    async answer(question, sources, history, verifySources, coverage) {
      const signal = AbortSignal.timeout(config.LLM_TIMEOUT_MS);
      for (let attempt = 0; attempt < 2; attempt++) {
        const prepared = await fit(question, sources, history, attempt === 1, signal, coverage);
        await verifySources(prepared.sources);
        const result = await call(
          '',
          {
            ...prepared.body,
            store: false,
            max_output_tokens: config.LLM_MAX_OUTPUT_TOKENS,
            ...(config.LLM_TEMPERATURE !== undefined
              ? { temperature: config.LLM_TEMPERATURE }
              : {}),
          },
          signal,
        );
        if (result.status !== 'completed') throw new AppError(502, 'LLM_INCOMPLETE');
        if (
          !Array.isArray(result.output) ||
          result.output.some(
            (item) => !item || (item.content !== undefined && !Array.isArray(item.content)),
          )
        )
          throw new AppError(502, 'LLM_INVALID_RESPONSE');
        if (
          (result.output ?? []).some((item) =>
            (item.content ?? []).some((content) => content.type === 'refusal'),
          )
        )
          throw new AppError(502, 'LLM_REFUSED');
        let value;
        try {
          value = JSON.parse(
            (result.output ?? [])
              .flatMap((item) => item.content ?? [])
              .filter((item) => item.type === 'output_text')
              .map((item) => item.text)
              .join(''),
          );
        } catch {
          value = null;
        }
        if (
          value?.insufficientContext === true &&
          typeof value.answer === 'string' &&
          !value.answer.trim()
        ) {
          value.answer = INSUFFICIENT_CONTEXT_FALLBACK;
        }
        const ids = new Set(prepared.sources.map((s) => s.chunkId));
        if (
          value &&
          Object.keys(value).every((key) =>
            [
              'insufficientContext',
              'answer',
              'citedChunkIds',
              'quotes',
              ...(coverage?.items?.length ? ['answeredPartIds'] : []),
            ].includes(key),
          ) &&
          typeof value.insufficientContext === 'boolean' &&
          typeof value.answer === 'string' &&
          value.answer.trim() &&
          value.answer.length <= 16000 &&
          Array.isArray(value.citedChunkIds) &&
          value.citedChunkIds.length <= prepared.sources.length &&
          value.citedChunkIds.every((id) => typeof id === 'string' && ids.has(id)) &&
          new Set(value.citedChunkIds).size === value.citedChunkIds.length &&
          (!coverage?.items?.length ||
            value.insufficientContext ||
            (Array.isArray(value.answeredPartIds) &&
              value.answeredPartIds.length === coverage.items.length &&
              new Set(value.answeredPartIds).size === value.answeredPartIds.length &&
              value.answeredPartIds.every((id) => coverage.items.some((p) => p.id === id)))) &&
          (!value.insufficientContext
            ? value.citedChunkIds.length > 0
            : value.citedChunkIds.length === 0)
        ) {
          return {
            answer: value.answer.trim(),
            status: value.insufficientContext ? 'insufficient_context' : 'answered',
            model: result.model || config.LLM_MODEL,
            sources: prepared.sources.filter((s) => value.citedChunkIds.includes(s.chunkId)),
            quotes: Array.isArray(value.quotes) ? value.quotes : [],
          };
        }
      }
      throw new AppError(502, 'LLM_INVALID_CITATIONS');
    },
  };
}
