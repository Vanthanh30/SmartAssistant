import { createHash } from 'node:crypto';
import { normalizeConceptText } from './queryTerms.js';
import { sourceFor } from './presentation.js';
import { isComparisonQuestion } from './comparisonAnswer.js';
import { cleanDocumentText } from './documentAnswer.js';
import { MAX_TABLE_ROW_IMAGES } from './tableAnswer.js';

const numberWords = new Map(
  Object.entries({
    khong: '0',
    mot: '1',
    hai: '2',
    ba: '3',
    bon: '4',
    tu: '4',
    nam: '5',
    sau: '6',
    bay: '7',
    tam: '8',
    chin: '9',
    muoi: '10',
    zero: '0',
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    nine: '9',
    ten: '10',
  }),
);
const folded = (value) =>
  normalizeConceptText(cleanDocumentText(value)).replace(
    /\b(bac|degree|level|grade|order|type|loai|thu|chapter|section|muc|cap|hang|row|column|cot|so|bang|tables?)\s+(khong|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi|zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/gu,
    (_, identifier, word) => identifier + ' ' + numberWords.get(word),
  );
const requestWords = new Set(
  (
    'bang table tables cua cac nhung voi trong tren trang tai lieu the nao ' +
    'hay cho toi minh ve la gi giai thich trinh bay doc phan tich xem chi ra noi dung nay do ' +
    'please explain describe read show me give tell about of the a an and in on from for this that'
  ).split(' '),
);
const tokens = (value) => [...new Set(folded(value).match(/[\p{L}\p{N}]+/gu) || [])];
const tableRequest = (question) => /\b(?:bang|tables?)\b/u.test(normalizeConceptText(question));
const label = (value, peers = []) => {
  const caption = value.trim().replace(/\s+\d+\s+\d+$/u, '');
  // A row caption can absorb neighboring equation glyphs during extraction.
  // Only shorten a proven mixed caption/equation to a unique peer-row prefix;
  // letter case alone never makes a model name or identifier disposable.
  if (!/[\p{L}\p{N}]\s*[+=^]\s*[\p{L}\p{N}]/u.test(caption) || peers.length < 2) return caption;
  const words = caption.split(/\s+/u);
  for (let count = Math.min(3, words.length); count < words.length; count++) {
    const prefix = words.slice(0, count).join(' ');
    if (peers.filter((peer) => folded(peer).startsWith(folded(prefix))).length !== 1) continue;
    // Retain the value after a qualifier split across a fraction, such as
    // "Bậc 1/Bậc 1", instead of ending its geometry anchor at "1/Bậc".
    while (count < words.length && /^\d+$/u.test(words[count])) count++;
    return words.slice(0, count).join(' ');
  }
  return caption;
};

function qualifiers(value) {
  const result = new Map();
  const lexical = /[\p{L}][\p{L}\p{N}]*|\d+(?:[.,]\d+)*/gu;
  const original = cleanDocumentText(value).match(lexical) || [];
  const words = folded(value).match(lexical) || [];
  for (const [index, word] of words.entries()) {
    const numeric = /^\d+(?:[.,]\d+)*$/u.test(word);
    const identifier =
      /^\p{Lu}$/u.test(original[index] || '') || (/\p{L}/u.test(word) && /\d/u.test(word));
    const head = words[index - 1];
    if (
      (!numeric && !identifier) ||
      !head ||
      !/^\p{L}{2,}$/u.test(head) ||
      (requestWords.has(head) && !/^(?:bang|tables?)$/u.test(head))
    )
      continue;
    const role = head === 'tables' ? 'table' : head;
    if (!result.has(role)) result.set(role, []);
    result.get(role).push(word);
  }
  return result;
}

function pageLines(source) {
  const lines = [...source.noi_dung.matchAll(/[^\r\n]+/gu)]
    .map((match) => ({
      text: match[0].trim(),
      start: match.index,
      end: match.index + match[0].length,
    }))
    .filter((line) => line.text);
  return lines
    .map((line) => {
      const pages = source.pageMap?.filter(
        (page) =>
          page.start < source.sourceStart + line.end && page.end > source.sourceStart + line.start,
      );
      return {
        ...line,
        page:
          pages?.length === 1
            ? pages[0].page
            : source.trang_bat_dau === source.trang_ket_thuc
              ? source.trang_bat_dau
              : null,
      };
    })
    .filter((line) => line.page);
}

function isTableHeading(line) {
  return (
    line.text.length <= 220 &&
    /\b(?:bang|tables?)\b/u.test(folded(line.text)) &&
    !/[|=?!;]/u.test(line.text) &&
    !/[.]$/u.test(line.text) &&
    !/\b(?:see|following|below|above|xem|duoi day)\b/u.test(folded(line.text))
  );
}

function boundary(line) {
  return /^(?:(?:[IVXLCDM]+|\d+(?:\.\d+)*)[.)]\s|(?:chuong|bai|section|chapter|luu y|notes?)\b)/iu.test(
    folded(line.text),
  );
}

