import { extractDocumentStructure } from '../../helpers/sourceText.js';
import { cleanDocumentText } from '../conversations/documentAnswer.js';

const compact = (value) => value.normalize('NFC').replace(/\s/gu, '');
const headingKey = (value) => compact(cleanDocumentText(value)).toLocaleLowerCase('vi');

function headingQuote(source, entry) {
  let content = source.noi_dung;
  if (source.pageMap?.length && Number.isFinite(source.sourceStart)) {
    const page = source.pageMap.find((p) => p.page === entry.trang_bat_dau);
    if (!page) return null;
    content = content.slice(
      Math.max(0, page.start - source.sourceStart),
      Math.min(content.length, page.end - source.sourceStart),
    );
  }
  const target = headingKey(entry.shortTitle || entry.title);
  if (target.length < 4) return null;
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (let width = 1; width <= 4 && i + width <= lines.length; width++) {
      const quote = lines
        .slice(i, i + width)
        .join('\n')
        .trim();
      if (quote && headingKey(quote).includes(target) && compact(quote).length >= 8) return quote;
    }
  }
  return null;
}
export function sourcePages(sources) {
  const pages = new Map();
  for (const source of sources) {
    if (source.pageMap?.length && Number.isFinite(source.sourceStart)) {
      for (const p of source.pageMap) {
        const start = Math.max(0, p.start - source.sourceStart);
        const end = Math.min(source.noi_dung.length, p.end - source.sourceStart);
        if (end <= start) continue;
        pages.set(p.page, (pages.get(p.page) || '') + '\n' + source.noi_dung.slice(start, end));
      }
    } else
      pages.set(
        source.trang_bat_dau,
        (pages.get(source.trang_bat_dau) || '') + '\n' + source.noi_dung,
      );
  }
  return [...pages].sort((a, b) => a[0] - b[0]).map(([pageNumber, text]) => ({ pageNumber, text }));
}

function documentInventory(sources, { so_trang, pageCounts = {} } = {}) {
  const groups = Map.groupBy(sources, (s) => s.ma_tai_lieu);
  const result = [];
  for (const group of groups.values()) {
    const pages = sourcePages(group);
    const expectedPages = pageCounts[group[0].ma_tai_lieu] || (groups.size === 1 ? so_trang : null);
    // Current chunks are canonical, including for newly uploaded PDFs. Stored
    // extraction metadata must never hide chapters present in current content.
    const structure = extractDocumentStructure(pages, expectedPages, { complete: true });
    const entries = structure.sections.flatMap((section) => [
      { ...section, child: false, parentId: section.id },
      ...(section.children || []).map((child) => ({ ...child, child: true, parentId: section.id })),
    ]);
    const verified = [];
    for (const entry of entries) {
      for (const source of group) {
        if (
          source.trang_bat_dau > entry.trang_bat_dau ||
          source.trang_ket_thuc < entry.trang_bat_dau
        )
          continue;
        const quote = headingQuote(source, entry);
        if (!quote) continue;
        verified.push({
          ...entry,
          ma_tai_lieu: source.ma_tai_lieu,
          ten_tai_lieu: source.ten_tai_lieu,
          evidence: { ma_doan_tai_lieu: source.ma_doan_tai_lieu, quote },
        });
        break;
      }
    }
    result.push({
      ma_tai_lieu: group[0].ma_tai_lieu,
      ten_tai_lieu: group[0].ten_tai_lieu,
      entries: verified,
      incomplete:
        verified.length !== entries.length ||
        (expectedPages && pages.filter((p) => p.text.trim()).length < expectedPages),
    });
  }
  return result;
}

// Titles must occur in the authorized raw chunks. Never infer table relationships.
export function documentOutlineEntries(sources, options = {}) {
  return documentInventory(sources, options).flatMap((group) => group.entries);
}

const unitNames = {
  count_parts: 'phần chính',
  count_chapters: 'chương',
  count_lessons: 'bài học',
  count_topics: 'chủ đề / chuyên đề',
  count_sections: 'mục chính',
};
function selectedEntries(entries, request) {
  if (request === 'count_chapters')
    return entries.filter((e) => /^(?:Chương|Chapter)\s/iu.test(e.label));
  if (request === 'count_lessons')
    return entries.filter((e) => /^(?:Bài|Lesson|Unit|Lecture|Week)\s/iu.test(e.label));
  if (request === 'count_topics')
    return entries.filter((e) => /^(?:Chủ đề|Chuyên đề|Topic|Module)(?:\s|$)/iu.test(e.label));
  if (request === 'count_parts') {
    // Handbooks can have Parts above Chapters. Do not add their nested chapters
    // to the number of Parts merely because the scheduling outline is flat.
    const parts = entries.filter((e) => /^(?:Phần|Part)\s/iu.test(e.label));
    if (parts.length) return parts;
  }
  return entries.filter((e) => !e.child);
}

export function documentOverview(sources, options = {}) {
  const groups = documentInventory(sources, options);
  const counting = Object.hasOwn(unitNames, options.structureRequest);
  const lines = [],
    evidence = [],
    cited = new Set();
  let incomplete = false;
  const listedSections = [];
  for (const inventory of groups) {
    const group = inventory.entries;
    if (groups.length > 1) lines.push(`Tài liệu: ${inventory.ten_tai_lieu}`);
    const selected = counting ? selectedEntries(group, options.structureRequest) : group;
    if (!selected.length) {
      incomplete = true;
      lines.push(
        'Chưa nhận diện đủ tiêu đề để xác định cấu trúc được hỏi. Điều này không có nghĩa tài liệu không có các phần đó.',
        '',
      );
      continue;
    }
    if (counting) {
      lines.push(
        `Nhận diện được **${selected.length} ${unitNames[options.structureRequest]}** trong phạm vi tài liệu đang chọn.`,
        '',
      );
      if (inventory.incomplete) {
        incomplete = true;
        lines.push(
          'Một số trang hoặc tiêu đề chưa đọc được đầy đủ; số lượng trên chưa thể coi là tổng số của tài liệu.',
          '',
        );
      }
    }
    const parents = new Set(group.filter((entry) => !entry.child).map((entry) => entry.parentId));
    for (const [index, entry] of selected.entries()) {
      // Bound display length only, after counting the full inventory.
      if (index < 160) {
        listedSections.push({ ma_tai_lieu: entry.ma_tai_lieu, title: entry.title });
        lines.push(
          `${!counting && entry.child && parents.has(entry.parentId) ? '  -' : '-'} ${entry.title} (trang ${entry.trang_bat_dau})`,
        );
      }
      evidence.push(entry.evidence);
      cited.add(entry.evidence.ma_doan_tai_lieu);
    }
    if (selected.length > 160)
      lines.push(
        `Còn ${selected.length - 160} mục đã được tính, chưa hiển thị trong danh sách trên.`,
      );
    lines.push('');
  }
  if (!evidence.length && !counting) return null;
  return {
    trang_thai: incomplete ? 'insufficient_context' : 'answered',
    ket_qua_kiem_chung: incomplete ? 'chưa đủ dữ liệu' : 'đạt',
    model: 'document-outline',
    summaryKind: counting ? 'structure_count' : 'outline',
    listedSections,
    noi_dung_tra_loi:
      (counting ? '' : 'Các mục nhận diện được trong tài liệu:\n\n') +
      (lines.join('\n').trim() || 'Chưa có văn bản để xác định số phần trong tài liệu.'),
    evidence,
    sources: sources.filter((s) => cited.has(s.ma_doan_tai_lieu)),
  };
}
