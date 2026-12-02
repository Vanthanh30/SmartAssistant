import test from 'node:test';
import assert from 'node:assert/strict';
import { answerBlocks } from '../src/features/chat/answerBlocks.js';
import { formatAnswerBlocks, isStandaloneExpression, splitAnswerLabel } from '../src/features/chat/answerFormat.js';

test('stored solution labels become headings with separate reasoning and result', () => {
  const input = [{ id: 'saved', type: 'paragraph', text: 'Phương pháp và tính toán: Áp dụng cấu trúc với chủ từ they.\n\nKết quả: They will not be working at this time next week.' }];
  const before = structuredClone(input);
  const result = formatAnswerBlocks(input);
  assert.deepEqual(result.map(b => [b.type, b.text]), [
    ['heading', 'Phương pháp và tính toán'], ['paragraph', 'Áp dụng cấu trúc với chủ từ they.'],
    ['heading', 'Kết quả'], ['paragraph', 'They will not be working at this time next week.'],
  ]);
  assert.deepEqual(input, before);
});

test('section labels are structural and support existing plain/Markdown answers', () => {
  for (const text of ['Cách dùng: Nội dung.', 'Result: The answer.', '**Kết quả:** Đáp án.', '**Result**: The answer.', '__Méthode:__ Une explication.']) {
    const label = splitAnswerLabel(text);
    assert.ok(label?.title);
    assert.ok(label?.body);
    assert.ok(!label.title.includes('*') && !label.title.includes('__'));
    const result = formatAnswerBlocks([{ id: 'a', type: 'paragraph', text }]);
    assert.deepEqual(result.map(b => b.type), ['heading', 'paragraph']);
  }
  const text = 'Cấu trúc:\nS + will + be + V_ing + O\n\nCách dùng: Diễn tả hành động trong tương lai.';
  const fromText = formatAnswerBlocks(answerBlocks(text));
  const fromSaved = formatAnswerBlocks([{ id: 'saved', type: 'paragraph', text }]);
  assert.deepEqual(fromText.map(b => [b.type, b.text]), fromSaved.map(b => [b.type, b.text]));
});

test('URLs, times, ratios and long prose do not become section labels', () => {
  for (const text of ['https://example.com/lesson', '19:30', '1:2', 'Q = m: 10', 'Is this correct?: No.', 'Đây là một câu giải thích khá dài với nhiều nội dung khác nhau: Nội dung tiếp.']) {
    assert.equal(splitAnswerLabel(text), null, text);
  }
});

test('standalone text expressions get consistent typography without guessing inside prose', () => {
  for (const expression of ['S + will + be + V_ing + O', 'S + have/has + V3 + O', 'n = m / M', 'F = m × a']) {
    assert.ok(isStandaloneExpression(expression), expression);
    assert.equal(formatAnswerBlocks([{ id: 'p', type: 'paragraph', text: expression }])[0].type, 'formula_text');
  }
  for (const text of ['Áp dụng cấu trúc S + will + be + V_ing + O.', 'They will not be working.', 'S + will + be. This is an explanation.', '<img src=x onerror=alert(1)>']) {
    assert.equal(isStandaloneExpression(text), false, text);
  }
});

test('verified source media, order and citation anchors survive formatting unchanged', () => {
  const media = { id: 'crop', type: 'formula_image', text: '', imagePath: '/conversations/4/formulas/1/crop', source: { documentId: '4', chunkId: '41', start: 14, end: 38, anchor: 'n = m / M', pageFrom: 4 } };
  const input = [{ id: 'head', type: 'paragraph', text: 'Công thức:' }, media, { id: 'list', type: 'list', ordered: true, start: 2, items: ['Ví dụ: Giữ nguyên dữ kiện.'] }];
  const before = structuredClone(input);
  const result = formatAnswerBlocks(input);
  assert.equal(result[1], media);
  assert.deepEqual(result[2].items, input[2].items);
  assert.deepEqual(input, before);
});
