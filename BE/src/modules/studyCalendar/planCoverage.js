import { extractDocumentTopics } from '../../helpers/sourceText.js';
import { lessonSections } from './lessonTopicCoverage.js';

export function isFullStudyGoal(goal = '') {
  const text = goal
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .toLowerCase()
    .trim();
  if (!text) return true;
  if (/\b(khong|chi)\s+(?:hoc\s+|on\s+)?(?:full|toan bo|tat ca)\b/.test(text)) return false;
  if (
    /\b(full|toan bo|tat ca|hoc het|on het|ca hai tai lieu|ca 2 tai lieu|het tai lieu)\b/.test(text)
  ) {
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
    const cleaned = m[1]
      .trim()
      .replace(/[.!?]+$/, '')
      .trim();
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
  const sections = lessonSections(sources);
  const structuredDocuments = new Set(sections.map((section) => section.ma_tai_lieu));
  const leaves = sections.filter(
    (s) =>
      !sections.some(
        (child) =>
          child.ma_tai_lieu === s.ma_tai_lieu &&
          child.rank > s.rank &&
          child.start >= s.start &&
          child.end <= s.end,
      ),
  );
  const limit = Math.max(400, Math.min(2400, Math.floor(24000 / Math.max(1, sources.length))));
  return sources.map((s) => {
    const studyUnits = leaves.filter((section) => section.chunkIds[0] === s.ma_doan_tai_lieu);
    const detectedTopics = structuredDocuments.has(s.ma_tai_lieu)
      ? studyUnits.map((section) => section.title)
      : extractFlexibleHeadings(s.noi_dung || '');
    const raw = (s.noi_dung || '').replace(/\s+/g, ' ').trim();
    const headingBanner = detectedTopics.length
      ? `Đề mục trong đoạn: ${detectedTopics.join(' | ')}\n`
      : '';
    const bodyText =
      raw.length > limit
        ? raw.slice(0, Math.floor(limit * 0.7)) + ' … ' + raw.slice(-Math.floor(limit * 0.3))
        : raw;
    return {
      ma_doan_tai_lieu: s.ma_doan_tai_lieu,
      ma_tai_lieu: s.ma_tai_lieu,
      trang_bat_dau: s.trang_bat_dau,
      trang_ket_thuc: s.trang_ket_thuc,
      charWeight: Math.max(100, raw.length),
      detectedTopics,
      ...(structuredDocuments.has(s.ma_tai_lieu) ? { studyUnits } : {}),
      text: `${headingBanner}${bodyText}`,
    };
  });
}

export function buildSessionPartitions(survey = [], sessionCount = 1) {
  const unitCount = survey.reduce(
    (sum, item) =>
      sum +
      (item.studyUnits ? item.studyUnits.length : Math.max(1, item.detectedTopics?.length || 0)),
    0,
  );
  const n = Math.max(1, Math.min(sessionCount, Math.max(1, unitCount)));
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
    if (item.studyUnits) {
      for (const section of item.studyUnits)
        units.push({ ...section, weight: section.weight, topic: section.title });
      continue;
    }
    const topics = item.detectedTopics || [];
    const weight = item.charWeight || Math.max(100, (item.text || '').length);
    if (topics.length > 1) {
      const perTopicWeight = Math.round(weight / topics.length);
      for (const topic of topics) {
        units.push({
          ma_doan_tai_lieu: item.ma_doan_tai_lieu,
          trang_bat_dau: item.trang_bat_dau,
          trang_ket_thuc: item.trang_ket_thuc,
          weight: perTopicWeight,
          topic,
        });
      }
    } else {
      units.push({
        ma_doan_tai_lieu: item.ma_doan_tai_lieu,
        trang_bat_dau: item.trang_bat_dau,
        trang_ket_thuc: item.trang_ket_thuc,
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
    for (const id of unit.chunkIds || [unit.ma_doan_tai_lieu])
      if (!target.chunkIds.includes(id)) target.chunkIds.push(id);
    target.weightChars += unit.weight;
    if (unit.topic && !target.requiredTopics.includes(unit.topic)) {
      target.requiredTopics.push(unit.topic);
    }
    cumulative += unit.weight;
  });

  const surveyById = new Map(survey.map((s) => [s.ma_doan_tai_lieu, s]));
  partitions.forEach((p, idx) => {
    if (!p.chunkIds.length) {
      const fallback = survey[Math.min(survey.length - 1, Math.floor((idx * survey.length) / n))];
      if (fallback) p.chunkIds.push(fallback.ma_doan_tai_lieu);
    }
    const pages = p.chunkIds
      .map((id) => surveyById.get(id))
      .filter(Boolean)
      .flatMap((s) => [s.trang_bat_dau, s.trang_ket_thuc]);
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
      String(a.ma_tai_lieu).localeCompare(String(b.ma_tai_lieu)) ||
      a.trang_bat_dau - b.trang_bat_dau ||
      (a.thu_tu_doan || 0) - (b.thu_tu_doan || 0),
  )) {
    const last = result.at(-1);
    if (last && last.ma_tai_lieu === s.ma_tai_lieu && s.trang_bat_dau <= last.trang_ket_thuc + 1) {
      last.trang_ket_thuc = Math.max(last.trang_ket_thuc, s.trang_ket_thuc);
      last.chunkIds.push(s.ma_doan_tai_lieu);
    } else
      result.push({
        ma_tai_lieu: s.ma_tai_lieu,
        trang_bat_dau: s.trang_bat_dau,
        trang_ket_thuc: s.trang_ket_thuc,
        chunkIds: [s.ma_doan_tai_lieu],
        ten_tai_lieu: s.ten_tai_lieu || 'Tài liệu PDF',
      });
  }
  return result;
}

export function coverageReport(lessons, sources) {
  const covered = new Set(lessons.flatMap((l) => l.lesson.resources.flatMap((r) => r.chunkIds)));
  const missing = sources.filter((s) => !covered.has(s.ma_doan_tai_lieu));
  return {
    complete: !missing.length,
    totalChunks: sources.length,
    coveredChunks: sources.length - missing.length,
    documents: [...new Set(sources.map((s) => s.ma_tai_lieu))].map((ma_tai_lieu) => ({
      ma_tai_lieu,
      ten_tai_lieu: sources.find((s) => s.ma_tai_lieu === ma_tai_lieu).ten_tai_lieu,
      total: sources.filter((s) => s.ma_tai_lieu === ma_tai_lieu).length,
      covered: sources.filter(
        (s) => s.ma_tai_lieu === ma_tai_lieu && covered.has(s.ma_doan_tai_lieu),
      ).length,
    })),
    missing: missing.map((s) => ({
      ma_doan_tai_lieu: s.ma_doan_tai_lieu,
      ma_tai_lieu: s.ma_tai_lieu,
      trang_bat_dau: s.trang_bat_dau,
      trang_ket_thuc: s.trang_ket_thuc,
    })),
  };
}
