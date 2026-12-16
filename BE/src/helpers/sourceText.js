import { cleanDocumentText } from '../modules/conversations/documentAnswer.js';

// Repair known Vietnamese glyph splits only. Never join/guess mathematical symbols.
export function learningText(value) {
  return cleanDocumentText(value || '');
}

export function readableProse(sentence) {
  if (!/^\p{Lu}/u.test(sentence) || /[\uFFFD\uE000-\uF8FF=≈∝]/u.test(sentence)) return false;
  if (/^(?:Gồm|Hợp bởi|Với|Ví dụ|Hình|Phương án|Đơn vị|Khi toàn bộ)\b/u.test(sentence))
    return false;
  if (/\b(?:Hình|hình)\s+\d|https?:\/\/|www\./u.test(sentence)) return false;
  if (/[;:]$/.test(sentence) || (sentence.match(/[()]/g) || []).length % 2) return false;
  if ((sentence.match(/\p{L}/gu) || []).length / sentence.length < 0.7) return false;
  // Many title-case cells in one sentence indicate a flattened multi-column table.
  if ((sentence.match(/(?:^|\s)\p{Lu}\p{Ll}+/gu) || []).length > 4) return false;
  // Runs of isolated glyphs signal extraction damage, not reliable theory.
  return !/(?:\p{L}\s+){3,}\p{L}(?:\s|$)/u.test(sentence);
}

export function separateHeadings(text) {
  const lines = text
    .replace(/Hình\s+\d+(?:[.,]\d+)*[^\n]*/gu, '\n\n')
    .replace(/\nLà\s+/gu, ' là ')
    .split('\n');
  return lines
    .map((line, index) => {
      const next = lines[index + 1] || '';
      // A short title followed by a new explicit assertion is not its subject.
      const heading =
        /^\p{Lu}/u.test(line) &&
        line.length < 100 &&
        !/[.!?;:]$/.test(line) &&
        !/\s(?:là|có|gồm|được|thì|và|của)\s/u.test(line) &&
        /^\p{Lu}/u.test(next) &&
        /\s(?:là|có|được)(?:\s|$)/u.test(next);
      return heading ? `\n\n${line}\n\n` : line;
    })
    .join('\n');
}

const foldTopic = (value) =>
  (value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();

const MAX_TOP_SECTIONS = 80;
const MAX_CHILD_SECTIONS = 40;

const CHAPTER_LINE_RE =
  /^(Chương|Phần|Chapter|Part)\s+([IVXLCDM]+|\d+|[A-Z])\b(?:\s*[:.|–-]\s*|\s+)(.{2,140})$/iu;
const LESSON_LINE_RE =
  /^(Bài(?:\s+giảng)?|Chủ\s+đề|Chuyên\s+đề|Unit|Lesson|Topic|Module|Lecture|Week|Section)\s+(\d+(?:\s*[-–,]\s*\d+)*)\b(?:\s*[:.|–-]\s*|\s+)(.{2,140})$/iu;
const QUESTION_LINE_RE =
  /^((?:Câu(?:\s+hỏi)?|Question|Problem|Exercise)\s+\d+|Q\d+)\s*[:.)-]?\s+(.{6,140})$/iu;
const DECIMAL_SUB_RE = /^(\d{1,2})\.(\d{1,2})(?:\.\d{1,2})?\b[.)]?\s+([\p{Lu}A-Z].{2,120})$/u;
const DECIMAL_TOP_RE = /^(\d{1,2})(?:[.)]|\s+)\s*([\p{Lu}A-Z][^\n]{2,110})$/u;
const SECTION_LINE_RE = /^(?:([IVX]+)[.)]|([A-Z])[.)]|(\d+)\s*\|\s*|(\d+)[.)])\s+(.{3,115})$/u;

const TOC_HEADER_RE =
  /^(?:MỤC\s+LỤC|BẢNG\s+MỤC\s+LỤC|TABLE\s+OF\s+CONTENTS|CONTENTS|BRIEF\s+CONTENTS)\s*$/iu;
const TOC_LEADER_LINE_RE =
  /(?:\.{3,}|…{2,}|(?:\s\.\s){3,}|\s[-–]\s\d{1,4}$|\s{4,}\d{1,4}$)\s*\d{0,4}\s*$/u;
