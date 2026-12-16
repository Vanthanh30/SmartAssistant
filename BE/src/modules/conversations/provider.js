import { responsesCaller } from '../../integrations/llm/caller.js';
export { responsesCaller } from '../../integrations/llm/caller.js';
import { AppError } from '../../shared/AppError.js';
import { fromDb } from '../../helpers/values.js';
import { SUMMARY_STYLE_RULES, isTheorySummary } from './summaryStyle.js';
import { sourceLayoutPolicy } from '../../rag/sourceLimitations.js';
import { log } from '../../config/logger.js';
import { selectSynthesisContext } from './sourceSelection.js';
import { groupedSourceContext, SOURCE_GROUPING_RULES } from './sourceGrouping.js';
import {
  isComparisonQuestion,
  comparisonSchema,
  validComparison,
  comparisonResponse,
  COMPARISON_INSTRUCTIONS,
} from './comparisonAnswer.js';
import {
  groundedPrompt,
  casualPrompt,
  generalPrompt,
  INSUFFICIENT_CONTEXT_FALLBACK,
} from './prompts.js';

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficientContext', 'noi_dung_tra_loi', 'citedChunkIds'],
  properties: {
    insufficientContext: { type: 'boolean' },
    noi_dung_tra_loi: { type: 'string' },
    citedChunkIds: { type: 'array', items: { type: 'string' } },
  },
};

// The referenced answer can be older than the last two exchanges after a
// failed retry. Keep that pair explicitly; failed replies are not useful
// explanations for an elaboration and must not displace its actual subject.
function generationHistory(history, continuity, limit = 4) {
  const referenceId = continuity?.referenceId;
  const anchor = referenceId
    ? history.findIndex((turn) => turn.role === 'assistant' && turn.id === referenceId)
    : -1;
  const pinnedIndexes = new Set(anchor < 0 ? [] : [anchor]);
  if (anchor > 0 && history[anchor - 1].role === 'user') pinnedIndexes.add(anchor - 1);
  const excluded = new Set();
  if (referenceId)
    history.forEach((turn, index) => {
      if (turn.role !== 'assistant' || index === anchor) return;
      const status = fromDb(turn.context?.trang_thai);
      if (
        ['unanswered', 'clarification'].includes(turn.context?.knowledgeScope) ||
        (status && !['answered', 'completed'].includes(status))
      ) {
        excluded.add(index);
        if (index > 0 && history[index - 1].role === 'user') excluded.add(index - 1);
      }
    });
  const recent = history
    .map((_, index) => index)
    .filter((index) => !excluded.has(index) && !pinnedIndexes.has(index))
    .slice(-Math.max(0, limit - pinnedIndexes.size));
  const selected = [...new Set([...recent, ...pinnedIndexes])].sort((a, b) => a - b);
  const turns = selected.map((index) => {
    const turn = history[index];
    return {
      ...(turn.id ? { id: turn.id } : {}),
      role: turn.role,
      content:
        typeof turn.content === 'string'
          ? turn.content.slice(0, turn.role === 'assistant' ? 6000 : 1000)
          : '',
    };
  });
  const pinned = new Set(turns.filter((_, index) => pinnedIndexes.has(selected[index])));
  return { turns, pinned };
}

function reduceHistory(turns, pinned) {
  const removable = turns.findIndex((turn) => !pinned.has(turn));
  if (removable >= 0) {
    turns.splice(removable, 1);
    return true;
  }
  // Bound the anchor as well without silently losing the referenced exchange.
  const longest = turns
    .filter((turn) => turn.content.length > (turn.role === 'assistant' ? 400 : 160))
    .sort((a, b) => b.content.length - a.content.length)[0];
  if (!longest) return false;
  longest.content = longest.content.slice(
    0,
    Math.max(longest.role === 'assistant' ? 400 : 160, Math.floor(longest.content.length / 2)),
  );
  return true;
}

