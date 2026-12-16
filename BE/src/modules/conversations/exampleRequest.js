const fold = (text = '') =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gu, 'd').toLowerCase();
const words = {
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

export function exampleRequest(question, resolvedQuestion = question) {
  const text = fold(question);
  const subject = fold(question + ' ' + resolvedQuestion);
  const quantity =
    text.match(
      /\b(\d+|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:(?:cau|bai|cap)\s+)?(?:vi du|vd|examples?|sentences?|bai tap)\b/u,
    ) || text.match(/\b(\d+)\s+(?:cau|bai)\b/u);
  const count = quantity
    ? /^\d+$/u.test(quantity[1])
      ? Number(quantity[1])
      : words[quantity[1]]
    : 3;
  return {
    count,
    additional: /\b(?:them|khac|more|another|additional)\b/u.test(text),
    question,
    resolvedQuestion,
    exampleLanguage: /\b(?:tieng viet|vietnamese)\b/u.test(text)
      ? 'vi'
      : /\b(?:tieng phap|tieng duc|tieng tay ban nha|french|german|spanish)\b/u.test(subject)
        ? 'requested'
        : /\b(?:tieng anh|english|thi (?:qua khu|hien tai|tuong lai)|(?:past|present|future) (?:simple|continuous|perfect)|simple (?:past|present|future))\b/u.test(
              subject,
            )
          ? 'en'
          : 'requested',
  };
}

// Search for the rule, not for a PDF already containing N new examples.
// The complete request remains separate and authoritative during generation.
export function exampleRetrievalQuery(question = '') {
  return (
    question
      .replace(
        /^(?:hãy\s+)?(?:(?:cho|lấy|nêu|đưa|viết|tạo)(?:\s+thêm)?\s+)?(?:(?:\d+|một|hai|ba|bốn|năm|vài)\s+)?(?:câu\s+)?ví dụ\s*(?:(?:dùng với|về|cho|của)\s+)?/iu,
        '',
      )
      .replace(
        /^(?:give|show|write|create)(?: me)?\s+(?:more\s+)?(?:\d+\s+)?examples?\s*(?:of|about|for)?\s*/iu,
        '',
      )
      .trim() || question
  );
}
