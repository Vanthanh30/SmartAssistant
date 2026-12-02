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
        required: ['courseId', 'missedConcepts'],
        properties: {
          courseId: { type: 'string' },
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

  return courses.map((course) => {
    const courseSets = sets.filter((s) => s.courseId === course.id && s.completedAttempts > 0);
    const firstAvg =
      courseSets.length > 0
        ? Math.round(
            courseSets.reduce((sum, s) => sum + (s.firstScore ?? s.latestScore ?? 0), 0) /
              courseSets.length,
          )
        : 0;
    const latestAvg =
      courseSets.length > 0
        ? Math.round(
            courseSets.reduce((sum, s) => sum + (s.latestScore ?? 0), 0) / courseSets.length,
          )
        : Math.round(course.averageScore ?? 0);
    const hasMultiple = courseSets.some((s) => s.completedAttempts >= 2);
    const delta = hasMultiple ? latestAvg - firstAvg : null;
    const hasAttempts = courseSets.length > 0 || (course.attemptCount ?? 0) > 0;
    const level = computeLevel(hasAttempts, latestAvg);

    const quizWeakParts = quizTopics
      .filter((t) => t.courseId === course.id && t.totalAnswers > 0 && t.accuracy < 75)
      .map((t) => ({
        topic: t.topic,
        setId: t.setId,
        kind: 'quiz',
        accuracy: t.accuracy,
        correctAnswers: t.correctAnswers,
        wrongAnswers: t.wrongAnswers,
        totalAnswers: t.totalAnswers,
        rawPrompts: (t.missedPrompts || []).map((m) => m.prompt).filter(Boolean),
      }));

    const flashcardWeakParts = courseSets
      .filter((s) => s.kind === 'flashcard' && (s.latestScore ?? 0) < 75)
      .map((s) => ({
        topic: s.title,
        setId: s.id,
        kind: 'flashcard',
        accuracy: Math.round(s.latestScore ?? 0),
        correctAnswers: 0,
        wrongAnswers: 0,
        totalAnswers: s.itemCount || 0,
        rawPrompts: [],
      }));

    const weakParts = [...quizWeakParts, ...flashcardWeakParts];
    const fallbackPrompts = [...new Set(weakParts.flatMap((p) => p.rawPrompts))].slice(0, 3);
    const recommendedSetId =
      weakParts[0]?.setId ||
      courseSets[0]?.id ||
      sets.find((s) => s.courseId === course.id)?.id ||
      null;

    return {
      courseId: course.id,
      courseName: course.name,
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
      courseId: c.courseId,
      courseName: c.courseName,
      missedQuestions: c.rawMissedPrompts,
    }));

  if (targets.length === 0) return null;

  const signature = createHash('sha256')
    .update(JSON.stringify(targets))
    .digest('hex');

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
          String(item.courseId),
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
  const diagnostics = buildStructuredDiagnostics(data).filter((course) => course.level !== 'unstarted');
  const llmConceptsMap = await synthesizeMissedConceptsWithLlm(diagnostics, config);

  const courseDiagnostics = diagnostics.map(({ rawMissedPrompts, ...course }) => {
    const llmConcepts = llmConceptsMap?.get(String(course.courseId));
    return {
      ...course,
      missedConcepts:
        llmConcepts && llmConcepts.length > 0 ? llmConcepts : rawMissedPrompts,
    };
  });

  return {
    courseDiagnostics,
    weakQuestionCount: (data.weakQuestions || []).length,
  };
}