export function llmProvider(config, { caller = responsesCaller(config) } = {}) {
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

  function payload(
    question,
    context,
    history,
    repair = false,
    limited = false,
    coverage,
    preferences = {},
  ) {
    const required = coverage?.items || [];
    const comparison = isComparisonQuestion(question);
    // A passage/group ID is not a database chunk ID. Constrain generation to
    // the sources actually retained after context selection and budget fitting.
    const sourceSchema = {
      ...schema,
      properties: {
        ...schema.properties,
        citedChunkIds: {
          type: 'array',
          items: { type: 'string', enum: context.sources.map((s) => s.ma_doan_tai_lieu) },
        },
      },
    };
    const answerSchema = comparison
      ? {
          ...sourceSchema,
          required: [...sourceSchema.required, 'comparison'],
          properties: { ...sourceSchema.properties, comparison: comparisonSchema },
        }
      : sourceSchema;
    const formatSchema = required.length
      ? {
          ...answerSchema,
          required: [...answerSchema.required, 'answeredPartIds'],
          properties: {
            ...answerSchema.properties,
            answeredPartIds: { type: 'array', items: { type: 'string' } },
          },
        }
      : answerSchema;
    return {
      model: config.LLM_MODEL,
      instructions:
        groundedPrompt({
          layoutPolicy: sourceLayoutPolicy,
          coverage,
          repair,
          exampleMode: preferences.exampleMode,
        }) +
        '\n' +
        SOURCE_GROUPING_RULES +
        (comparison ? '\n' + COMPARISON_INSTRUCTIONS : '') +
        (preferences.theorySummary ? '\n' + SUMMARY_STYLE_RULES : ''),
      input: [
        {
          role: 'user',
          content: JSON.stringify({
            QUESTION: question,
            ORIGINAL_QUESTION: preferences.originalQuestion || question,
            ...(preferences.continuity ? { CONVERSATION_REFERENCE: preferences.continuity } : {}),
            HISTORY: history,
            CONTEXT_LIMITED: limited,
            ...(preferences.sectionScope ? { REQUEST_SCOPE: preferences.sectionScope } : {}),
            ...(required.length
              ? {
                  REQUESTED_PARTS: required,
                  MISSING_PARTS: coverage.missing || [],
                  REPAIR_MISSING_PARTS: coverage.repairMissing || [],
                }
              : {}),
            SOURCES: context.sources,
            PASSAGES: context.passages,
            RELATED_PASSAGES: context.relatedPassages,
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

  async function fit(question, sources, history, repair, signal, coverage, preferences) {
    const scopedOverview =
      preferences?.sectionScope?.overview === true && preferences.sectionScope.sections?.length > 0;
    const plan = selectSynthesisContext(question, sources, scopedOverview ? sources.length : 4);
    const units = [...plan.units];
    const { turns, pinned } = generationHistory(history, preferences?.continuity);
    const budget = Math.min(
      scopedOverview
        ? (config.SUMMARY_CONTEXT_BUDGET_TOKENS ??
            Math.max(config.LLM_CONTEXT_BUDGET_TOKENS || 6000, 48000))
        : config.LLM_CONTEXT_BUDGET_TOKENS,
      config.LLM_MODEL_CONTEXT_TOKENS - config.LLM_MAX_OUTPUT_TOKENS,
    );
    let limited = plan.limited;
    const estimateTokens = (obj) => Math.ceil(JSON.stringify(obj).length / 2.8);
    while (units.length) {
      const ids = new Set(units.flat());
      const context = groupedSourceContext(
        sources,
        plan.groups.filter((group) => ids.has(group.id)),
      );
      const retained = sources.filter((source) =>
        context.sources.some((s) => s.ma_doan_tai_lieu === source.ma_doan_tai_lieu),
      );
      const body = payload(question, context, turns, repair, limited, coverage, preferences);
      const estimated = estimateTokens(body);
      if (estimated <= budget * 0.85) return { body, sources: retained, limited };
      const count = await call('/input_tokens', body, signal);
      if (!Number.isSafeInteger(count.input_tokens) || count.input_tokens < 0)
        throw new AppError(502, 'LLM_INVALID_RESPONSE');
      if (count.input_tokens <= budget) return { body, sources: retained, limited };
      if (reduceHistory(turns, pinned)) continue;
      else {
        if (scopedOverview) throw new AppError(422, 'CONTEXT_BUDGET_EXCEEDED');
        units.pop();
        limited = true;
      }
    }
    throw new AppError(422, 'CONTEXT_BUDGET_EXCEEDED');
  }

  return {
    async generalAnswer(question, options = {}) {
      const { ten_mon_hoc = '', history = [], casual = false } = options;
      const { turns } = generationHistory(history, options.continuity, 6);
      const historyText = turns.length
        ? '\n\nRecent conversation:\n' +
          turns.map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`).join('\n')
        : '';
      const result = await call(
        '',
        {
          model: config.LLM_MODEL,
          instructions: casual
            ? casualPrompt(ten_mon_hoc)
            : generalPrompt(ten_mon_hoc, options.exampleMode),
          input: [
            {
              role: 'user',
              content:
                options.continuity || options.originalQuestion
                  ? JSON.stringify({
                      QUESTION: question,
                      ORIGINAL_QUESTION: options.originalQuestion || question,
                      ...(options.continuity ? { CONVERSATION_REFERENCE: options.continuity } : {}),
                      HISTORY: turns,
                    })
                  : question + historyText,
            },
          ],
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
      if (content.some((item) => item.type === 'refusal')) throw new AppError(502, 'LLM_REFUSED');
      const answer = content
        .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
        .map((item) => item.text)
        .join('')
        .trim();
      if (!answer || answer.length > 16000) throw new AppError(502, 'LLM_INVALID_RESPONSE');
      return {
        noi_dung_tra_loi: answer,
        trang_thai: 'answered',
        sources: [],
        model: result.model || config.LLM_MODEL,
        ket_qua_kiem_chung: 'chưa kiểm chứng',
      };
    },

    async answer(question, sources, history, verifySources, coverage, preferences) {
      const signal = AbortSignal.timeout(config.LLM_TIMEOUT_MS);
      const comparison = isComparisonQuestion(question);
      for (let attempt = 0; attempt < 2; attempt++) {
        const prepared = await fit(
          question,
          sources,
          history,
          attempt === 1,
          signal,
          coverage,
          preferences,
        );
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
          typeof value.noi_dung_tra_loi === 'string' &&
          !value.noi_dung_tra_loi.trim()
        ) {
          value.noi_dung_tra_loi = INSUFFICIENT_CONTEXT_FALLBACK;
        }
        const ids = new Set(prepared.sources.map((s) => s.ma_doan_tai_lieu));
        if (
          value &&
          Object.keys(value).every((key) =>
            [
              'insufficientContext',
              'noi_dung_tra_loi',
              'citedChunkIds',
              'quotes',
              ...(comparison ? ['comparison'] : []),
              ...(coverage?.items?.length ? ['answeredPartIds'] : []),
            ].includes(key),
          ) &&
          typeof value.insufficientContext === 'boolean' &&
          typeof value.noi_dung_tra_loi === 'string' &&
          (value.noi_dung_tra_loi.trim() || (comparison && !value.insufficientContext)) &&
          value.noi_dung_tra_loi.length <= 16000 &&
          (!preferences?.theorySummary || isTheorySummary(value.noi_dung_tra_loi)) &&
          (!comparison || value.insufficientContext || value.noi_dung_tra_loi.length <= 3000) &&
          Array.isArray(value.citedChunkIds) &&
          value.citedChunkIds.length <= prepared.sources.length &&
          value.citedChunkIds.every((id) => typeof id === 'string' && ids.has(id)) &&
          new Set(value.citedChunkIds).size === value.citedChunkIds.length &&
          (!comparison ||
            (Object.hasOwn(value, 'comparison') &&
              (value.insufficientContext
                ? value.comparison === null
                : validComparison(value.comparison)))) &&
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
            ...(comparison && !value.insufficientContext
              ? comparisonResponse(value.noi_dung_tra_loi, value.comparison)
              : { noi_dung_tra_loi: value.noi_dung_tra_loi.trim() }),
            trang_thai: value.insufficientContext ? 'insufficient_context' : 'answered',
            model: result.model || config.LLM_MODEL,
            sources: prepared.sources.filter((s) =>
              value.citedChunkIds.includes(s.ma_doan_tai_lieu),
            ),
            quotes: Array.isArray(value.quotes) ? value.quotes : [],
          };
        }
      }
      throw new AppError(502, 'LLM_INVALID_CITATIONS');
    },
  };
}
