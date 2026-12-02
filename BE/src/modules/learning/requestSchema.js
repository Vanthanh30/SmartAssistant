import { z } from 'zod';
import { id } from '../../shared/idSchema.js';
import { generationInput, answersInput } from './schema.js';
import { learningPolicy } from './policy.js';
export function learningRequestSchemas(config = {}) {
  const policy = learningPolicy(config);
  const createInput = generationInput
    .safeExtend({
      documentIds: z.array(id).min(1).max(policy.maxDocuments),
      pageFrom: z.number().int().positive().optional(),
      pageTo: z.number().int().positive().optional(),
      generationMode: z.literal('ai').default('ai'),
      forceNew: z.boolean().default(true),
      sessionId: id.optional(),
      topic: z.string().trim().min(1).max(150).optional(),
      topics: z.array(z.string().trim().min(1).max(150)).min(1).max(80).optional(),
      pageRanges: z
        .array(
          z.object({
            documentId: id.optional(),
            pageFrom: z.number().int().positive(),
            pageTo: z.number().int().positive(),
          }),
        )
        .min(1)
        .max(80)
        .optional(),
      strictTopicMatch: z.boolean().optional(),
      outlineFingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      unitIds: z
        .array(z.string().regex(/^[a-f0-9]{24}$/))
        .min(1)
        .refine((ids) => new Set(ids).size === ids.length)
        .optional(),
    })
    .superRefine((v, ctx) => {
      if (
        Boolean(v.unitIds) !== Boolean(v.outlineFingerprint) ||
        (v.unitIds && (v.sessionId || v.pageRanges || v.pageFrom))
      )
        ctx.addIssue({ code: 'custom', message: 'Phạm vi kiến thức không hợp lệ.' });
      if (
        (v.pageFrom === undefined) !== (v.pageTo === undefined) ||
        (v.pageFrom && v.pageTo < v.pageFrom)
      )
        ctx.addIssue({ code: 'custom', message: 'Khoảng trang không hợp lệ.' });
    });
  const confirmAnswer = z
    .object({
      itemId: id,
      choice: z.number().int().min(0).max(3).nullable().optional(),
      memory: z.enum(['again', 'hard', 'good', 'easy']).optional(),
    })
    .strict();
  const submitAnswers = answersInput.safeExtend({
    answers: z.array(answersInput.shape.answers.element).max(29),
  });
  const outlineInput = z
    .object({
      documentIds: z
        .array(id)
        .min(1)
        .max(policy.maxDocuments)
        .refine((ids) => new Set(ids).size === ids.length),
    })
    .strict();
  return { createInput, confirmAnswer, submitAnswers, outlineInput };
}
