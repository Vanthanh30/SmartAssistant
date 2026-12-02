// Preserve case, accents, operators and units: changing them can change the
// answer (AA/Aa/aa, mW/MW, identifiers). Semantic equivalence of prose choices
// belongs to the independent verifier, not a case-folding heuristic.
export const quizChoiceKey = (choice) => choice.normalize('NFC').replace(/\s+/gu, ' ').trim();

export function invalidQuizChoices(item) {
  return (
    !Array.isArray(item?.choices) ||
    item.choices.length !== 4 ||
    item.choices.some(
      (choice) => typeof choice !== 'string' || !choice.trim() || choice.length > 4000,
    ) ||
    new Set(item.choices.map(quizChoiceKey)).size !== 4 ||
    !Number.isInteger(item.correctIndex) ||
    item.correctIndex < 0 ||
    item.correctIndex > 3 ||
    typeof item.answer !== 'string' ||
    quizChoiceKey(item.answer) !== quizChoiceKey(item.choices[item.correctIndex])
  );
}
