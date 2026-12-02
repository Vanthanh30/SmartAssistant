import test from 'node:test';
import assert from 'node:assert/strict';
import { groundedAi } from '../src/modules/conversations/aiService.js';

const config = { LLM_PROVIDER: 'fixture', LLM_MODEL: 'fixture', LLM_TIMEOUT_MS: 10000, LLM_CONTEXT_BUDGET_TOKENS: 6000, LLM_MODEL_CONTEXT_TOKENS: 32000, LLM_MAX_OUTPUT_TOKENS: 2000 };
const source = { documentId: '4', chunkId: '41', score: 1, pageFrom: 4, pageTo: 4, content: 'Thì tương lai tiếp diễn diễn tả hành động đang xảy ra ở một thời điểm trong tương lai.\nCấu trúc: S + will + be + V_ing + O' };
const options = { answerMode: 'documents', understanding: { intent: 'knowledge', referenceId: null } };

function fixture({ gate = Promise.resolve(), failFirst = false, proofSources = sources => sources, supported = true } = {}) {
  let generated = 0, verified = 0;
  const ai = groundedAi(config, {
    provider: {
      async answer(_question, sources, _history, verifySources) {
        generated++;
        await gate;
        if (failFirst && generated === 1) throw new Error('provider unavailable');
        await verifySources(sources);
        return { answer: sources[0].content, sources, model: 'fixture', status: 'answered' };
      },
    },
    async call(_path, body) {
      assert.equal(body.text.format.name, 'kiem_chung_nguon', 'independent verification is still required');
      verified++;
      const input = JSON.parse(body.input[0].content);
      const proof = { supported, evidence: proofSources(input.sources).map(s => ({ chunkId: s.id, passageIds: s.passages.map(p => p.id) })), missingInformation: [], supportedCandidateChunkIds: [] };
      return { status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(proof) }] }] };
    },
  });
  return { ai, counts: () => ({ generated, verified }) };
}

test('identical concurrent requests share generation and verification with isolated results', async () => {
  let release;
  const f = fixture({ gate: new Promise(resolve => { release = resolve; }) });
  const first = f.ai.answer('tương lai tiếp diễn', [source], [], options);
  const second = f.ai.answer('tương lai tiếp diễn', [source], [], options);
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual(f.counts(), { generated: 1, verified: 1 });
  assert.equal(a.verification, 'đạt');
  a.answer = 'changed';
  a.sources[0].content = 'changed';
  assert.equal(b.sources[0].content, source.content);
  const cached = await f.ai.answer('tương lai tiếp diễn', [source], [], options);
  assert.equal(cached.answer, source.content);
  assert.deepEqual(f.counts(), { generated: 1, verified: 1 });
});

test('changed source scope, content, history or preferences cannot reuse another answer', async () => {
  const f = fixture();
  const ask = (sources = [source], history = [], preferences = options) => f.ai.answer('tương lai tiếp diễn', sources, history, preferences);
  await ask();
  await ask([{ ...source, documentId: '5', chunkId: '42' }]);
  await ask([{ ...source, content: source.content + '\nTừ nhận biết: next week.' }]);
  await ask([source], [{ role: 'user', content: 'Chỉ nêu cấu trúc.' }]);
  await ask([source], [], { ...options, courseName: 'Another course' });
  assert.deepEqual(f.counts(), { generated: 5, verified: 5 });
});

test('failed in-flight work is removed so a retry can succeed', async () => {
  const f = fixture({ failFirst: true });
  await assert.rejects(f.ai.answer('tương lai tiếp diễn', [source], [], options), /provider unavailable/);
  const answer = await f.ai.answer('tương lai tiếp diễn', [source], [], options);
  assert.equal(answer.verification, 'đạt');
  assert.deepEqual(f.counts(), { generated: 2, verified: 1 });
});

test('a redundant candidate citation is dropped only after full independent verification', async () => {
  const extra = { ...source, documentId: '5', chunkId: '42', content: 'Nội dung tham khảo thêm về thì quá khứ đơn trong tài liệu khác.' };
  const f = fixture({ proofSources: sources => sources.slice(0, 1) });
  const answer = await f.ai.answer('tương lai tiếp diễn', [source, extra], [], options);
  assert.equal(answer.status, 'answered');
  assert.equal(answer.verification, 'đạt');
  assert.deepEqual(answer.sources.map(s => s.chunkId), ['41']);
  assert.ok(answer.evidence.every(e => e.chunkId === '41'));
  assert.deepEqual(f.counts(), { generated: 1, verified: 1 });
});

test('an unsupported or foreign proof cannot become a verified or cached answer', async () => {
  for (const settings of [
    { supported: false },
    { proofSources: sources => sources.map(s => ({ ...s, id: 'foreign' })) },
  ]) {
    const f = fixture(settings);
    for (let attempt = 0; attempt < 2; attempt++) {
      const answer = await f.ai.answer('tương lai tiếp diễn', [source], [], options);
      assert.notEqual(answer.verification, 'đạt');
      assert.equal(answer.sources.length, 0);
    }
    assert.equal(f.counts().generated, 2, 'unverified responses must not be cached');
  }
});
