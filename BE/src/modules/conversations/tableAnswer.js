// Headings come from verified PDF captions; generated text only supplies the
// observations belonging to each requested row.
export const MAX_TABLE_ROW_IMAGES = 3;

export function tableGroupsSchema(rows) {
  return {
    type: 'array',
    maxItems: rows.length,
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['rowIndex', 'items'],
      properties: {
        rowIndex: { type: 'integer', enum: rows.map((_, index) => index) },
        items: { type: 'array', minItems: 1, maxItems: 16, items: { type: 'string' } },
      },
    },
  };
}

export function validTableGroups(groups, rows) {
  return (
    Array.isArray(groups) &&
    groups.length === rows.length &&
    new Set(groups.map((group) => group?.rowIndex)).size === rows.length &&
    groups.every(
      (group) =>
        group &&
        Number.isInteger(group.rowIndex) &&
        group.rowIndex >= 0 &&
        group.rowIndex < rows.length &&
        Array.isArray(group.items) &&
        group.items.length > 0 &&
        group.items.length <= 16 &&
        group.items.every(
          (item) => typeof item === 'string' && item.trim().length > 0 && item.length <= 4000,
        ),
    )
  );
}

export function tableResponse(introduction, groups, rows) {
  return [
    introduction.trim(),
    ...[...groups]
      .sort((a, b) => a.rowIndex - b.rowIndex)
      .map(
        (group) =>
          `${rows[group.rowIndex]}:\n\n${group.items.map((item) => '- ' + item.trim().replace(/\s*\n\s*/gu, ' ')).join('\n')}`,
      ),
  ]
    .filter(Boolean)
    .join('\n\n');
}
