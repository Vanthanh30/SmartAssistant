// Local extractive ranking. No external provider calls or fabricated summaries.
const accents = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹ';
const A = accents + accents.toUpperCase();
const V = 'aeiouyăâêôơưAEIOUYĂÂÊÔƠƯ' + A;
const fold = (text) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
const stop = new Set(
  'la gi cua cac nhung mot nhieu trong tren ve cho toi hay ban the nao tai sao va voi duoc'.split(
    ' ',
  ),
);
const VNI_DIACRITIC_MAP = {
  '\u00F9': '\u0301',
  '\u00D9': '\u0301', // sắc
  '\u00F8': '\u0300',
  '\u00D8': '\u0300', // huyền
  '\u00FB': '\u0309',
  '\u00DB': '\u0309', // hỏi
  '\u00F5': '\u0303',
  '\u00D5': '\u0303', // ngã
  '\u00EF': '\u0323',
  '\u00CF': '\u0323', // nặng
  '\u00E2': '\u0302',
  '\u00C2': '\u0302', // ^
  '\u00E1': '\u0302\u0301',
  '\u00C1': '\u0302\u0301', // ấ
  '\u00E0': '\u0302\u0300',
  '\u00C0': '\u0302\u0300', // ầ
  '\u00E5': '\u0302\u0309',
  '\u00C5': '\u0302\u0309', // ẩ
  '\u00E3': '\u0302\u0303',
  '\u00C3': '\u0302\u0303', // ẫ
  '\u00E4': '\u0302\u0323',
  '\u00C4': '\u0302\u0323', // ậ
  '\u00EA': '\u0306',
  '\u00CA': '\u0306', // ă
  '\u00E9': '\u0306\u0301',
  '\u00C9': '\u0306\u0301', // ắ
  '\u00E8': '\u0306\u0300',
  '\u00C8': '\u0306\u0300', // ằ
  '\u00FA': '\u0306\u0309',
  '\u00DA': '\u0306\u0309', // ẳ
  '\u00FC': '\u0306\u0303',
  '\u00DC': '\u0306\u0303', // ẵ
  '\u00EB': '\u0306\u0323',
  '\u00CB': '\u0306\u0323', // ặ
};

// Unambiguous VNI-Windows sequences that NEVER occur in Unicode Vietnamese or English
const VNI_EXCLUSIVE_RE =
  /[aAeEoOuUyY\u00F4\u00D4\u00F6\u00D6][\u00F9\u00F8\u00FB\u00F5\u00EF\u00D9\u00D8\u00DB\u00D5\u00CF\u00E5\u00C5\u00E4\u00C4\u00FA\u00DA\u00FC\u00DC\u00EB\u00CB]|[\u00F1\u00D1\u00F6\u00D6\u00E6\u00C6]/u;

