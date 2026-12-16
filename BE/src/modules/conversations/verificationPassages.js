import { cleanDocumentText } from './documentAnswer.js';

// Give the verifier stable references rather than asking it to retype PDF text.
// Exact evidence is always resolved from the original source on the server.
export function verificationPassages(sources) {
  const passages = new Map();
  const indexed = sources.map((source, i) => {
    const blocks = [];
    for (const line of cleanDocumentText(source.noi_dung).split(/\n/).filter(Boolean)) {
      if (line.replace(/\s/gu, '').length < 8 && blocks.length)
        blocks[blocks.length - 1] += '\n' + line;
      else blocks.push(line);
    }
    return {
      ma_doan_tai_lieu: source.ma_doan_tai_lieu,
      ma_tai_lieu: source.ma_tai_lieu,
      trang_bat_dau: source.trang_bat_dau,
      trang_ket_thuc: source.trang_ket_thuc,
      limitations: source.layoutWarnings || [],
      passages: blocks.map((quote, j) => {
        const id = `s${i}p${j}`;
        passages.set(id, { ma_doan_tai_lieu: source.ma_doan_tai_lieu, quote });
        return { id, text: quote };
      }),
    };
  });
  return { sources: indexed, passages };
}
