const AUTO_TITLE_LENGTH = 80;

function shorten(value, limit) {
  const text = value.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if ([...text].length <= limit) return text;
  const prefix = [...text].slice(0, limit - 1).join('');
  const boundary = prefix.lastIndexOf(' ');
  return `${boundary >= limit / 2 ? prefix.slice(0, boundary) : prefix}…`;
}

export function learningSetTitle(input, units = []) {
  if (input.ten_bai_on_tap) return input.ten_bai_on_tap;
  const titles = units.length
    ? units.map((unit) => unit.title)
    : input.topics?.length
      ? input.topics
      : input.topic
        ? [input.topic]
        : [];
  if (!titles.length)
    return input.loai_bai === 'quiz' ? 'Trắc nghiệm ôn tập từ tài liệu' : 'Thẻ ghi nhớ ôn tập';

  let topic = titles[0];
  if (units.length > 1) {
    const sections = new Set(units.map((unit) => unit.sectionId));
    topic = sections.size === 1 ? units[0].sectionTitle || topic : units[0].outlineTitle || topic;
  }
  const suffix = titles.length > 1 ? ` · ${titles.length} phần` : '';
  return shorten(topic, AUTO_TITLE_LENGTH - [...suffix].length) + suffix;
}