// Repeated row nouns identify peer captions; equations may share their text
// line, so retain the same proven caption cleanup used for a single row.
function tableRowAnchors(lines) {
  const groups = new Map();
  for (const { text } of lines) {
    if (text.length > 160 || /[.!?;]/u.test(text)) continue;
    const noun = normalizeConceptText(text).match(/^\p{L}{2,}(?=\s)/u)?.[0];
    if (!noun) continue;
    if (!groups.has(noun)) groups.set(noun, []);
    groups.get(noun).push(text);
  }
  const candidates = [...groups.values()]
    .filter((peers) => peers.length >= 2 && peers.length <= 24)
    .map((peers) => peers.map((text) => label(text, peers)))
    .filter(
      (labels) =>
        labels.every((text) => (text.match(/\p{L}+/gu) || []).length >= 2) &&
        new Set(labels.map(normalizeConceptText)).size === labels.length,
    );
  // Competing row structures are ambiguous; keep the exact-content path.
  return candidates.length === 1 ? candidates[0] : [];
}

function separateTableRows(source, scope, located, rowAnchors) {
  if (rowAnchors.length < 2 || rowAnchors.length > MAX_TABLE_ROW_IMAGES) return null;
  const peers = scope.map((line) => line.text);
  const rows = rowAnchors.map((anchor) =>
    scope.filter((line) => label(line.text, peers) === anchor),
  );
  if (rows.some((matches) => matches.length !== 1)) return null;
  const lines = rows.map((matches) => matches[0]);
  if (lines.some((line, index) => index && line.start <= lines[index - 1].start)) return null;
  const result = lines.map((line, index) => {
    const end = lines[index + 1]?.start ?? located.end;
    const anchor = source.noi_dung.slice(line.start, end).trim();
    const row = sourceFor(anchor, [source]);
    if (
      !row ||
      row.offsetBasis !== 'raw' ||
      row.trang_bat_dau !== located.trang_bat_dau ||
      row.trang_ket_thuc !== located.trang_ket_thuc
    )
      return null;
    return {
      ...row,
      tableFocus: {
        ...located.tableFocus,
        subjectAnchor: rowAnchors[index],
        ...(index ? { previousAnchor: rowAnchors[index - 1] } : {}),
        ...(index < lines.length - 1 ? { nextAnchor: rowAnchors[index + 1] } : {}),
      },
    };
  });
  return result.every(Boolean) ? result : null;
}

