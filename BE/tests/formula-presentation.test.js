import test from 'node:test';
import assert from 'node:assert/strict';
import { presentationBlocks } from '../src/modules/conversations/presentation.js';
import { sourceFormulaPlan } from '../src/modules/conversations/sourceFormulaPlan.js';
import { formatPassage } from '../src/modules/conversations/documentAnswer.js';
import { qaLatencyConfig } from '../src/modules/conversations/latencyConfig.js';

test('linear word patterns stay as readable text, including PDF list markers', () => {
  for (const pattern of [
    'S + shall/will + be + V_ing + O',
    'S + V_ing + O',
    'S + have/has + V3 + O',
    'S + V(s/es) + O',
    'Subject + auxiliary + participle + object',
    '\uF06C Khẳng định: S + shall/will + be + V_ing+ O',
    '\uF06C Phủ định: S + shall/will + NO T+ be + V_ing+ O',
  ]) {
    assert.ok(presentationBlocks(pattern, []).every(block => block.type !== 'formula_image'), pattern);
  }
});

test('fractions, roots, powers, subscripts and damaged math retain source images', () => {
  for (const expression of ['n = m / M', 'n = N / N_A', 'x = √a', 'x = a²', 'x = a^3', 'N_A', '1/2', 'm / M', '\\frac{a}{b}', 'x = \uF061 + y', 'x = \uF06C alpha', 'x = \uFFFD', 'Công thức: a_b + c_d + e_f']) {
    assert.equal(presentationBlocks(expression, [])[0].type, 'formula_image', expression);
  }
  assert.equal(presentationBlocks('F = m × a', [])[0].type, 'formula_text');
});

test('grammar does not enter the crop plan and original anchors stay intact', () => {
  const content = '10. THÌ TƯƠNG LAI TIẾP DIỄN - FUTURE CONTINUOUS\n\uF06C Khẳng định: S + shall/will + be + V_ing+ O\n\uF06C Phủ định: S + shall/will + NO T+ be + V_ing+ O\n\uF06C Nghi vấn: shall/will + S + be + V_ing+ O\nCách dùng: Diễn tả hành động sẽ xảy ra ở một thời điểm trong tương lai.';
  const source = { documentId: '4', chunkId: '41', chunkOrder: 5, content, pageFrom: 4, pageTo: 4, sourceStart: 0, pageMap: [{ page: 4, start: 0, end: content.length }] };
  assert.equal(sourceFormulaPlan([source], { intent: 'knowledge', question: 'tương lai tiếp diễn' }), null);
  assert.equal(sourceFormulaPlan([source], { intent: 'formula', question: 'tương lai tiếp diễn' }), null);
  const blocks = presentationBlocks(formatPassage(content), [source]);
  const patterns = blocks.filter(block => block.text?.includes('V_ing'));
  assert.equal(patterns.length, 3, 'PDF list entries must not collapse into one run');
  for (const block of patterns) {
    assert.equal(block.type, 'paragraph');
    assert.equal(block.source.offsetBasis, 'raw');
    assert.equal(content.slice(block.source.start, block.source.end), block.source.anchor);
    assert.equal(block.source.pageFrom, 4);
  }
});

test('Q&A latency defaults preserve explicit provider reasoning settings', () => {
  assert.equal(qaLatencyConfig({ LLM_PROVIDER: 'gemini', LLM_MODEL: 'gemini-2.5-flash' }).GEMINI_THINKING_BUDGET, 0);
  assert.equal(qaLatencyConfig({ LLM_PROVIDER: 'gemini', LLM_MODEL: 'gemini-3-flash-preview' }).GEMINI_THINKING_LEVEL, 'minimal');
  const explicit = { LLM_PROVIDER: 'gemini', LLM_MODEL: 'gemini-3-flash-preview', GEMINI_THINKING_LEVEL: 'high' };
  assert.equal(qaLatencyConfig(explicit), explicit);
  const other = { LLM_PROVIDER: 'openai', LLM_MODEL: 'other' };
  assert.equal(qaLatencyConfig(other), other);
});
