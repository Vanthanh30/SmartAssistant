// Survey excerpts describe a whole chunk, not necessarily the named topic.
// Older saved lessons used these excerpts as summaries; do not present them
// as verified knowledge or try to reconstruct damaged PDF formulas here.
export function lessonTopicText(content = "") {
  const text = String(content).replace(/\r\n?/gu, "\n").trim();
  if (/^(?:Đề mục|Chủ đề) trong đoạn\s*:/imu.test(text)) return "";
  return text
    .split("\n")
    .filter((line) => !/^\s*[-_─━—–=·.\s]{5,}\s*$/u.test(line))
    .filter((line) => !/^\s*Học online tại\s+[^\n]+$/iu.test(line))
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}
