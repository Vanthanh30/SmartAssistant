import { extractDocumentTopics } from '../../helpers/sourceText.js';

export function isFullStudyGoal(goal = '') {
  const text = goal
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase()
    .trim();
  if (!text) return true;
  if (/\b(khong|chi)\s+(?:hoc\s+|on\s+)?(?:full|toan bo|tat ca)\b/.test(text)) return false;
  if (/\b(full|toan bo|tat ca|hoc het|on het|ca hai tai lieu|ca 2 tai lieu|het tai lieu)\b/.test(text)) {
    return true;
  }
  // If the user did not restrict to a specific chapter/lesson/page number, default to covering the full selected document(s).
  const isSubsetOnly =
    /\b(?:chi\s+(?:hoc|on)|(?:chuong|bai|phan|chu de|muc|trang)\s*\d+(?:\s*[-–,]\s*\d+)*)\b/.test(
      text,
    );
  return !isSubsetOnly;
}

function extractFlexibleHeadings(content = '') {
  const topics = [...extractDocumentTopics([{ text: content }])];
  const seen = new Set(
    topics.map((t) =>
      t
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase(),
    ),
  );
  // Also recognize study-guide question headings ("Câu 1...", "Vấn đề 1...", "Mục 1...", "Module 1...", "Lecture 1...")
  // and standalone title lines that extractDocumentTopics might skip because they end with '?' or '.'.
  for (const rawLine of String(content || '').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.length > 120) continue;
    const m = line.match(
      /^(?:(?:Câu(?:\s+hỏi)?|Vấn\s+đề|Mục|Phần|Module|Lecture|Week|Section)\s+\d+\s*[:.)-]?\s*)(.{6,105})$/iu,
    );
    if (!m) continue;
    const cleaned = m[1].trim().replace(/[.!?]+$/, '').trim();
    const key = cleaned
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (key.length >= 5 && !seen.has(key)) {
      seen.add(key);
      topics.push(cleaned);
    }
  }
  return topics;
}

// Unlike the general chat survey, never drop middle headings or whole chunks.
export function planningSurvey(sources) {
  const limit = Math.max(400, Math.min(2400, Math.floor(24000 / Math.max(1, sources.length))));
  return sources.map((s) => {
    const detectedTopics = extractFlexibleHeadings(s.content || '');
    const raw = (s.content || '').replace(/\s+/g, ' ').trim();
    const headingBanner = detectedTopics.length ? `Đề mục trong đoạn: ${detectedTopics.join(' | ')}\n` : '';
    const bodyText =
      raw.length > limit
        ? raw.slice(0, Math.floor(limit * 0.7)) + ' … ' + raw.slice(-Math.floor(limit * 0.3))
        : raw;
    return {
      id: s.chunkId,
      documentId: s.documentId,
      pageFrom: s.pageFrom,
      pageTo: s.pageTo,
      charWeight: Math.max(100, raw.length),
      detectedTopics,
      text: `${headingBanner}${bodyText}`,
    };
  });
}

