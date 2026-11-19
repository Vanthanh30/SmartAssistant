// Local extractive ranking. No external provider calls or fabricated summaries.
const accents = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹ';
const A = accents + accents.toUpperCase();
const V = 'aeiouyăâêôơưAEIOUYĂÂÊÔƠƯ' + A;
const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase();
const stop = new Set('la gi cua cac nhung mot nhieu trong tren ve cho toi hay ban the nao tai sao va voi duoc'.split(' '));
export function cleanDocumentText(text) {
  let result = text.normalize('NFC').replace(/\r/g, '');
  result = result.replace(/(?<!\p{L})to\s+ạ\s+độ(?!\p{L})/giu, match => /^\p{Lu}/u.test(match) ? 'Tọa độ' : 'tọa độ');
  result = result.replace(/(?<!\p{L})chế(?:t\s*ạ\s*o|\s*t\s*ạ\s*o)(?!\p{L})/giu, match => /^\p{Lu}/u.test(match) ? 'Chế tạo' : 'chế tạo');
  // PDF glyph runs split accented syllables: “nhi ệ t”, “đ ộ”, “chuy ể n”.
  const split = new RegExp(`(?<!\\p{L})([A-Za-zđĐăâêôơưĂÂÊÔƠƯ]{1,5}) +([${A}]{1,2}) +(ng|nh|ch|[mnptciuy])(?=\\s|[.,;:!?)]|$)(?:(?<=[iuy])|(?! +[${A}]))`, 'gu');
  for (let i = 0; i < 2; i++) result = result.replace(split, (_, before, vowel, after) => before + vowel + after);
  const initCons = new RegExp(`(?<!\\p{L})(ch|gh|gi|kh|nh|ng|ngh|ph|qu|th|tr|[bcdfghjklmnpqrstvwxzđĐ]) +([${A}][a-zđĐ${A}]*)(?!\\p{L})`, 'giu');
  const initial = new RegExp(`(?<!\\p{L})([${A}]) +(ng|nh|ch|[mnptciuy])(?=\\s|[.,;:!?)]|$)(?:(?<=[iuy])|(?! +[${A}]))`, 'gu');
  const splitVowel = new RegExp(`([${A}a-zđĐ]) +([aoeuyỷ])(?!\\p{L})`, 'giu');
  const vowelWord = new RegExp(`(\\p{L}*[${V}]\\p{L}*)(ứng|ấm|ở|ăn|ích|yếu)(?!\\p{L})`, 'giu');
  const toneCons = new RegExp(`([${A}])((?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdfghklmnpqrstvwxzđĐ])[${V}])`, 'giu');
  result = result.replace(initial, '$1$2').replace(initCons, '$1$2').replace(splitVowel, '$1$2');
  result = result.replace(vowelWord, '$1 $2').replace(toneCons, '$1 $2');
  return result.split('\n').filter(line => {
    const plain = fold(line).replace(/\s+/g, ' ').trim();
    return plain && !/^[-_=─━.\s]{5,}$/.test(line)
      && !/^(hoc online|thay .*vna|trang \d+|page \d+)/.test(plain)
      && !/^\d+$/.test(plain);
  }).map(line => line.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .replace(/ +([,.;:!?])/g, '$1').replace(/([Δ∆]) +([tT])/gu,'$1$2').replace(/\( +/g,'(').replace(/ +\)/g,')');
}
export function documentAnswer(sources, question = '') {
  const terms = [...new Set(fold(question).match(/[a-z0-9]+/g) || [])].filter(t => !stop.has(t));
  const candidates = [];
  for (const source of sources) {
    const cleaned = cleanDocumentText(source.content || '');
    // Join wrapped PDF lines, but split paragraphs at headings/bullets/sentence ends.
    const paragraphs = cleaned.replace(/\n(?=[*•●▪◦]|\d+[.)]|BÀI |CHƯƠNG )/g, '\n\n')
      .split(/\n\n+/).flatMap(block => block.split(/(?<=[.!?])\s+(?=[\p{Lu}*•])/u))
      .flatMap(block => block.split(/\n(?=[*•●▪◦]|[a-z][.)]\s|\d+[.)]\s)/u));
    let heading = '';
    for (const paragraph of paragraphs) {
      const text = paragraph.replace(/\s+/g, ' ').trim();
      if (text.length < 70 && !/[.!?]$/.test(text) && !/^[*•●▪◦]|[=≈∝]/.test(text)) { heading = text; continue; }
      if (text.length < 20) continue;
      const normalized = fold(text);
      const context = fold(heading);
      const hits = terms.filter(term => new RegExp(`\\b${term}\\b`).test(normalized + ' ' + context)).length;
      if (terms.length && hits < Math.max(1, Math.ceil(terms.length * .65))) continue;
      candidates.push({ source, text, display: formatPassage(paragraph), rank: hits / Math.max(terms.length, 1) + (terms.length && normalized.includes(terms.join(' ')) ? .6 : 0) + (/là gì|khái niệm|định nghĩa/i.test(question) && /cho biết|là |tồn tại|tác dụng/i.test(text) ? .2 : 0) + (normalized.includes(terms.join(' ') + ' cho biet') || normalized.includes(terms.join(' ') + ' la ') ? .8 : 0) + (/là gì|khái niệm|định nghĩa/i.test(question) && /tồn tại/i.test(text) ? .25 : 0) + Math.min(source.score || 0, 1) * .1 - text.length / 20000 });
    }
  }
  candidates.sort((a, b) => b.rank - a.rank);
  const picked = []; const seen = new Set();
  for (const candidate of candidates) {
    const key = fold(candidate.text);
    if (seen.has(key)) continue;
    picked.push(candidate); seen.add(key);
  }
  if (!picked.length) {
    if (!sources.length) return null;
    return { status: 'insufficient_context', model: 'document-extractive', sources: [],
      answer: 'Có nguồn liên quan nhưng chưa tìm được đoạn trả lời rõ cho câu hỏi này. Hãy hỏi cụ thể hơn hoặc mở tài liệu để đối chiếu.' };
  }
  const selected = [...new Map(picked.map(item => [item.source.chunkId, item.source])).values()];
  return { status: 'answered', model: 'document-extractive', sources: selected,
    answer: picked.map(item => item.display).join('\n\n') };
}