const PROSE_VERB_RE =
  /\b(?:là\s+một|ta\s+có|giả\s+sử|suy\s+ra|chứng\s+minh|ví\s+dụ|is\s+a|is\s+the|are\s+the|was\s+a|were\s+the|which\s+is|that\s+can|we\s+have|for\s+example)\b/iu;

function isMostlyUppercase(str) {
  const letters = (str || '').match(/\p{L}/gu) || [];
  const caps = (str || '').match(/\p{Lu}/gu) || [];
  return letters.length >= 4 && caps.length / letters.length >= 0.72;
}

function isCleanHeadingPhrase(body, allCaps = false) {
  if (!body || body.length < 3) return false;
  if (allCaps) return body.split(/\s+/u).length <= 20;
  if (/[.!;]$/u.test(body)) return false;
  if (PROSE_VERB_RE.test(body)) return false;
  return body.split(/\s+/u).length <= 14;
}

function cleanHeadingBody(raw = '') {
  let text = raw
    .trim()
    // Strip dot leaders if any slipped through ("Introduction ...... 12")
    .replace(/(?:\.{2,}|…+)\s*\d{1,4}\s*$/u, '')
    // Strip trailing PDF watermark fragments like "V Ũ V" or trailing stray page numbers "3 2"
    .replace(/\s+(?:V\s*Ũ(?:\s*V(?:\s*Ă\s*N\s*D\s*Ự)?)?|\d+(?:\s+\d+)+)$/u, '')
    .replace(/[:.;,-]+$/u, '')
    .trim();
  const mergedCapsMatch = text.match(/^([\p{Lu}\d\s,()–-]{6,}?)\s+(\p{Lu}\p{Ll}.{15,})$/u);
  if (mergedCapsMatch) {
    text = mergedCapsMatch[1].trim();
  }
  return text;
}

function formatPrefixLabel(kindWord, num) {
  const cleanWord = kindWord.replace(/\s+/g, ' ').trim();
  const lower = foldTopic(cleanWord);
  const map = {
    chuong: 'Chương',
    phan: 'Phần',
    bai: 'Bài',
    'bai giang': 'Bài giảng',
    'chu de': 'Chủ đề',
    'chuyen de': 'Chuyên đề',
    chapter: 'Chapter',
    part: 'Part',
    unit: 'Unit',
    lesson: 'Lesson',
    topic: 'Topic',
    module: 'Module',
    lecture: 'Lecture',
    week: 'Week',
    section: 'Section',
  };
  const canonical =
    map[lower] || cleanWord.charAt(0).toUpperCase() + cleanWord.slice(1).toLowerCase();
  return `${canonical} ${String(num).replace(/\s+/g, '')}`;
}