const UNICODE_VIET_EXT_RE =
  /[\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/u;

function decodeVniToken(token) {
  if (UNICODE_VIET_EXT_RE.test(token)) return token;
  return (
    token
      .replace(/\u00F1/g, 'đ')
      .replace(/\u00D1/g, 'Đ')
      .replace(/\u00F6/g, 'ư')
      .replace(/\u00D6/g, 'Ư')
      .replace(/\u00F4/g, 'ơ')
      .replace(/\u00D4/g, 'Ơ')
      // Single-byte VNI i/y vowels MUST run BEFORE 2-char vowel+mark produces Unicode ó/ò/Ó/Ò
      .replace(/\u00E6/g, 'ỉ')
      .replace(/\u00C6/g, 'Ỉ')
      .replace(/\u00F3/g, 'ĩ')
      .replace(/\u00D3/g, 'Ĩ')
      .replace(/\u00F2/g, 'ị')
      .replace(/\u00D2/g, 'Ị')
      .replace(/\u00EE/g, 'ỵ')
      .replace(/\u00CE/g, 'Ỵ')
      .replace(
        /([aAeEoOuUyYưƯơƠ])([\u00F9\u00F8\u00FB\u00F5\u00EF\u00D9\u00D8\u00DB\u00D5\u00CF\u00E2\u00E1\u00E0\u00E5\u00E3\u00E4\u00C2\u00C1\u00C0\u00C5\u00C3\u00C4\u00EA\u00E9\u00E8\u00FA\u00FC\u00EB\u00CA\u00C9\u00C8\u00DA\u00DC\u00CB])/gu,
        (_, base, mark) => (base + (VNI_DIACRITIC_MAP[mark] || mark)).normalize('NFC'),
      )
      .normalize('NFC')
  );
}

export function decodeVniText(text = '') {
  if (!text || !VNI_EXCLUSIVE_RE.test(text)) return text;
  return text
    .split('\n')
    .map((line) => {
      const strongHits = line.match(new RegExp(VNI_EXCLUSIVE_RE.source, 'gu'));
      if (!strongHits) return line;
      const lineIsMostlyVni = !UNICODE_VIET_EXT_RE.test(line) || strongHits.length >= 2;
      // Some PDF fonts separate a VNI vowel from its accent byte: SO Á,
      // PHA ÂN, CO Ù. Repair only confirmed legacy prose, never math runs.
      if (lineIsMostlyVni && !/[=≈∝∫√^_\uFFFD\uE000-\uF8FF]/u.test(line))
        line = line.replace(
          /([aAeEoOuUyY\u00F4\u00D4\u00F6\u00D6])[ \t]+([\u00F9\u00F8\u00FB\u00F5\u00EF\u00D9\u00D8\u00DB\u00D5\u00CF\u00E2\u00E1\u00E0\u00E5\u00E3\u00E4\u00C2\u00C1\u00C0\u00C5\u00C3\u00C4\u00EA\u00E9\u00E8\u00FA\u00FC\u00EB\u00CA\u00C9\u00C8\u00DA\u00DC\u00CB])/gu,
          '$1$2',
        );
      return line.replace(/\S+/gu, (word) => {
        if (UNICODE_VIET_EXT_RE.test(word)) return word;
        if (
          VNI_EXCLUSIVE_RE.test(word) ||
          (lineIsMostlyVni &&
            (/[aAeEoOuUyY][\u00E2\u00E1\u00E0\u00E3\u00C2\u00C1\u00C0\u00C3\u00EA\u00E9\u00E8\u00CA\u00C9\u00C8]/u.test(
              word,
            ) ||
              /[\u00F4\u00D4\u00F2\u00D2\u00F3\u00D3\u00EE\u00CE]/u.test(word)))
        ) {
          return decodeVniToken(word);
        }
        return word;
      });
    })
    .join('\n');
}

// Normalize PDF glyphs without discarding evidence, numbers or entire lines.
export function normalizeDocumentText(text) {
  let result = decodeVniText(String(text || ''))
    .normalize('NFC')
    .replace(/\r/g, '');
  result = result.replace(/(?<!\p{L})to\s+ạ\s+độ(?!\p{L})/giu, (match) =>
    /^\p{Lu}/u.test(match) ? 'Tọa độ' : 'tọa độ',
  );
  result = result.replace(/(?<!\p{L})chế(?:t\s*ạ\s*o|\s*t\s*ạ\s*o)(?!\p{L})/giu, (match) =>
    /^\p{Lu}/u.test(match) ? 'Chế tạo' : 'chế tạo',
  );
  // PDF glyph runs split accented syllables: “nhi ệ t”, “đ ộ”, “chuy ể n”.
  const split = new RegExp(
    `(?<!\\p{L})([A-Za-zđĐăâêôơưĂÂÊÔƠƯ]{1,5}) +([${A}]{1,2}) +(ng|nh|ch|[mnptciuy])(?=\\s|[.,;:!?)]|$)(?:(?<=[iuy])|(?! +[${A}]))`,
    'gu',
  );
  for (let i = 0; i < 2; i++)
    result = result.replace(split, (_, before, vowel, after) => before + vowel + after);
  const initCons = new RegExp(
    `(?<!\\p{L})(ch|gh|gi|kh|nh|ng|ngh|ph|qu|th|tr|[bcdfghjklmnpqrstvwxzđĐ]) +([${A}][a-zđĐ${A}]*)(?!\\p{L})`,
    'giu',
  );
  const initial = new RegExp(
    `(?<!\\p{L})([${A}]) +(ng|nh|ch|[mnptciuy])(?=\\s|[.,;:!?)]|$)(?:(?<=[iuy])|(?! +[${A}]))`,
    'gu',
  );
  const splitVowel = new RegExp(`([${A}a-zđĐ]) +([aoeuyỷ])(?!\\p{L})`, 'giu');
  const vowelWord = new RegExp(`(\\p{L}*[${V}]\\p{L}*)(ứng|ấm|ở|ăn|ích|yếu)(?!\\p{L})`, 'giu');
  const toneCons = new RegExp(
    `([${A}])((?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdfghklmnpqrstvwxzđĐ])[${V}])`,
    'giu',
  );
  result = result.replace(initial, '$1$2').replace(initCons, '$1$2').replace(splitVowel, '$1$2');
  return result.replace(vowelWord, '$1 $2').replace(toneCons, '$1 $2');
}

export function cleanDocumentText(text) {
  return normalizeDocumentText(text)
    .split('\n')
    .filter((line) => {
      const plain = fold(line).replace(/\s+/g, ' ').trim();
      return (
        plain &&
        !/^[-_=─━.\s]{5,}$/.test(line) &&
        !/^(?:trang|page) \d+(?:\s*(?:\/|of|tren)\s*\d+)?$/.test(plain)
      );
    })
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/ +([,.;:!?])/g, '$1')
    .replace(/([Δ∆]) +([tT])/gu, '$1$2')
    .replace(/\( +/g, '(')
    .replace(/ +\)/g, ')');
}
export function documentAnswer(sources, question = '') {
  const terms = [...new Set(fold(question).match(/[a-z0-9]+/g) || [])].filter((t) => !stop.has(t));
  const candidates = [];
  for (const source of sources) {
    const cleaned = cleanDocumentText(source.noi_dung || '');
    // Join wrapped PDF lines, but split paragraphs at headings/bullets/sentence ends.
    const paragraphs = cleaned
      .replace(/\n(?=[*•●▪◦]|\d+[.)]|BÀI |CHƯƠNG )/g, '\n\n')
      .split(/\n\n+/)
      .flatMap((block) => block.split(/(?<=[.!?])\s+(?=[\p{Lu}*•])/u))
      .flatMap((block) => block.split(/\n(?=[*•●▪◦]|[a-z][.)]\s|\d+[.)]\s)/u));
    let heading = '';
    for (const paragraph of paragraphs) {
      const text = paragraph.replace(/\s+/g, ' ').trim();
      if (text.length < 70 && !/[.!?]$/.test(text) && !/^[*•●▪◦]|[=≈∝]/.test(text)) {
        heading = text;
        continue;
      }
      if (text.length < 20) continue;
      const normalized = fold(text);
      const context = fold(heading);
      const hits = terms.filter((term) =>
        new RegExp(`\\b${term}\\b`).test(normalized + ' ' + context),
      ).length;
      if (terms.length && hits < Math.max(1, Math.ceil(terms.length * 0.65))) continue;
      candidates.push({
        source,
        text,
        display: formatPassage(paragraph),
        rank:
          hits / Math.max(terms.length, 1) +
          (terms.length && normalized.includes(terms.join(' ')) ? 0.6 : 0) +
          (/là gì|khái niệm|định nghĩa/i.test(question) &&
          /cho biết|là |tồn tại|tác dụng/i.test(text)
            ? 0.2
            : 0) +
          (normalized.includes(terms.join(' ') + ' cho biet') ||
          normalized.includes(terms.join(' ') + ' la ')
            ? 0.8
            : 0) +
          (/là gì|khái niệm|định nghĩa/i.test(question) && /tồn tại/i.test(text) ? 0.25 : 0) +
          Math.min(source.score || 0, 1) * 0.1 -
          text.length / 20000,
      });
    }
  }
  candidates.sort((a, b) => b.rank - a.rank);
  const picked = [];
  const seen = new Set();
  for (const candidate of candidates) {
    const key = fold(candidate.text);
    if (seen.has(key)) continue;
    picked.push(candidate);
    seen.add(key);
  }
  if (!picked.length) {
    if (!sources.length) return null;
    return {
      trang_thai: 'insufficient_context',
      model: 'document-extractive',
      sources: [],
      noi_dung_tra_loi:
        'Có nguồn liên quan nhưng chưa tìm được đoạn trả lời rõ cho câu hỏi này. Hãy hỏi cụ thể hơn hoặc mở tài liệu để đối chiếu.',
    };
  }
  const selected = [
    ...new Map(picked.map((item) => [item.source.ma_doan_tai_lieu, item.source])).values(),
  ];
  return {
    trang_thai: 'answered',
    model: 'document-extractive',
    sources: selected,
    noi_dung_tra_loi: picked.map((item) => item.display).join('\n\n'),
  };
}