// Preserve formula/bullet lines while joining only prose wrapped by PDF layout.
export function formatPassage(text) {
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  const blocks = [];
  let prose = '', math = false;
  const flush = () => { if (prose) blocks.push(prose); prose = ''; };
  for (const line of lines) {
    const relation = /[=≈∝]/.test(line);
    const structural = /^(?:[*•●▪◦]|[-–]\s|[a-z][.)]\s|\d+[.)]\s|BÀI |CHƯƠNG )/.test(line) || /:$/.test(line);
    const fragment = !/[ăâđêôơư\u1EA0-\u1EF9]/iu.test(line) && /[A-Za-zα-ωΑ-Ω\d]/u.test(line)
      && (line.match(/\p{L}+/gu)||[]).every(word=>word.length<=5);
    if (relation || structural || math && fragment) {
      flush(); blocks.push(line); math = relation || math && fragment && !structural;
    } else {
      const wasMath=math;
      if(math)flush(); math=false;
      if(!wasMath&&blocks.length&&/^[*•●▪◦]/u.test(blocks.at(-1))&&!/[.!?:]$/.test(blocks.at(-1)))blocks[blocks.length-1]+=' '+line;
      else if (/^[A-Za-zα-ωΑ-Ω][^:]{0,20}:/.test(line)) { flush(); blocks.push(line); }
      else { prose += (prose ? ' ' : '') + line; if (/[.!?]$/.test(line)) flush(); }
    }
  }
  flush();
  return blocks.join('\n\n');
}