function prepareNormalizedPageLines(pages = []) {
  const maxRawPage = Math.max(
    ...pages.map((p, idx) => Number(p?.pageNumber ?? p?.page ?? idx + 1) || idx + 1),
    pages.length,
    1,
  );

  return pages.map((page, pageIdx) => {
    const pageNumber = Number(page?.pageNumber ?? page?.page ?? pageIdx + 1) || pageIdx + 1;
    const rawLines = cleanDocumentText(page?.text || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // Detect Table of Contents (Mục lục / Contents) pages so they don't hijack real page numbers
    const hasTocBanner = rawLines.slice(0, 8).some((l) => TOC_HEADER_RE.test(l));
    const leaderLineCount = rawLines.filter((l) => TOC_LEADER_LINE_RE.test(l)).length;
    const chapterMentionsOnPage = rawLines.filter((l) =>
      /^(?:Chương|Phần|Chapter|Part)\s+(?:[IVXLCDM]+|\d+)\b/iu.test(l),
    ).length;
    const isEarlyOverviewToc =
      maxRawPage >= 8 &&
      pageNumber <= Math.min(8, Math.ceil(maxRawPage * 0.22)) &&
      chapterMentionsOnPage >= 3;
    const isTocPage = hasTocBanner || leaderLineCount >= 4 || isEarlyOverviewToc;

    // Split inline Lesson/Question headings glued onto the end of a Chapter/Banner line
    const expanded = rawLines
      .filter((l) => !TOC_LEADER_LINE_RE.test(l))
      .flatMap((raw) =>
        raw.split(
          /\s+(?=(?:Bài(?:\s+giảng)?|Chủ\s+đề|Chuyên\s+đề|Unit|Lesson|Topic|Module|Lecture|Week|Câu(?:\s+hỏi)?|Question|Problem|Exercise)\s+\d+\s*[:.)])/iu,
        ),
      )
      .map((l) => l.trim())
      .filter(Boolean);

    // Join wrapped 2-line ALL-CAPS Chapter/Lesson headings
    const merged = [];
    for (let i = 0; i < expanded.length; i++) {
      let cur = expanded[i];
      const next = expanded[i + 1];
      if (
        next &&
        (CHAPTER_LINE_RE.test(cur) || LESSON_LINE_RE.test(cur)) &&
        isMostlyUppercase(cur) &&
        isMostlyUppercase(next) &&
        next.length <= 52 &&
        !CHAPTER_LINE_RE.test(next) &&
        !LESSON_LINE_RE.test(next) &&
        !QUESTION_LINE_RE.test(next) &&
        !/^(?:[IVX]+[.)]|[A-Z][.)]|\d+[.)|])\s+/u.test(next)
      ) {
        cur = `${cur} ${next}`;
        i++;
      }
      merged.push(cur);
    }
    return { pageNumber, isTocPage, lines: merged };
  });
}

