import { setTimeout as delay } from 'node:timers/promises';
import { AppError } from '../../shared/AppError.js';
import { documentOverview } from './documentOverview.js';
import { readableProse } from '../../helpers/sourceText.js';
import { log } from '../../config/logger.js';
import { isTheorySummary } from '../conversations/summaryStyle.js';

// A source-only reading aid, never a verified or cached AI summary.
export function extractiveOverview(sources) {
  const outline = documentOverview(sources);
  if (outline)
    return {
      ...outline,
      trang_thai: 'insufficient_context',
      model: 'document-extractive',
      ket_qua_kiem_chung: 'chưa kiểm chứng',
      summaryKind: 'outline_fallback',
      noi_dung_tra_loi:
        'Chưa hoàn tất bản tóm tắt kiến thức trọng tâm. Dưới đây mới là các mục đọc được từ tài liệu:\n\n' +
        outline.noi_dung_tra_loi.replace(/^Các mục nhận diện được trong tài liệu:\s*/u, ''),
    };
  const ordered = [...sources].sort((a, b) => a.thu_tu_doan - b.thu_tu_doan);
  const selected = [];
  const seen = new Set();
  const slots = Math.min(8, ordered.length);
  for (let i = 0; i < slots; i++) {
    const source = ordered[Math.floor((i * ordered.length) / slots)];
    if (
      source.layoutWarnings?.some((w) =>
        ['table-structure-uncertain', 'rotated-text', 'invalid-text-geometry'].includes(w),
      )
    )
      continue;
    const passages = source.noi_dung.split(/\n+/);
    const quote = passages.find(
      (text) =>
        text.length >= 70 &&
        text.length <= 650 &&
        isTheorySummary(text) &&
        !/[|\t=≈∝∫√]/u.test(text) &&
        !/[_─━–-]{6,}|https?:|www\.|học online|mapstudy|thầy\s+/iu.test(text) &&
        readableProse(text.trim()) &&
        !/\S {2,}\S/u.test(text) &&
        !seen.has(text.replace(/\s/g, '')),
    );
    if (!quote) continue;
    seen.add(quote.replace(/\s/g, ''));
    selected.push({ source, quote });
  }
  return {
    trang_thai: 'insufficient_context',
    model: 'document-extractive',
    summaryKind: 'extractive_fallback',
    ket_qua_kiem_chung: 'chưa kiểm chứng',
    noi_dung_tra_loi:
      (selected.length
        ? 'Chưa hoàn tất bản tóm tắt kiến thức trọng tâm. Một số đoạn nội dung đọc được trong tài liệu:\n\n'
        : '') +
      (selected.length
        ? selected
            .map(
              ({ source, quote }) =>
                `Trang ${source.trang_bat_dau}${source.trang_ket_thuc !== source.trang_bat_dau ? '–' + source.trang_ket_thuc : ''}\n${quote}`,
            )
            .join('\n\n')
        : 'Chưa tìm được đoạn văn rõ ràng để trích lược. Vui lòng mở PDF gốc.'),
    sources: selected.map((s) => s.source),
    evidence: selected.map(({ source, quote }) => ({
      ma_doan_tai_lieu: source.ma_doan_tai_lieu,
      quote,
    })),
  };
}

async function beforeDeadline(work, signal) {
  if (signal.aborted) throw new AppError(504, 'LLM_TIMEOUT');
  let abort;
  const deadline = new Promise((_, reject) => {
    abort = () => reject(new AppError(504, 'LLM_TIMEOUT'));
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([work(), deadline]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export function resilientSummary(
  config,
  generate,
  {
    wait = delay,
    now = () => performance.now(),
    diagnostic = (event, fields) => log('summary', event, fields),
  } = {},
) {
  return async (sources, signal, budget) => {
    const models = [
      ...new Set(
        [
          config.LLM_PROVIDER !== 'openai'
            ? config.SUMMARY_MODEL || config.LLM_MODEL
            : config.LLM_MODEL,
          config.LLM_PROVIDER !== 'openai' ? config.SUMMARY_FALLBACK_MODEL : null,
        ].filter(Boolean),
      ),
    ];
    const timeout = AbortSignal.timeout(config.SUMMARY_TIMEOUT_MS || 45000);
    const overall = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const started = now();
    let failureCode = 'LLM_TIMEOUT';
    for (let attempt = 0; attempt < 2; attempt++) {
      if (overall.aborted) break;
      if (attempt) {
        try {
          await wait(700 * 2 ** (attempt - 1), undefined, { signal: overall });
        } catch {
          break;
        }
      }
      const attemptSignal = AbortSignal.any([
        overall,
        AbortSignal.timeout(config.SUMMARY_ATTEMPT_TIMEOUT_MS || 20000),
      ]);
      try {
        const result = await beforeDeadline(
          () =>
            generate(sources, attemptSignal, budget, models[Math.min(attempt, models.length - 1)]),
          attemptSignal,
        );
        if (result?.trang_thai !== 'answered' || result.ket_qua_kiem_chung !== 'đạt')
          throw new AppError(502, 'SUMMARY_UNVERIFIED');
        return result;
      } catch (error) {
        failureCode = error.code || 'SUMMARY_UNVERIFIED';
        diagnostic('summary-attempt-failed', {
          code: failureCode,
          attempt: attempt + 1,
          elapsedMs: Math.round(now() - started),
          so_nguon: sources.length,
        });
        const transient =
          ['LLM_TIMEOUT', 'LLM_UNAVAILABLE', 'LLM_RATE_LIMITED'].includes(error.code) ||
          (error.code === 'LLM_PROVIDER_ERROR' && error.details?.httpStatus === 503);
        const invalid = [
          'INVALID_SUMMARY_EVIDENCE',
          'SUMMARY_UNVERIFIED',
          'LLM_INCOMPLETE',
          'LLM_INVALID_RESPONSE',
          'SUMMARY_INCOMPLETE',
          'SUMMARY_STYLE_INVALID',
          'SUMMARY_LENGTH_EXCEEDED',
          'SUMMARY_SCOPE_TOO_LARGE',
          'CONTEXT_BUDGET_EXCEEDED',
        ].includes(error.code);
        if (!transient && !invalid) throw error;
        // Source size/budget failures will not improve with another model.
        // Invalid generated content can be regenerated by the distinct fallback,
        // which must pass the same source and coverage checks before returning.
        if (['SUMMARY_SCOPE_TOO_LARGE', 'CONTEXT_BUDGET_EXCEEDED'].includes(error.code)) break;
        // A timeout already consumed the interactive budget. Retrying another
        // model extends the wait and can overlap an uncooperative first call.
        if (error.code === 'LLM_TIMEOUT') break;
        // Never replay an ambiguous timeout on the same model.
        if (models.length === 1 && error.details?.httpStatus !== 503) break;
        if (now() - started >= (config.SUMMARY_TIMEOUT_MS || 45000)) break;
      }
    }
    const fallback = extractiveOverview(sources);
    diagnostic('summary-fallback', {
      code: failureCode,
      kind: fallback.summaryKind,
      elapsedMs: Math.round(now() - started),
      so_nguon: sources.length,
    });
    return { ...fallback, summaryFallbackReason: failureCode };
  };
}
