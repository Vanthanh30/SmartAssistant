import { createHash } from 'node:crypto';
import { responsesCaller } from '../../integrations/llm/caller.js';

const evaluationCache = new Map();
const MAX_CACHE_ENTRIES = 200;

const DIAGNOSTIC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['courses'],
  properties: {
    courses: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ma_mon_hoc', 'missedConcepts'],
        properties: {
          ma_mon_hoc: { type: 'string' },
          missedConcepts: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
    },
  },
};

function computeLevel(hasAttempts, score) {
  if (!hasAttempts) return 'unstarted';
  if (score >= 75) return 'strong';
  if (score >= 45) return 'moderate';
  return 'weak';
}

function buildStructuredDiagnostics(data) {
  const courses = data.courses || [];
  const sets = data.sets || [];
  const quizTopics = data.quizTopics || [];

  return courses.map((ma_mon_hoc) => {
    const courseSets = sets.filter(
      (s) => s.ma_mon_hoc === ma_mon_hoc.ma_mon_hoc && s.so_lan_hoan_thanh > 0,
    );
    const firstAvg =
      courseSets.length > 0
        ? Math.round(
            courseSets.reduce((sum, s) => sum + (s.diem_lan_dau ?? s.diem_gan_nhat ?? 0), 0) /
              courseSets.length,
          )
        : 0;
    const latestAvg =
      courseSets.length > 0
        ? Math.round(
            courseSets.reduce((sum, s) => sum + (s.diem_gan_nhat ?? 0), 0) / courseSets.length,
          )
        : Math.round(ma_mon_hoc.averageScore ?? 0);
    const hasMultiple = courseSets.some((s) => s.so_lan_hoan_thanh >= 2);
    const delta = hasMultiple ? latestAvg - firstAvg : null;
    const hasAttempts = courseSets.length > 0 || (ma_mon_hoc.attemptCount ?? 0) > 0;
    const level = computeLevel(hasAttempts, latestAvg);

    const quizWeakParts = quizTopics
      .filter(
        (t) => t.ma_mon_hoc === ma_mon_hoc.ma_mon_hoc && t.totalAnswers > 0 && t.accuracy < 75,
      )
      .map((t) => ({
        topic: t.topic,
        ma_bai_on_tap: t.ma_bai_on_tap,
        kind: 'quiz',
        accuracy: t.accuracy,
        correctAnswers: t.correctAnswers,
        wrongAnswers: t.wrongAnswers,
        totalAnswers: t.totalAnswers,
        rawPrompts: (t.missedPrompts || []).map((m) => m.noi_dung_cau_hoi).filter(Boolean),
      }));

    const flashcardWeakParts = courseSets
      .filter((s) => s.loai_bai === 'flashcard' && (s.diem_gan_nhat ?? 0) < 75)
      .map((s) => ({
        topic: s.ten_bai_on_tap,
        ma_bai_on_tap: s.ma_bai_on_tap,
        kind: 'flashcard',
        accuracy: Math.round(s.diem_gan_nhat ?? 0),
        correctAnswers: 0,
        wrongAnswers: 0,
        totalAnswers: s.so_cau_hoi || 0,
        rawPrompts: [],
      }));

    const weakParts = [...quizWeakParts, ...flashcardWeakParts];
    const fallbackPrompts = [...new Set(weakParts.flatMap((p) => p.rawPrompts))].slice(0, 3);
    const recommendedSetId =
      weakParts[0]?.ma_bai_on_tap ||
      courseSets[0]?.ma_bai_on_tap ||
      sets.find((s) => s.ma_mon_hoc === ma_mon_hoc.ma_mon_hoc)?.ma_bai_on_tap ||
      null;

    return {
      ma_mon_hoc: ma_mon_hoc.ma_mon_hoc,
      ten_mon_hoc: ma_mon_hoc.ten_mon_hoc,
      firstAvg,
      latestAvg,
      delta,
      level,
      weakParts: weakParts.map(({ rawPrompts: _rawPrompts, ...rest }) => rest),
      rawMissedPrompts: fallbackPrompts,
      missedConcepts: fallbackPrompts,
      recommendedSetId,
    };
  });
}

async function synthesizeMissedConceptsWithLlm(courseDiagnostics, config) {
  if (!config?.LLM_MODEL) return null;
  const targets = courseDiagnostics
    .filter((c) => c.rawMissedPrompts?.length > 0)
    .map((c) => ({
      ma_mon_hoc: c.ma_mon_hoc,
      ten_mon_hoc: c.ten_mon_hoc,
      missedQuestions: c.rawMissedPrompts,
    }));

  if (targets.length === 0) return null;

  const signature = createHash('sha256').update(JSON.stringify(targets)).digest('hex');

  if (evaluationCache.has(signature)) {
    return evaluationCache.get(signature);
  }

  try {
    const call = responsesCaller(config);
    const result = await call(
      '',
      {
        model: config.LLM_MODEL,
        store: false,
        temperature: 0.1,
        max_output_tokens: 450,
        thinking_budget: 0,
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: JSON.stringify({
                  task: 'Summarize the core knowledge concepts the student missed from these wrong quiz questions. Return 1-3 short, specific knowledge gap bullets per course in the same language as the questions (Vietnamese).',
                  courses: targets,
                }),
              },
            ],
          },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'course_knowledge_gaps',
            strict: true,
            schema: DIAGNOSTIC_SCHEMA,
          },
        },
      },
      AbortSignal.timeout(4500),
    );

    const rawText = (result.output || [])
      .flatMap((item) => (Array.isArray(item?.content) ? item.content : []))
      .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
      .map((item) => item.text)
      .join('')
      .trim();

    const parsed = JSON.parse(rawText || '{}');
    if (Array.isArray(parsed.courses)) {
      const map = new Map(
        parsed.courses.map((item) => [
          String(item.ma_mon_hoc),
          (item.missedConcepts || []).filter(Boolean).slice(0, 3),
        ]),
      );
      if (evaluationCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = evaluationCache.keys().next().value;
        evaluationCache.delete(oldestKey);
      }
      evaluationCache.set(signature, map);
      return map;
    }
  } catch {
    return null;
  }
  return null;
}

export async function evaluateOverview(data, config) {
  const diagnostics = buildStructuredDiagnostics(data).filter(
    (ma_mon_hoc) => ma_mon_hoc.level !== 'unstarted',
  );
  const llmConceptsMap = await synthesizeMissedConceptsWithLlm(diagnostics, config);

  const courseDiagnostics = diagnostics.map(({ rawMissedPrompts, ...course }) => {
    const llmConcepts = llmConceptsMap?.get(String(course.ma_mon_hoc));
    return {
      ...course,
      missedConcepts: llmConcepts && llmConcepts.length > 0 ? llmConcepts : rawMissedPrompts,
    };
  });

  return {
    courseDiagnostics,
    weakQuestionCount: (data.weakQuestions || []).length,
  };
}
