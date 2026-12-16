// Intent is application data, independent of the language used by the learner.
import * as heuristics from './questionHeuristics.js';
import { isStudyGuidance } from './studyGuidance.js';
import { DOCUMENT_STRUCTURE_REQUESTS, documentRequest } from './documentRequest.js';
import { translationUnderstanding } from './translationRequest.js';

export const QUESTION_INTENTS = Object.freeze([
  'knowledge',
  'translate',
  'example',
  'solve',
  'explain',
  'continue',
  'summary',
  'study_plan',
  'formula',
  'casual',
  'clarify',
]);
export const EXAMPLE_MODES = Object.freeze(['unspecified', 'statement_only', 'worked']);

export function normalizeUserQuestion(question = '') {
  return String(question).trim().normalize('NFC');
}

export function understandingSchema(referenceIds = []) {
  return {
    type: 'object',
    additionalProperties: false,
    required: [
      'intent',
      'referenceId',
      'retrievalQuery',
      'exerciseIndex',
      'regenerateSummary',
      'clarifyingQuestion',
      'exampleMode',
      'documentStructure',
    ],
    properties: {
      intent: { type: 'string', enum: QUESTION_INTENTS },
      referenceId: { type: 'string', enum: ['', ...referenceIds] },
      retrievalQuery: { type: 'string' },
      exerciseIndex: { type: 'integer', minimum: 0 },
      regenerateSummary: { type: 'boolean' },
      clarifyingQuestion: { type: 'string' },
      exampleMode: { type: 'string', enum: EXAMPLE_MODES },
      documentStructure: { type: 'string', enum: DOCUMENT_STRUCTURE_REQUESTS },
    },
  };
}

// Compatibility for internal callers and recovery when semantic classification
// is unavailable. The primary request path consumes a validated understanding.
export function fallbackUnderstanding(question, history = []) {
  const cleaned = normalizeUserQuestion(question);
  const translation = translationUnderstanding(cleaned, history);
  if (translation) return translation;
  const document = documentRequest(cleaned);
  if (document) return document;
  const resolved = heuristics.resolveFollowup(cleaned, history);
  const intent = resolved.needsClarification
    ? 'clarify'
    : heuristics.isDocumentSummary(cleaned)
      ? 'summary'
      : heuristics.isCasualQuestion(cleaned)
        ? 'casual'
        : heuristics.isExerciseRequest(cleaned)
          ? 'solve'
          : heuristics.isExampleRequest(cleaned)
            ? 'example'
            : isStudyGuidance(cleaned)
              ? 'study_plan'
              : heuristics.isFormulaRequest(cleaned)
                ? 'formula'
                : 'knowledge';
  return {
    ...resolved,
    intent,
    originalQuestion: cleaned,
    exampleMode: 'unspecified',
    regenerateSummary: intent === 'summary' && heuristics.regenerateSummary(cleaned),
    exerciseIndex: 0,
    understandingSource: 'fallback',
  };
}

export {
  resolveFollowup,
  resolveExerciseReference,
  isDocumentSummary,
  regenerateSummary,
  isCasualQuestion,
  isExerciseRequest,
  isExampleRequest,
  clarificationAnswer,
  understandFromSources,
} from './questionHeuristics.js';