// A factual table request must read the requested table or row, even when its
// cells are raster images and only the caption/row labels have a text layer.
// Keep raw anchors for citations and geometry; normalized text only ranks them.
function factualTablePlan(sources, question) {
  if (!tableRequest(question)) return null;
  const identifiers = qualifiers(question);
  const identityTerms = new Set([...identifiers.values()].flat());
  const terms = tokens(question).filter(
    (term) => !requestWords.has(term) || identityTerms.has(term),
  );
  if (!terms.length) return null;
  const numbers = terms.filter((term) => /^\d+$/u.test(term));
  const candidates = [];
  for (const source of sources) {
    if (!source.layoutWarnings?.includes('table-structure-uncertain')) continue;
    const lines = pageLines(source);
    for (const [index, heading] of lines.entries()) {
      if (!isTableHeading(heading)) continue;
      const following = lines.slice(index + 1);
      const end = following.find(
        (line) => line.page !== heading.page || isTableHeading(line) || boundary(line),
      );
      const scope = following.filter(
        (line) => line.page === heading.page && (!end || line.start < end.start),
      );
      const headingTerms = new Set(tokens(heading.text));
      const missing = terms.filter((term) => !headingTerms.has(term));
      const focused = missing.length
        ? scope.filter((line) => {
            if (line.text.length > 160 || /[=.!?;]/u.test(line.text)) return false;
            const words = new Set(tokens(line.text));
            return missing.every((term) => words.has(term));
          })
        : [heading];
      for (const subject of focused) {
        const words = new Set([...headingTerms, ...tokens(subject.text)]);
        if (numbers.some((number) => !words.has(number))) continue;
        // "sensor 3" is a different qualifier from "table 3". A number or
        // letter elsewhere in the caption cannot stand in for the named item.
        const foundIdentifiers = qualifiers(
          heading.text + (subject === heading ? '' : '\n' + subject.text),
        );
        if (
          [...identifiers].some(
            ([kind, values]) =>
              JSON.stringify(foundIdentifiers.get(kind)) !== JSON.stringify(values),
          )
        )
          continue;
        const matched = terms.filter((term) => words.has(term)).length;
        if (matched !== terms.length) continue;
        // Keep caption word boundaries here. Prose cleanup may join a short
        // model identifier to its noun ("Sensor A"), which must not hide peers.
        const firstWord = normalizeConceptText(label(subject.text)).match(/^[\p{L}\p{N}]+/u)?.[0];
        const peers = scope.filter(
          (line) =>
            line.text.length <= 160 &&
            !/[=.!?;]/u.test(line.text) &&
            normalizeConceptText(line.text).startsWith(firstWord + ' '),
        );
        const nextSubject =
          subject !== heading ? peers.find((line) => line.start > subject.start) : null;
        const previousSubject =
          subject !== heading ? peers.filter((line) => line.start < subject.start).at(-1) : null;
        const pageEnd =
          source.pageMap?.find((page) => page.page === heading.page)?.end - source.sourceStart;
        const finish =
          nextSubject?.start ??
          end?.start ??
          (Number.isFinite(pageEnd) ? pageEnd : source.noi_dung.length);
        const anchor = source.noi_dung.slice(subject.start, finish).trim();
        const located = sourceFor(anchor, [source]);
        if (
          !located ||
          located.offsetBasis !== 'raw' ||
          located.trang_bat_dau !== heading.page ||
          located.trang_ket_thuc !== heading.page ||
          anchor.length < 8 ||
          anchor.length > 6000
        )
          continue;
        const labels = peers.map((line) => line.text);
        const rowAnchors = subject === heading ? tableRowAnchors(scope) : [];
        const tableFocus = {
          tableAnchor: heading.text,
          subjectAnchor: label(subject.text, labels),
          ...(rowAnchors.length ? { rowAnchors } : {}),
          ...(previousSubject ? { previousAnchor: label(previousSubject.text, labels) } : {}),
          ...(nextSubject ? { nextAnchor: label(nextSubject.text, labels) } : {}),
        };
        const locatedTable = { ...located, tableFocus };
        candidates.push({
          source,
          located: locatedTable,
          rowSources: separateTableRows(source, scope, locatedTable, rowAnchors),
          score: matched / terms.length,
          specificity: missing.length,
          length: anchor.length,
        });
      }
    }
  }
  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.specificity - a.specificity ||
      a.length - b.length ||
      a.located.trang_bat_dau - b.located.trang_bat_dau,
  );
  return tablePlan(candidates[0]);
}

function tablePlan(selected) {
  if (!selected) return null;
  const blockFor = (source) => ({
    id: createHash('sha256').update(JSON.stringify(source)).digest('hex').slice(0, 24),
    type: 'formula_image',
    mediaKind: 'table',
    text: '',
    source,
  });
  const blocks = (selected.rowSources || [selected.located]).map(blockFor);
  return {
    blocks,
    sources: [selected.source],
    trang_thai: 'answered',
    candidates: blocks,
    kind: 'table',
    ...(selected.rowSources ? { fallbackBlocks: [blockFor(selected.located)] } : {}),
  };
}

// Keep a comparison tied to a relevant table region, rather than letting a
// formula elsewhere in the same retrieved chunk choose the answering path.
export function sourceTablePlan(sources, question) {
  const query = normalizeConceptText(question);
  if (!isComparisonQuestion(question)) return factualTablePlan(sources, question);
  const stop = new Set(
    'so sanh phan biet khac nhau gi cua cac nhung voi trong tren trang tai lieu the nao hay cho toi minh vat'.split(
      ' ',
    ),
  );
  const terms = [...new Set(query.match(/[\p{L}\p{N}]+/gu) || [])].filter(
    (t) => t.length >= 3 && !stop.has(t),
  );
  if (terms.length < 2) return null;
  const candidates = [];
  for (const source of sources) {
    if (!source.layoutWarnings?.includes('table-structure-uncertain')) continue;
    const headings = [...source.noi_dung.matchAll(/^(?:[IVXLCDM ]+|\d+)[.)]\s+[^\n]+/gmu)];
    for (let i = 0; i < headings.length; i++) {
      const start = headings[i].index,
        end = headings[i + 1]?.index || source.noi_dung.length;
      const anchor = source.noi_dung.slice(start, end).trim();
      if (anchor.length < 80 || anchor.length > 2500) continue;
      const text = normalizeConceptText(anchor);
      const matched = terms.filter((t) =>
        new RegExp(`(?:^|[^\\p{L}])${t}(?:$|[^\\p{L}])`, 'u').test(text),
      );
      if (matched.length < 2 || matched.length / terms.length < 0.65) continue;
      const located = sourceFor(anchor, [source]);
      if (
        !located ||
        located.offsetBasis !== 'raw' ||
        located.trang_bat_dau !== located.trang_ket_thuc
      )
        continue;
      candidates.push({ source, located, score: matched.length / terms.length });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.located.trang_bat_dau - b.located.trang_bat_dau);
  return tablePlan(candidates[0]);
}
