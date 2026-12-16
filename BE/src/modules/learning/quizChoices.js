// Preserve case, accents, operators and units: changing them can change the
// answer (AA/Aa/aa, mW/MW, identifiers). Semantic equivalence of prose phuong_an
// belongs to the independent verifier, not a case-folding heuristic.
export const quizChoiceKey = (tra_loi_nguoi_dung) =>
  tra_loi_nguoi_dung.normalize('NFC').replace(/\s+/gu, ' ').trim();

export function invalidQuizChoices(item) {
  return (
    !Array.isArray(item?.phuong_an) ||
    item.phuong_an.length !== 4 ||
    item.phuong_an.some(
      (tra_loi_nguoi_dung) =>
        typeof tra_loi_nguoi_dung !== 'string' ||
        !tra_loi_nguoi_dung.trim() ||
        tra_loi_nguoi_dung.length > 4000,
    ) ||
    new Set(item.phuong_an.map(quizChoiceKey)).size !== 4 ||
    !Number.isInteger(item.chi_so_dap_an) ||
    item.chi_so_dap_an < 0 ||
    item.chi_so_dap_an > 3 ||
    typeof item.dap_an !== 'string' ||
    quizChoiceKey(item.dap_an) !== quizChoiceKey(item.phuong_an[item.chi_so_dap_an])
  );
}