export function extractDocumentStructure(
  pages = [],
  explicitPageCount = null,
  { complete = false } = {},
) {
  // Scheduling needs a bounded menu; document inventories must count all headings.
  const maxTopSections = complete ? Infinity : MAX_TOP_SECTIONS;
  const maxChildSections = complete ? Infinity : MAX_CHILD_SECTIONS;
  if (!Array.isArray(pages) || !pages.length) {
    return { mode: 'none', modeLabel: null, sections: [] };
  }

  const normalizedPages = prepareNormalizedPageLines(pages);
  const maxPage = Math.max(
    Number(explicitPageCount) || 0,
    ...normalizedPages.map((p) => p.pageNumber),
    1,
  );

  // If EVERY page looked like TOC (e.g. a 1-page syllabus outline), don't skip them all
  const activePages = normalizedPages.some((p) => !p.isTocPage)
    ? normalizedPages.filter((p) => !p.isTocPage)
    : normalizedPages;

  const chapters = [];
  const lessons = [];
  const questions = [];
  const decimalParents = [];
  const decimalChildren = [];
  const sectionCandidates = [];
  const subHeadingFreq = new Map();

  let globalOrder = 0;
  const seenQuestions = new Set();

  for (const { pageNumber, lines } of activePages) {
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      if (
        !line ||
        line.length > 160 ||
        /[\uFFFD\uE000-\uF8FF]/u.test(line) ||
        TOC_HEADER_RE.test(line)
      ) {
        continue;
      }

      const chMatch = !/[=≈∝]/u.test(line) && line.match(CHAPTER_LINE_RE);
      if (chMatch) {
        const label = formatPrefixLabel(chMatch[1], chMatch[2]);
        const body = cleanHeadingBody(chMatch[3]);
        if (body.length >= 2) {
          chapters.push({
            order: ++globalOrder,
            level: 'chapter',
            label,
            shortTitle: body,
            title: `${label}. ${body}`,
            key: foldTopic(`${label} ${body}`),
            page: pageNumber,
            lineIdx,
          });
          continue;
        }
      }

      const lsMatch = !/[=≈∝]/u.test(line) && line.match(LESSON_LINE_RE);
      if (lsMatch) {
        const label = formatPrefixLabel(lsMatch[1], lsMatch[2]);
        const body = cleanHeadingBody(lsMatch[3]);
        if (body.length >= 2 && !/[?]$/u.test(body)) {
          lessons.push({
            order: ++globalOrder,
            level: 'lesson',
            label,
            shortTitle: body,
            title: `${label}. ${body}`,
            key: foldTopic(`${label} ${body}`),
            page: pageNumber,
            lineIdx,
          });
          continue;
        }
      }

      const qMatch = line.match(QUESTION_LINE_RE);
      if (qMatch) {
        const qLabel = qMatch[1].replace(/\s+/g, ' ').trim();
        const qBody = qMatch[2].trim().replace(/[.]+$/, '').trim();
        const qKey = foldTopic(qLabel);
        if (!seenQuestions.has(qKey)) {
          seenQuestions.add(qKey);
          questions.push({
            order: ++globalOrder,
            level: 'cau_hoi',
            label: qLabel,
            shortTitle: qBody,
            title: `${qLabel}: ${qBody}`,
            key: qKey,
            page: pageNumber,
            lineIdx,
          });
        }
        continue;
      }

      // Decimal sub-headings ("1.1 Background", "2.3 Breadth-First Search (BFS)")
      if (!/[=≈∝]/u.test(line)) {
        const decSub = line.match(DECIMAL_SUB_RE);
        if (decSub) {
          const majorNum = Number(decSub[1]);
          const minorNum = Number(decSub[2]);
          const body = cleanHeadingBody(decSub[3]);
          const allCaps = isMostlyUppercase(body);
          if (
            majorNum >= 1 &&
            majorNum <= 30 &&
            minorNum >= 1 &&
            minorNum <= 30 &&
            isCleanHeadingPhrase(body, allCaps)
          ) {
            decimalChildren.push({
              order: ++globalOrder,
              majorNum,
              minorNum,
              label: `${majorNum}.${minorNum}`,
              shortTitle: body,
              title: `${majorNum}.${minorNum} ${body}`,
              key: foldTopic(`${majorNum}.${minorNum} ${body}`),
              page: pageNumber,
              lineIdx,
            });
            continue;
          }
        }
      }

      // Standalone ALL-CAPS special appendix/part banners after chapters
      if (
        chapters.length >= 2 &&
        lineIdx <= 3 &&
        line.length >= 16 &&
        line.length <= 95 &&
        !/[=≈∝?:;]/u.test(line) &&
        !/^(?:BIÊN SOẠN|TÀI LIỆU|TRƯỜNG|GIÁO VIÊN|THẠC SĨ|TIẾN SĨ|HỌ VÀ TÊN|MỤC LỤC|REFERENCES|BIBLIOGRAPHY|APPENDIX)/iu.test(
          line,
        ) &&
        isMostlyUppercase(line) &&
        line.split(/\s+/u).length >= 4 &&
        !SECTION_LINE_RE.test(line)
      ) {
        const body = cleanHeadingBody(line);
        const key = foldTopic(body);
        if (body.length >= 14 && !chapters.some((c) => c.key.includes(key))) {
          chapters.push({
            order: ++globalOrder,
            level: 'chapter',
            label: 'Chuyên đề',
            shortTitle: body,
            title: `Chuyên đề. ${body}`,
            key,
            page: pageNumber,
            lineIdx,
          });
          continue;
        }
      }

      if (line.length > 125 || /[=≈∝]/u.test(line) || /^[a-z][.)]\s+/u.test(line)) {
        continue;
      }

      // Potential top-level decimal parents ("1 Introduction" or "1. Introduction")
      const decTop = line.match(DECIMAL_TOP_RE);
      if (decTop) {
        const majorNum = Number(decTop[1]);
        const body = cleanHeadingBody(decTop[2]);
        const allCaps = isMostlyUppercase(body);
        if (
          majorNum >= 1 &&
          majorNum <= 30 &&
          isCleanHeadingPhrase(body, allCaps) &&
          !/^\d/u.test(body)
        ) {
          decimalParents.push({
            order: ++globalOrder,
            majorNum,
            label: `${majorNum}`,
            shortTitle: body,
            title: `${majorNum}. ${body}`,
            key: foldTopic(`${majorNum} ${body}`),
            page: pageNumber,
            lineIdx,
          });
        }
      }

      const secMatch = line.match(SECTION_LINE_RE);
      if (secMatch) {
        const isRomanOrAlpha = Boolean(secMatch[1] || secMatch[2] || secMatch[3]);
        const body = cleanHeadingBody(secMatch[5]);
        const allCaps = isMostlyUppercase(body);
        if (!isCleanHeadingPhrase(body, allCaps)) continue;
        if (!isRomanOrAlpha && !allCaps && /[?]$/u.test(body)) continue;
        const key = foldTopic(body);
        if (!key || key.length < 4) continue;
        if (!isRomanOrAlpha && !allCaps) {
          subHeadingFreq.set(key, (subHeadingFreq.get(key) || 0) + 1);
        }
        sectionCandidates.push({
          order: ++globalOrder,
          level: 'section',
          label: secMatch[1] || secMatch[2] || secMatch[3] || secMatch[4] || '',
          shortTitle: body,
          title: body,
          key,
          isMajor: isRomanOrAlpha,
          isAllCaps: allCaps,
          page: pageNumber,
          lineIdx,
        });
      }
    }
  }

  const computeEndPage = (current, next, ceilingPage) => {
    if (!next) return Math.max(current.page, ceilingPage);
    if (next.page > current.page && next.lineIdx <= 4) {
      return Math.max(current.page, next.page - 1);
    }
    return Math.max(current.page, Math.min(ceilingPage, next.page));
  };

  // Dedup chapters
  const uniqueChapters = [];
  const seenChapterKeys = new Set();
  for (const ch of chapters) {
    if (seenChapterKeys.has(ch.key)) continue;
    seenChapterKeys.add(ch.key);
    uniqueChapters.push(ch);
  }

  // Case 1: Hierarchical Chapter-based Textbook / Handbook (Vietnamese or English)
  if (
    uniqueChapters.length >= 2 ||
    (uniqueChapters.length === 1 && (complete || lessons.length >= 2))
  ) {
    const structuredChapters = uniqueChapters.slice(0, maxTopSections).map((ch, idx, arr) => {
      const nextCh = arr[idx + 1] || null;
      const trang_bat_dau = ch.page;
      const trang_ket_thuc = computeEndPage(ch, nextCh, maxPage);
      const rawChildren = lessons.filter(
        (ls) => ls.order > ch.order && (!nextCh || ls.order < nextCh.order),
      );
      const uniqueChildren = [];
      const seenChildKeys = new Set();
      for (const child of rawChildren) {
        if (seenChildKeys.has(child.key)) continue;
        seenChildKeys.add(child.key);
        uniqueChildren.push(child);
      }
      const children = uniqueChildren.slice(0, maxChildSections).map((ls, cIdx, cArr) => ({
        id: `ch-${idx + 1}-ls-${cIdx + 1}`,
        level: 'lesson',
        label: ls.label,
        title: ls.title,
        shortTitle: ls.shortTitle,
        trang_bat_dau: ls.page,
        trang_ket_thuc: computeEndPage(ls, cArr[cIdx + 1] || null, trang_ket_thuc),
      }));
      return {
        id: `ch-${idx + 1}`,
        level: 'chapter',
        label: ch.label,
        title: ch.title,
        shortTitle: ch.shortTitle,
        trang_bat_dau,
        trang_ket_thuc,
        children,
      };
    });

    return {
      mode: 'chapters',
      modeLabel: 'Phân bố theo chương',
      sections: structuredChapters,
    };
  }

  // Case 2: Academic Decimal Hierarchy ("1 Introduction" -> "1.1 ...", "2 Methods" -> "2.1 ...")
  const distinctDecimalMajors = new Set(decimalChildren.map((c) => c.majorNum));
  if (decimalChildren.length >= 3 && distinctDecimalMajors.size >= 2) {
    const parentsByMajor = new Map();
    for (const p of decimalParents) {
      if (!distinctDecimalMajors.has(p.majorNum)) continue;
      const firstChild = decimalChildren.find((c) => c.majorNum === p.majorNum);
      if (firstChild && p.order < firstChild.order && !parentsByMajor.has(p.majorNum)) {
        parentsByMajor.set(p.majorNum, p);
      }
    }
    const orderedMajors = [...distinctDecimalMajors].sort((a, b) => a - b);
    const decSections = orderedMajors.slice(0, maxTopSections).map((majorNum, idx, arr) => {
      const kids = decimalChildren.filter((c) => c.majorNum === majorNum);
      const parent = parentsByMajor.get(majorNum);
      const nextMajor = arr[idx + 1];
      const nextAnchor = nextMajor
        ? parentsByMajor.get(nextMajor) || decimalChildren.find((c) => c.majorNum === nextMajor)
        : null;
      const startItem = parent || kids[0];
      const trang_bat_dau = startItem.page;
      const trang_ket_thuc = computeEndPage(startItem, nextAnchor, maxPage);
      const children = kids.slice(0, maxChildSections).map((k, cIdx, cArr) => ({
        id: `dec-${majorNum}-${cIdx + 1}`,
        level: 'lesson',
        label: k.label,
        title: k.title,
        shortTitle: k.shortTitle,
        trang_bat_dau: k.page,
        trang_ket_thuc: computeEndPage(k, cArr[cIdx + 1] || null, trang_ket_thuc),
      }));
      return {
        id: `dec-${majorNum}`,
        level: 'chapter',
        label: `Mục ${majorNum}`,
        title: parent ? parent.title : `Phần ${majorNum}`,
        shortTitle: parent ? parent.shortTitle : `Phần ${majorNum}`,
        trang_bat_dau,
        trang_ket_thuc,
        children,
      };
    });

    return {
      mode: 'chapters',
      modeLabel: 'Phân bố theo mục lớn & mục con',
      sections: decSections,
    };
  }

  // Case 3: Lesson / Lecture / Module / Topic-based document
  if (lessons.length >= 2 || (complete && lessons.length === 1)) {
    const uniqueLessons = [];
    const seen = new Set();
    for (const ls of lessons) {
      if (seen.has(ls.key)) continue;
      seen.add(ls.key);
      uniqueLessons.push(ls);
    }
    return {
      mode: 'lessons',
      modeLabel: 'Phân bố theo bài / chủ đề',
      sections: uniqueLessons.slice(0, maxTopSections).map((ls, idx, arr) => ({
        id: `ls-${idx + 1}`,
        level: 'lesson',
        label: ls.label,
        title: ls.title,
        shortTitle: ls.shortTitle,
        trang_bat_dau: ls.page,
        trang_ket_thuc: computeEndPage(ls, arr[idx + 1] || null, maxPage),
        children: [],
      })),
    };
  }

  // Case 4: Study-Guide Q&A / Problem Set (Vietnamese or English)
  if (questions.length >= 2 && questions[0].page <= Math.max(2, Math.ceil(maxPage * 0.35))) {
    return {
      mode: 'questions',
      modeLabel: 'Phân bố theo câu hỏi / bài tập',
      sections: questions.slice(0, maxTopSections).map((q, idx, arr) => ({
        id: `q-${idx + 1}`,
        level: 'cau_hoi',
        label: q.label,
        title: q.title,
        shortTitle: q.shortTitle,
        trang_bat_dau: q.page,
        trang_ket_thuc: computeEndPage(q, arr[idx + 1] || null, maxPage),
        children: [],
      })),
    };
  }

  // Case 5: Numbered / Roman / Letter Major Sections
  const majorOrCapsCount = sectionCandidates.filter((s) => s.isMajor || s.isAllCaps).length;
  const filteredSections = [];
  const seenSec = new Set();
  for (const sec of sectionCandidates) {
    if (seenSec.has(sec.key)) continue;
    if (majorOrCapsCount >= 3 && !sec.isMajor && !sec.isAllCaps) continue;
    if (!sec.isMajor && !sec.isAllCaps) {
      const wordCount = sec.key.split(' ').length;
      if ((subHeadingFreq.get(sec.key) || 0) >= 2 || wordCount < 3 || /,/.test(sec.title)) {
        continue;
      }
    }
    seenSec.add(sec.key);
    filteredSections.push(sec);
    if (filteredSections.length >= maxTopSections) break;
  }

  if (filteredSections.length >= 2) {
    return {
      mode: 'sections',
      modeLabel: 'Phân bố theo chuyên mục',
      sections: filteredSections.map((sec, idx, arr) => ({
        id: `sec-${idx + 1}`,
        level: 'section',
        label: sec.label ? `Mục ${sec.label}` : '',
        title: sec.title,
        shortTitle: sec.shortTitle,
        trang_bat_dau: sec.page,
        trang_ket_thuc: computeEndPage(sec, arr[idx + 1] || null, maxPage),
        children: [],
      })),
    };
  }

  // Case 6A: Slide Deck / Unnumbered Page-Top Headings (PowerPoint/Beamer exports & short notes)
  const slideGroups = [];
  for (const { pageNumber, lines } of activePages) {
    const topLine = lines.find(
      (l) =>
        l.length >= 4 &&
        l.length <= 85 &&
        !/^(?:biên soạn|tác giả|author|date|slide\s*\d+|trang\s*\d+|page\s*\d+)/iu.test(l),
    );
    if (!topLine) continue;
    const cleaned = cleanHeadingBody(topLine.replace(/\s*\((?:cont\.?|tiếp)\)\s*$/iu, ''));
    const allCaps = isMostlyUppercase(cleaned);
    if (
      /^[\p{Lu}A-Z]/u.test(cleaned) &&
      !/[=≈∝.?]$/u.test(cleaned) &&
      isCleanHeadingPhrase(cleaned, allCaps) &&
      cleaned.split(/\s+/u).length <= 10
    ) {
      const key = foldTopic(cleaned);
      const prev = slideGroups[slideGroups.length - 1];
      if (prev && prev.key === key) {
        prev.trang_ket_thuc = pageNumber;
      } else if (!slideGroups.some((g) => g.key === key)) {
        slideGroups.push({
          key,
          title: cleaned,
          trang_bat_dau: pageNumber,
          trang_ket_thuc: pageNumber,
        });
      }
    }
  }

  if (
    slideGroups.length >= 2 &&
    slideGroups.length <= maxTopSections &&
    slideGroups.length >= Math.min(3, activePages.length)
  ) {
    return {
      mode: 'lessons',
      modeLabel: 'Phân bố theo tiêu đề trang / slide',
      sections: slideGroups.map((g, idx, arr) => ({
        id: `sl-${idx + 1}`,
        level: 'lesson',
        label: `Phần ${idx + 1}`,
        title: g.title,
        shortTitle: g.title,
        trang_bat_dau: g.trang_bat_dau,
        trang_ket_thuc: arr[idx + 1]
          ? Math.max(g.trang_ket_thuc, arr[idx + 1].trang_bat_dau - 1)
          : maxPage,
        children: [],
      })),
    };
  }

  // Case 6B: Long unstructured PDF (>= 12 pages without headings) -> auto page blocks
  if (maxPage >= 12) {
    const blockSize = maxPage > 120 ? 20 : 10;
    const blocks = [];
    for (let start = 1, idx = 1; start <= maxPage; start += blockSize, idx++) {
      const end = Math.min(maxPage, start + blockSize - 1);
      blocks.push({
        id: `pg-${idx}`,
        level: 'lesson',
        label: `Phần ${idx}`,
        title: `Phần ${idx} (Trang ${start}–${end})`,
        shortTitle: `Trang ${start}–${end}`,
        trang_bat_dau: start,
        trang_ket_thuc: end,
        children: [],
      });
    }
    return {
      mode: 'lessons',
      modeLabel: 'Chia nhanh theo cụm trang',
      sections: blocks,
    };
  }

  if (filteredSections.length === 1) {
    const sec = filteredSections[0];
    return {
      mode: 'sections',
      modeLabel: 'Phân bố theo chuyên mục',
      sections: [
        {
          id: 'sec-1',
          level: 'section',
          label: sec.label ? `Mục ${sec.label}` : '',
          title: sec.title,
          shortTitle: sec.shortTitle,
          trang_bat_dau: sec.page,
          trang_ket_thuc: maxPage,
          children: [],
        },
      ],
    };
  }

  return { mode: 'none', modeLabel: null, sections: [] };
}

export function extractDocumentTopics(pages = []) {
  const structure = extractDocumentStructure(pages);
  if (!structure.sections.length) return [];
  if (
    structure.mode === 'chapters' &&
    structure.sections.length === 1 &&
    structure.sections[0].children?.length
  ) {
    return structure.sections[0].children.map((c) => c.title).slice(0, MAX_TOP_SECTIONS);
  }
  return structure.sections.map((s) => s.title).slice(0, MAX_TOP_SECTIONS);
}
