import test from 'node:test';
import assert from 'node:assert/strict';
import { answerBlocks, normalizeAnswerLists, readableParagraphs } from '../src/features/chat/answerBlocks.js';

test('repairs detached PDF numbering in saved blocks without changing formula anchors', () => {
  const formula = { id: 'math', type: 'formula_image', text: 'x²', source: { start: 10 } };
  const blocks = normalizeAnswerLists([
    { id: 'a', type: 'paragraph', text: '1. First item\n2.' },
    { id: 'b', type: 'paragraph', text: 'Second item' },
    { id: 'c', type: 'paragraph', text: '3.\nThird item' },
    formula,
  ]);
  assert.deepEqual(blocks[0].items, ['First item', 'Second item', 'Third item']);
  assert.equal(blocks[0].ordered, true);
  assert.equal(blocks[1], formula);
});

test('formats inline numbered examples in an existing saved answer', () => {
  const text = 'Dưới đây là các ví dụ minh họa cho Chương 1 - Vật lí nhiệt: 1. Ví dụ về chất rắn: Sắt, nhôm và đồng là chất rắn kết tinh; thủy tinh là chất rắn vô định hình. 2. Ví dụ về thiết bị nhiệt: Nồi hấp tiệt trùng được dùng trong y học.';
  const blocks = normalizeAnswerLists([{ id: 'saved', type: 'paragraph', text }]);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].text, 'Dưới đây là các ví dụ minh họa cho Chương 1 - Vật lí nhiệt:');
  assert.equal(blocks[1].ordered, true);
  assert.equal(blocks[1].items.length, 2);
  assert.ok(blocks[1].items[0].startsWith('Ví dụ về chất rắn:'));
  assert.ok(blocks[1].items[1].startsWith('Ví dụ về thiết bị nhiệt:'));
});

test('legacy plain text preserves ordered list numbers and a separate introduction', () => {
  const blocks = normalizeAnswerLists(answerBlocks('1. Ví dụ đầu tiên. 2. Ví dụ tiếp theo.'));
  assert.equal(blocks[0].type, 'list');
  assert.equal(blocks[0].ordered, true);
  assert.deepEqual(blocks[0].items, ['Ví dụ đầu tiên.', 'Ví dụ tiếp theo.']);
});

test('does not interpret decimals, years or a lone numeric reference as an inline list', () => {
  for (const text of ['Giá trị là 3.14 và 2.75.', 'Năm 2026. Nội dung tham khảo.',
    'Xem mục 2. Nội dung giải thích.', 'Chương 1. Động học. Chương 2. Nhiệt học.']) {
    const blocks = normalizeAnswerLists([{ id: 'prose', type: 'paragraph', text }]);
    assert.deepEqual(blocks.map(block => block.text), [text]);
  }
});

test('recognizes markdown headings and bullets without changing formula blocks or input lists', () => {
  const formula = { id: 'formula', type: 'formula_image', text: 'Q = mcΔT', source: { start: 10, end: 20 } };
  const savedList = { id: 'list', type: 'list', ordered: true, start: 1, items: ['First'] };
  const blocks = normalizeAnswerLists([savedList, { id: 'second', type: 'paragraph', text: '2. Second' },
    { id: 'markdown', type: 'paragraph', text: '## Ghi nhớ\n- Ý thứ nhất\n- Ý thứ hai' }, formula]);
  assert.deepEqual(savedList.items, ['First']);
  assert.equal(blocks[1].type, 'heading');
  assert.deepEqual(blocks[2].items, ['Ý thứ nhất', 'Ý thứ hai']);
  assert.equal(blocks.at(-1), formula);
});

test('keeps numbering gaps and ordinary prose rather than inventing items', () => {
  const blocks = normalizeAnswerLists([
    { id: 'a', type: 'paragraph', text: '2. Example\n4. Another example\nSummary:' },
  ]);
  assert.equal(blocks[0].start, 2);
  assert.equal(blocks[1].start, 4);
  assert.equal(blocks[2].text, 'Summary:');
  const text = 'A sentence long enough to exercise paragraph splitting. '.repeat(5) + '2. Second item.';
  assert.ok(!readableParagraphs(text).some(paragraph => /2\.$/u.test(paragraph)));
});
