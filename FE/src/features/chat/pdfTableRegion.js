const point = (matrix, x, y) => [
  matrix[0] * x + matrix[2] * y + matrix[4],
  matrix[1] * x + matrix[3] * y + matrix[5],
];
const bounds = points => ({
  left: Math.min(...points.map(p => p[0])), right: Math.max(...points.map(p => p[0])),
  top: Math.min(...points.map(p => p[1])), bottom: Math.max(...points.map(p => p[1])),
});

// PDF.js exposes the bounds of painted paths in drawing coordinates. Thin
// horizontal rectangles and strokes are table rules; clipping paths are not.
export function pdfTableRules(operatorList, viewport, OPS, Util) {
  let matrix = [1, 0, 0, 1, 0, 0];
  const stack = [], rules = [];
  const painting = new Set([OPS.stroke, OPS.closeStroke, OPS.fill, OPS.eoFill,
    OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  for (const [index, operation] of operatorList.fnArray.entries()) {
    const args = operatorList.argsArray[index];
    if (operation === OPS.save) stack.push([...matrix]);
    else if (operation === OPS.restore) matrix = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (operation === OPS.transform) matrix = Util.transform(matrix, args);
    else if (operation === OPS.constructPath && painting.has(args?.[0])) {
      const box = args[2];
      if (!box || box.length !== 4 || !Array.from(box).every(Number.isFinite)) continue;
      const transform = Util.transform(viewport.transform, matrix);
      const rectangle = bounds([
        point(transform, box[0], box[1]), point(transform, box[2], box[1]),
        point(transform, box[2], box[3]), point(transform, box[0], box[3]),
      ]);
      if (rectangle.right - rectangle.left < 40 || rectangle.bottom - rectangle.top > 2.5 ||
        rectangle.left < -2 || rectangle.right > viewport.width + 2) continue;
      rules.push(rectangle);
    }
  }
  const merged = [];
  for (const rule of rules.sort((a, b) => a.top - b.top || a.left - b.left)) {
    const row = merged.find(other => Math.abs((other.top + other.bottom - rule.top - rule.bottom) / 2) <= 1.5 &&
      rule.left <= other.right + 3 && rule.right >= other.left - 3);
    if (row) {
      row.left = Math.min(row.left, rule.left); row.right = Math.max(row.right, rule.right);
      row.top = Math.min(row.top, rule.top); row.bottom = Math.max(row.bottom, rule.bottom);
    } else merged.push({ ...rule });
  }
  return merged;
}

const center = box => (box.top + box.height / 2);
const right = box => box.left + box.width;
const sameColumns = (a, b) => Math.abs(a.left - b.left) <= 3 && Math.abs(a.right - b.right) <= 3;

// Captions locate a table, row labels identify the requested subject, and the
// actual painted rules supply row boundaries. No document-specific coordinates
// or enlargement of a text-only rectangle can supply missing image evidence.
export function focusedTableRegion(source, viewport, locate, { rules = [], imageBoxes = [] } = {}) {
  const focus = source.tableFocus;
  if (!focus?.tableAnchor || !focus.subjectAnchor) return null;
  const heading = locate(focus.tableAnchor), subject = locate(focus.subjectAnchor);
  if (!heading || !subject) return null;
  const previous = focus.previousAnchor ? locate(focus.previousAnchor) : null;
  const next = focus.nextAnchor ? locate(focus.nextAnchor) : null;
  if (focus.previousAnchor && !previous || focus.nextAnchor && !next) return null;
  const subjectCenter = center(subject), headingCenter = center(heading);
  const horizontal = rules.filter(rule => rule.right - rule.left >= Math.max(80, subject.width) &&
    rule.left <= subject.left + subject.width / 2 && rule.right >= subject.left + subject.width / 2);
  let upper, lower;
  if (focus.subjectAnchor !== focus.tableAnchor) {
    if (subjectCenter <= headingCenter || previous && center(previous) >= subjectCenter ||
      next && center(next) <= subjectCenter) return null;
    const above = horizontal.filter(rule => rule.bottom < subjectCenter && rule.top >= headingCenter &&
      (!previous || rule.top > center(previous))).sort((a, b) => b.top - a.top);
    const below = horizontal.filter(rule => rule.top > subjectCenter &&
      (!next || rule.bottom < center(next))).sort((a, b) => a.top - b.top);
    upper = above[0]; lower = upper && below.find(rule => sameColumns(upper, rule));
  } else {
    if (focus.rowAnchors?.length) {
      // Formula glyphs can change reading order across the complete table.
      // Recover its bounds from every verified row caption and painted rules,
      // rather than requiring one exact match of flattened table contents.
      if (!Array.isArray(focus.rowAnchors) || focus.rowAnchors.length < 2 || focus.rowAnchors.length > 24 ||
        focus.rowAnchors.some(anchor => typeof anchor !== 'string' || !anchor.trim()) ||
        new Set(focus.rowAnchors).size !== focus.rowAnchors.length) return null;
      const rows = focus.rowAnchors.map(locate);
      if (rows.some(row => !row) || rows.some((row, index) => row.top <= headingCenter ||
        index > 0 && row.top < rows[index - 1].top + rows[index - 1].height)) return null;
      const first = rows[0], last = rows.at(-1);
      const coversRows = rule => rows.every(row => rule.left <= row.left && rule.right >= right(row));
      const boundaries = rules.filter(coversRows);
      upper = boundaries.filter(rule => rule.top >= headingCenter && rule.bottom <= first.top)
        .sort((a, b) => b.top - a.top)[0];
      lower = upper && boundaries.filter(rule => sameColumns(upper, rule) &&
        rule.top >= last.top + last.height && (!next || rule.bottom < center(next)))
        .sort((a, b) => a.top - b.top)[0];
    } else {
      // A caption alone cannot justify extending the crop down the page.
      const content = locate(source.anchor);
      if (!content || content.height <= heading.height + 5) return null;
      const following = horizontal.filter(rule => rule.top >= headingCenter &&
        rule.top < content.top + content.height + 12 && (!next || rule.bottom < center(next)))
        .sort((a, b) => a.top - b.top);
      upper = following[0];
      lower = upper && following.filter(rule => rule.top > upper.bottom && sameColumns(upper, rule) &&
        rule.top >= content.top + content.height - 18).at(-1);
    }
  }
  if (!upper || !lower || lower.top - upper.bottom < subject.height ||
    lower.top - upper.top > viewport.height * 0.65) return null;
  const top = Math.max(0, upper.top), bottom = Math.min(viewport.height, lower.top);
  const left = Math.max(0, Math.min(upper.left, subject.left));
  const end = Math.min(viewport.width, Math.max(upper.right, right(subject)));
  if (left >= end || top >= bottom) return null;
  // Never slice through a raster illustration from another row. Every image
  // that materially overlaps this band must belong completely inside it.
  if (imageBoxes.some(image => image.left < end && image.right > left &&
    Math.min(image.bottom, bottom) - Math.max(image.top, top) > 2 &&
    (image.top < top - 2 || image.bottom > bottom + 2))) return null;
  return { left, top, width: end - left, height: bottom - top, score: 1 };
}