// Preserve formula/bullet lines while joining only prose wrapped by PDF layout.
export function formatPassage(text) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const blocks = [];
  let prose = '',
    math = false;
  const flush = () => {
    if (prose) blocks.push(prose);
    prose = '';
  };
  for (const line of lines) {
    const relation = /[=≈∝]/.test(line);
    const structural =
      /^(?:[*•●▪◦\uF06C]|[-–]\s|[a-z][.)]\s|\d+[.)]\s|BÀI |CHƯƠNG )/.test(line) || /:$/.test(line);
    const fragment =
      !/[ăâđêôơư\u1EA0-\u1EF9]/iu.test(line) &&
      /[A-Za-zα-ωΑ-Ω\d]/u.test(line) &&
      (line.match(/\p{L}+/gu) || []).every((word) => word.length <= 5);
    if (relation || structural || (math && fragment)) {
      flush();
      blocks.push(line);
      math = relation || (math && fragment && !structural);
    } else {
      const wasMath = math;
      if (math) flush();
      math = false;
      if (
        !wasMath &&
        blocks.length &&
        /^[*•●▪◦]/u.test(blocks.at(-1)) &&
        !/[.!?:]$/.test(blocks.at(-1))
      )
        blocks[blocks.length - 1] += ' ' + line;
      else if (/^[A-Za-zα-ωΑ-Ω][^:]{0,20}:/.test(line)) {
        flush();
        blocks.push(line);
      } else {
        prose += (prose ? ' ' : '') + line;
        if (/[.!?]$/.test(line)) flush();
      }
    }
  }
  flush();
  return blocks.join('\n\n');
}
