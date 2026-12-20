import assert from 'node:assert/strict';
import test from 'node:test';
import {
  sectionStructureAnswer,
  sectionStructureRequest,
} from '../src/modules/conversations/sectionStructureAnswer.js';
import { constrainQuestionFocus } from '../src/modules/conversations/requestFocus.js';

test('chapter content questions request a full scoped overview', () => {
  for (const question of [
    'chương 4 có gì',
    'chương 4 có những gì?',
    'chương 4 gồm những gì',
    'chương 4 học những gì',
  ]) {
    assert.equal(sectionStructureRequest(question), null);
    const focus = constrainQuestionFocus(question, { intent: 'knowledge', query: question });
    assert.equal(focus.sectionScope.overview, true);
    assert.equal(focus.sectionScope.selectors[0].normalizedId, '4');
    assert.equal(focus.overview, false);
    assert.equal(focus.summaryScope, 'focused');
  }
});

test('explicit requests for headings and counts retain their structure task', () => {
  assert.deepEqual(sectionStructureRequest('chương 4 có những mục nào'), {
    kind: 'list',
    unit: 'section',
  });
  assert.deepEqual(sectionStructureRequest('liệt kê nội dung chương 4'), {
    kind: 'list',
    unit: 'content',
  });
  assert.deepEqual(sectionStructureRequest('chương 4 có bao nhiêu mục'), {
    kind: 'count',
    unit: 'section',
  });
  assert.equal(
    constrainQuestionFocus('giải thích công thức chương 4', {
      intent: 'knowledge',
    }).sectionScope.overview,
    false,
  );
});

function fixture(lines) {
  const title = 'CHƯƠNG 4: HẠT NHÂN NGUYÊN TỬ';
  const noi_dung = [title, ...lines].join('\n\n');
  return {
    sources: [
      {
        ma_tai_lieu: '7',
        ma_doan_tai_lieu: '67',
        noi_dung,
        trang_bat_dau: 18,
        trang_ket_thuc: 18,
        sourceStart: 0,
        pageMap: [{ page: 18, start: 0, end: noi_dung.length }],
      },
    ],
    sections: [
      {
        ma_tai_lieu: '7',
        title,
        kind: 'chapter',
        identifier: '4',
        trang_bat_dau: 18,
        trang_ket_thuc: 18,
      },
    ],
  };
}

test('formula and flattened table fragments cannot become verified headings', () => {
  const { sources, sections } = fixture([
    '1 Z +1 Z − 1 ▪ Hạt nhân con Y sau',
    'F BI\uF06C sinα',
    'R Q M Thanh kim loại',
  ]);
  assert.equal(sectionStructureAnswer('liệt kê các mục chương 4', sources, sections), null);
});

test('clean numbered headings remain available without equation fragments', () => {
  const { sources, sections } = fixture([
    '1. Cấu tạo hạt nhân',
    '1 Z +1 Z − 1 ▪ Hạt nhân con Y sau',
    '2. Phóng xạ',
  ]);
  const answer = sectionStructureAnswer('chương 4 có những mục nào', sources, sections);
  assert.deepEqual(
    answer.listedSections.map((item) => item.title),
    ['1. Cấu tạo hạt nhân', '2. Phóng xạ'],
  );
  assert.equal(answer.ket_qua_kiem_chung, 'đạt');
});
