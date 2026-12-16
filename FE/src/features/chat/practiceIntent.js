import { messageText } from './messageFields.js';
const fold = (value) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/giu, "d")
    .toLowerCase();

const ACTION_VERBS =
  "(?:tao|cho|lam|muon|can|hay|giup|kiem tra|on tap|luyen tap|create|make|generate|give|practice|test)";
const PRACTICE_TARGETS =
  "(?:cau hoi|bai tap|quiz|flashcards?|luyen tap|questions?|exercises?)";
const DIRECT_COMMANDS =
  "^(?:quiz|flashcards?|luyen tap|kiem tra toi|practice|test me)\\b";
const PRACTICE_INTENT_RE = new RegExp(
  `${ACTION_VERBS}.*${PRACTICE_TARGETS}|${DIRECT_COMMANDS}`,
  "u",
);

export function isPracticeIntent(question) {
  return PRACTICE_INTENT_RE.test(fold(question));
}

export function practiceTopic(question, messages = []) {
  const explicit = question.match(
    /(?:về|chủ đề|about|topic|on)\s+(.+?)(?:\s*[,;]\s*\d+\s*(?:câu|questions?))?[.!?]*$/iu,
  )?.[1];
  if (explicit && !/^(?:nó|đó|này|it|this|that)$/iu.test(explicit.trim()))
    return explicit.trim();
  const facets =
    "(?:công thức|cách dùng|dấu hiệu nhận biết|định nghĩa|khái niệm|đặc điểm|ứng dụng|ví dụ|formula|usage|definition|concept|examples?)";
  for (const message of [...messages].reverse()) {
    if (message.role !== "user" || isPracticeIntent(messageText(message))) continue;
    let topic = messageText(message).trim().replace(/[.!?]+$/u, "");
    if (/(?:^|\s)(?:nó|đó|này)(?:\s|$)/iu.test(topic)) continue;
    topic = topic
      .replace(
        new RegExp("\\s+" + facets + "(?:\\s+và\\s+" + facets + ")*$", "iu"),
        "",
      )
      .replace(
        new RegExp(
          "^" + facets + "(?:\\s+và\\s+" + facets + ")*(?:\\s+của)?\\s+",
          "iu",
        ),
        "",
      )
      .replace(/\s+là gì$/iu, "")
      .trim();
    if (topic.length <= 150 && !/\s(?:và|hay|hoặc)\s/iu.test(topic))
      return topic;
    return "";
  }
  return "";
}

export function recentPracticeTopics(messages = []) {
  const topics = [];
  for (const message of messages
    .filter((item) => item.role === "user")
    .slice(-12)
    .reverse()) {
    const answer = messages.find((item) =>
      item.role === "assistant" && String(item.ma_luot_hoi_dap) === String(message.ma_luot_hoi_dap));
    if (answer && (answer.knowledgeScope === "general" ||
      (answer.trang_thai !== "answered" && answer.ket_qua_kiem_chung !== "đạt") ||
      !answer.citations?.length)) continue;
    if (
      isPracticeIntent(messageText(message)) ||
      /^(?:cho(?: tôi| mình)? |lấy |nêu )?(?:ví dụ|giải thích thêm|nói rõ hơn)[.!?]*$/iu.test(
        messageText(message).trim(),
      )
    )
      continue;
    const topic = practiceTopic("luyện tập", [message]);
    if (
      !topic ||
      topic.split(/\s+/u).length < 2 ||
      /^(?:công thức|cách dùng|dấu hiệu nhận biết)$/iu.test(topic)
    )
      continue;
    if (!topics.some((item) => fold(item) === fold(topic))) topics.push(topic);
    if (topics.length === 3) break;
  }
  return topics;
}
