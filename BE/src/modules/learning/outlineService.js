import { AppError } from '../../shared/AppError.js';
import { studyAssistantRepository, missing, json } from '../../shared/repository.js';
import { extractDocumentStructure } from '../../helpers/sourceText.js';
import { mapRetrievedSource } from '../../rag/documentRetrieval.js';
import { structured } from '../conversations/aiService.js';
import { qaLatencyConfig } from '../conversations/latencyConfig.js';
import { learningPolicy } from './policy.js';
import { outlinePassages } from './outlinePassages.js';
import { outlineBuilder, OUTLINE_INSTRUCTIONS } from './outlineBuilder.js';
import { assembleOutline, nativeOutline, outlineSchema, outlineDigest } from './outlineModel.js';
export { assembleOutline, outlineLearningRanges } from './outlineModel.js';

const services = new WeakMap();
// Scheduling and study-set generation must resolve the same displayed outline,
// including its deduplicated unit IDs. Authorization is still checked on read.
export function sharedLearningOutlines(pool, config) {
  if (!services.has(pool)) services.set(pool, new WeakMap());
  const byConfig = services.get(pool);
  if (!byConfig.has(config)) byConfig.set(config, learningOutlines(pool, config));
  return byConfig.get(config);
}

export function learningOutlines(
  pool,
  config,
  {
    repository = studyAssistantRepository,
    generate = (input, { timeoutMs } = {}) =>
      structured(
        {
          ...qaLatencyConfig(config),
          LLM_MAX_OUTPUT_TOKENS: config.LLM_MAX_OUTPUT_TOKENS || 8000,
          LLM_TIMEOUT_MS: Math.min(config.LLM_TIMEOUT_MS || 60000, timeoutMs || 60000),
        },
        'cay_kien_thuc',
        outlineSchema,
        OUTLINE_INSTRUCTIONS,
        input,
      ),
  } = {},
) {
  const policy = learningPolicy(config);
  const build = outlineBuilder(generate, policy);
  const cache = new Map(),
    pending = new Map();
  async function load(ma_nguoi_dung, ma_mon_hoc, ids) {
    if (!ids.length || new Set(ids).size !== ids.length || ids.length > policy.maxDocuments)
      throw new AppError(
        422,
        'INVALID_STUDY_SCOPE',
        `Chọn từ 1 đến ${policy.maxDocuments} tài liệu khác nhau.`,
      );
    const repo = repository(pool);
    const courseRow = await repo.course(ma_nguoi_dung, ma_mon_hoc);
    const sources = [],
      documents = [];
    let characters = 0;
    for (const id of [...ids].sort()) {
      const doc = await repo.document(ma_nguoi_dung, id, true);
      if (String(doc.ma_mon_hoc) !== String(ma_mon_hoc)) throw missing();
      const chunks = await repo.chunks(ma_nguoi_dung, id, 1, doc.so_trang);
      characters += chunks.reduce((sum, chunk) => sum + chunk.noi_dung.length, 0);
      if (characters > policy.maxSourceCharacters)
        throw new AppError(
          422,
          'OUTLINE_SCOPE_TOO_LARGE',
          'Nội dung đã chọn vượt ngân sách xử lý. Hãy chọn phạm vi nhỏ hơn hoặc tăng cấu hình xử lý.',
        );
      documents.push({
        ma_tai_lieu: String(doc.ma_tai_lieu),
        ten_tai_lieu: doc.ten_tai_lieu,
        so_trang: doc.so_trang,
        sha256: doc.ma_bam_tap_tin,
        structure: extractDocumentStructure(
          json(doc.cau_hinh_xu_ly)?.extraction?.pages,
          doc.so_trang,
        ),
      });
      sources.push(
        ...chunks.map((chunk) => mapRetrievedSource({ ...chunk, ten_tai_lieu: doc.ten_tai_lieu })),
      );
    }
    return {
      sources,
      documents,
      courseTitle: courseRow?.ten_mon_hoc || 'Nội dung học tập',
      fingerprint: outlineDigest([
        'unified-outline-v2',
        config.LLM_PROVIDER,
        config.LLM_MODEL,
        policy.batchCharacters,
        policy.batchItems,
        String(ma_nguoi_dung),
        String(ma_mon_hoc),
        documents,
        sources.map((s) => [s.ma_doan_tai_lieu, s.noi_dung, s.sourceStart, s.pageMap]),
      ]),
    };
  }
  async function read(ma_nguoi_dung, ma_mon_hoc, ids) {
    const snapshot = await load(ma_nguoi_dung, ma_mon_hoc, ids),
      key = snapshot.fingerprint;
    if (cache.has(key)) return structuredClone(cache.get(key));
    if (pending.has(key)) return structuredClone(await pending.get(key));
    const work = (async () => {
      // This step labels raw passages, it does not interpret table cells or
      // reconstruct formulas. Keep paragraphs selectable even when another
      // part of the same chunk has a layout warning; generation retains it.
      const native = snapshot.documents.length === 1 ? nativeOutline(snapshot) : null;
      const groups = native ? null : outlinePassages(snapshot.sources, policy);
      const outline =
        snapshot.documents.length === 1 && native
          ? assembleOutline(native.value, native.groups)
          : await build(groups, {
              scope: [String(ma_nguoi_dung), String(ma_mon_hoc)],
              title: snapshot.courseTitle,
            });
      const current = await load(ma_nguoi_dung, ma_mon_hoc, ids);
      if (current.fingerprint !== key)
        throw new AppError(409, 'SOURCE_CHANGED', 'Tài liệu đã thay đổi. Hãy tải lại phạm vi học.');
      const value = {
        ...outline,
        fingerprint: key,
        documents: snapshot.documents.map((doc) => ({
          ma_tai_lieu: doc.ma_tai_lieu,
          ten_tai_lieu: doc.ten_tai_lieu,
          so_trang: doc.so_trang,
        })),
      };
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(key, value);
      return value;
    })();
    pending.set(key, work);
    try {
      return structuredClone(await work);
    } finally {
      pending.delete(key);
    }
  }
  return {
    read,
    async resolve(ma_nguoi_dung, ma_mon_hoc, input) {
      if (!input.unitIds?.length) return null;
      const outline = await read(ma_nguoi_dung, ma_mon_hoc, input.danh_sach_ma_tai_lieu);
      if (outline.fingerprint !== input.outlineFingerprint)
        throw new AppError(
          409,
          'SOURCE_CHANGED',
          'Phạm vi học đã thay đổi. Hãy chọn lại các phần kiến thức.',
        );
      const nodes = outline.sections
        .flatMap((section) =>
          section.children.map((node) => ({
            ...node,
            sectionId: section.id,
            sectionTitle: section.title,
            outlineTitle: outline.title,
          })),
        )
        .filter((node) => input.unitIds.includes(node.id));
      if (nodes.length !== input.unitIds.length)
        throw new AppError(
          422,
          'INVALID_STUDY_SCOPE',
          'Phần kiến thức đã chọn không còn trong phạm vi học.',
        );
      return nodes;
    },
  };
}
