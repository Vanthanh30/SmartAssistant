export const QUIZ_ANSWER_MODES = [
  {
    value: 'choice',
    optionLabel: 'Chọn đáp án A–D',
    label: 'Quiz',
    pageLabel: 'Quiz trắc nghiệm',
    minimumCount: 1,
    hint: '',
    introduction: 'Mỗi câu có một đáp án đúng. Điểm tính trên thang 100. Hỗ trợ phím tắt bàn phím để làm nhanh.',
  },
  {
    value: 'text',
    optionLabel: 'Tự nhập câu trả lời',
    label: 'Quiz tự nhập',
    pageLabel: 'Quiz tự nhập',
    minimumCount: 1,
    hint: 'AI chấm theo ý chính, chấp nhận cách diễn đạt khác và cho điểm từng phần.',
    introduction: 'Nhập câu trả lời bằng lời của bạn. AI chấm từng ý theo tiêu chí, không yêu cầu giống nguyên văn hay cùng số dòng với đáp án mẫu. Có điểm cho câu trả lời đúng một phần.',
  },
  {
    value: 'mixed',
    optionLabel: 'Cả hai (chọn đáp án và tự nhập)',
    label: 'Quiz kết hợp',
    pageLabel: 'Quiz kết hợp',
    minimumCount: 2,
    hint: 'Hai dạng câu xen kẽ, chia gần đều. Câu tự nhập được AI chấm theo ý chính; điểm tổng hợp trên thang 100.',
    introduction: 'Bộ quiz kết hợp câu chọn đáp án A–D và câu tự nhập. Câu tự nhập được AI chấm theo ý chính, có điểm từng phần. Điểm chung tính trên thang 100.',
  },
];

export function quizModePresentation(mode) {
  return QUIZ_ANSWER_MODES.find((option) => option.value === mode) ?? QUIZ_ANSWER_MODES[0];
}

export function formatQuestionParts(rawPrompt = '') {
  const cleaned = rawPrompt.replace(/^Theo tài liệu,\s*/iu, '').trim();
  const newlineIdx = cleaned.indexOf('\n');
  let instruction = cleaned;
  let statement = '';
  if (newlineIdx > 0) {
    instruction = cleaned.slice(0, newlineIdx).trim();
    statement = cleaned.slice(newlineIdx + 1).trim();
  } else {
    const colonQuote = cleaned.match(/^(.+?:\s*)["'“‘](.+?)["'”’]([.?!]?)$/u);
    if (colonQuote) {
      instruction = colonQuote[1].trim();
      statement = colonQuote[2].trim();
    } else {
      const colonFormula = cleaned.match(/^(Áp dụng\s+[^:]+:\s*)(.+)$/iu);
      if (colonFormula) {
        instruction = colonFormula[1].trim();
        statement = colonFormula[2].trim();
      }
    }
  }
  if (statement) {
    statement = statement
      .replace(/^["'“‘]|["'”’]$/gu, '')
      .replace(/(?<!_\s*)\(([a-zA-Z\s/]+)\)/g, '___ ($1)');
  } else {
    instruction = instruction.replace(
      /(?<!_\s*)\(([a-zA-Z]+)\)(?=\s+[a-zA-Z])/g,
      '___ ($1)',
    );
  }
  return { instruction, statement };
}