export function buildSessionPartitions(survey = [], sessionCount = 1) {
  const n = Math.max(1, Math.min(sessionCount, Math.max(1, survey.length)));
  const partitions = Array.from({ length: n }, (_, idx) => ({
    sessionIndex: idx + 1,
    chunkIds: [],
    pageRange: null,
    weightChars: 0,
    requiredTopics: [],
  }));
  if (!survey.length) return partitions;

  // Build atomic study units: if a chunk has multiple headings, split its weight across those headings;
  // if a chunk has 0 or 1 heading (e.g. a long chapter spanning several chunks, or an unheaded PDF), the chunk itself is the unit.
  const units = [];
  for (const item of survey) {
    const topics = item.detectedTopics || [];
    const weight = item.charWeight || Math.max(100, (item.text || '').length);
    if (topics.length > 1) {
      const perTopicWeight = Math.round(weight / topics.length);
      for (const topic of topics) {
        units.push({
          chunkId: item.id,
          pageFrom: item.pageFrom,
          pageTo: item.pageTo,
          weight: perTopicWeight,
          topic,
        });
      }
    } else {
      units.push({
        chunkId: item.id,
        pageFrom: item.pageFrom,
        pageTo: item.pageTo,
        weight,
        topic: topics[0] || null,
      });
    }
  }

  // Dynamic cumulative content-weight partitioning: distribute units contiguously so each session
  // receives ~1/n of the total document content weight while respecting topic & chunk boundaries.
  const totalWeight = units.reduce((sum, u) => sum + u.weight, 0);
  let cumulative = 0;

  units.forEach((unit, uIdx) => {
    const remainingUnits = units.length - uIdx;
    const midpointRatio = (cumulative + unit.weight * 0.5) / Math.max(1, totalWeight);
    let bucket = Math.min(n - 1, Math.floor(midpointRatio * n));
    // Ensure remaining empty session buckets at the tail always receive at least 1 unit when units.length >= n
    const firstEmptyBucket = partitions.findIndex((p) => p.chunkIds.length === 0);
    if (firstEmptyBucket !== -1) {
      const emptyCount = n - firstEmptyBucket;
      if (remainingUnits <= emptyCount) {
        bucket = firstEmptyBucket;
      } else if (bucket > firstEmptyBucket) {
        bucket = firstEmptyBucket;
      }
    }
    const target = partitions[bucket];
    if (!target.chunkIds.includes(unit.chunkId)) {
      target.chunkIds.push(unit.chunkId);
    }
    target.weightChars += unit.weight;
    if (unit.topic && !target.requiredTopics.includes(unit.topic)) {
      target.requiredTopics.push(unit.topic);
    }
    cumulative += unit.weight;
  });

  const surveyById = new Map(survey.map((s) => [s.id, s]));
  partitions.forEach((p, idx) => {
    if (!p.chunkIds.length) {
      const fallback = survey[Math.min(survey.length - 1, Math.floor((idx * survey.length) / n))];
      if (fallback) p.chunkIds.push(fallback.id);
    }
    const pages = p.chunkIds
      .map((id) => surveyById.get(id))
      .filter(Boolean)
      .flatMap((s) => [s.pageFrom, s.pageTo]);
    if (pages.length) {
      p.pageRange = `${Math.min(...pages)}-${Math.max(...pages)}`;
    }
  });

  return partitions;
}

export function mergeLessonResources(sources) {
  const result = [];
  for (const s of [...sources].sort(
    (a, b) =>
      String(a.documentId).localeCompare(String(b.documentId)) ||
      a.pageFrom - b.pageFrom ||
      (a.chunkOrder || 0) - (b.chunkOrder || 0),
  )) {
    const last = result.at(-1);
    if (last && last.documentId === s.documentId && s.pageFrom <= last.pageTo + 1) {
      last.pageTo = Math.max(last.pageTo, s.pageTo);
      last.chunkIds.push(s.chunkId);
    } else
      result.push({
        documentId: s.documentId,
        pageFrom: s.pageFrom,
        pageTo: s.pageTo,
        chunkIds: [s.chunkId],
        fileName: s.fileName || 'Tài liệu PDF',
      });
  }
  return result;
}

export function coverageReport(lessons, sources) {
  const covered = new Set(lessons.flatMap((l) => l.lesson.resources.flatMap((r) => r.chunkIds)));
  const missing = sources.filter((s) => !covered.has(s.chunkId));
  return {
    complete: !missing.length,
    totalChunks: sources.length,
    coveredChunks: sources.length - missing.length,
    documents: [...new Set(sources.map((s) => s.documentId))].map((documentId) => ({
      documentId,
      fileName: sources.find((s) => s.documentId === documentId).fileName,
      total: sources.filter((s) => s.documentId === documentId).length,
      covered: sources.filter((s) => s.documentId === documentId && covered.has(s.chunkId)).length,
    })),
    missing: missing.map((s) => ({
      chunkId: s.chunkId,
      documentId: s.documentId,
      pageFrom: s.pageFrom,
      pageTo: s.pageTo,
    })),
  };
}
