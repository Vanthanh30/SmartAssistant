import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectedCalendarSources,
  scopedSession,
  lessonWithinSelectedSources,
} from '../src/modules/studyCalendar/studyScope.js';
import { studyCalendarRequestSchemas } from '../src/modules/studyCalendar/requestSchema.js';
import { sharedLearningOutlines } from '../src/modules/learning/outlineService.js';

const fp = 'a'.repeat(64),
  unit = 'b'.repeat(24);
const session = {
  requestId: 'a28bfd79-fce0-4bd0-9df8-f214ff63f230',
  courseId: '25',
  title: 'Bổ trợ',
  goal: 'Giữ mục tiêu người dùng',
  start: '2026-12-07T12:00:00.000Z',
  end: '2026-12-07T13:00:00.000Z',
  documentId: '2',
  pageFrom: 1,
  pageTo: 4,
  reminderMinutes: 10,
};

test('selected units exclude intervening/unselected passages and preserve original sources', () => {
  const content = 'First selected passage.\n\nUNSELECTED MATERIAL.\n\nSecond selected passage.';
  const second = content.indexOf('Second');
  const sources = [
    { documentId: '2', chunkId: '31', content, pageFrom: 1, pageTo: 4 },
    {
      documentId: '3',
      chunkId: '34',
      content: 'A supplementary selected passage.',
      pageFrom: 2,
      pageTo: 3,
    },
    {
      documentId: '4',
      chunkId: '40',
      content: 'Another document, not selected.',
      pageFrom: 1,
      pageTo: 1,
    },
  ];
  const nodes = [
    {
      origins: [
        { documentId: '2', chunkId: '31', start: 0, end: 23, pageFrom: 1, pageTo: 1 },
        {
          documentId: '2',
          chunkId: '31',
          start: second,
          end: content.length,
          pageFrom: 4,
          pageTo: 4,
        },
        {
          documentId: '3',
          chunkId: '34',
          start: 0,
          end: sources[1].content.length,
          pageFrom: 2,
          pageTo: 3,
        },
      ],
    },
  ];
  const before = structuredClone(sources);
  const selected = selectedCalendarSources(sources, nodes);
  assert.equal(selected.length, 2);
  assert.ok(selected[0].content.includes('First') && selected[0].content.includes('Second'));
  assert.ok(!selected.some((source) => source.content.includes('UNSELECTED')));
  assert.deepEqual(sources, before);
  assert.equal(selectedCalendarSources(sources, null), sources);
});

test('calendar schemas use configured document limits and validate selected outline scope', () => {
  const schemas = studyCalendarRequestSchemas({ MAX_DOCUMENTS_PER_COURSE: 15 });
  const scope = {
    documentIds: Array.from({ length: 12 }, (_, i) => String(i + 1)),
    outlineFingerprint: fp,
    unitIds: [unit],
  };
  assert.ok(schemas.session.safeParse({ ...session, studyScope: scope }).success);
  assert.ok(
    !schemas.session.safeParse({
      ...session,
      studyScope: { ...scope, documentIds: [...scope.documentIds, '13', '14', '15', '16'] },
    }).success,
  );
  for (const invalid of [
    { documentIds: ['2'], unitIds: [unit] },
    { documentIds: ['2'], outlineFingerprint: fp },
    { documentIds: ['2'], unitIds: [], outlineFingerprint: fp },
    { documentIds: ['2', '2'] },
    { documentIds: ['2'], pageRange: { from: 4, to: 1 } },
    { documentIds: ['2', '3'], pageRange: { from: 1, to: 2 } },
    { documentIds: ['2'], unitIds: [unit], outlineFingerprint: fp, pageRange: { from: 1, to: 2 } },
  ])
    assert.ok(
      !schemas.session.safeParse({ ...session, studyScope: invalid }).success,
      JSON.stringify(invalid),
    );
  assert.ok(
    schemas.session.safeParse(session).success,
    'legacy single-document sessions still work',
  );
  assert.ok(
    schemas.session.safeParse({
      ...session,
      studyScope: { documentIds: ['2'], pageRange: { from: 2, to: 3 } },
    }).success,
  );
  assert.ok(!schemas.session.safeParse({ ...session, courseId: null, studyScope: scope }).success);
});

test('weekly planning carries the same multi-document unit selection', () => {
  const schema = studyCalendarRequestSchemas().plan;
  const plan = {
    week: '2026-12-07',
    goals: [
      {
        courseId: '25',
        goal: 'Bổ trợ',
        sessions: 2,
        duration: 60,
        priority: 'normal',
        documentId: '2',
        documentIds: ['2', '3'],
        pageFrom: 1,
        pageTo: 4,
        unitIds: [unit],
        outlineFingerprint: fp,
      },
    ],
    free: [{ day: 1, start: '19:00', end: '22:00' }],
    busy: [],
    exceptions: [],
    maxSessionsPerDay: 2,
    maxMinutesPerDay: 180,
  };
  const parsed = schema.parse(plan);
  assert.deepEqual(parsed.goals[0].unitIds, [unit]);
  assert.deepEqual(parsed.goals[0].documentIds, ['2', '3']);
});

test('a manual session generates one lesson while keeping custom title and goal', async () => {
  const input = {
    ...session,
    studyScope: { documentIds: ['2', '3'], unitIds: [unit], outlineFingerprint: fp },
  };
  const sources = [{ documentId: '3', chunkId: '34', content: 'Chosen supplementary text.' }];
  let calls = 0;
  const prepared = await scopedSession(input, sources, async (goal, selected) => {
    calls++;
    assert.equal(goal.sessions, 1);
    assert.equal(goal.duration, 60);
    assert.equal(goal.fullCoverageRequired, true);
    assert.equal(selected, sources);
    return [
      { lesson: { resources: [{ documentId: '3', pageFrom: 2, pageTo: 3, chunkIds: ['34'] }] } },
    ];
  });
  assert.equal(calls, 1);
  assert.equal(prepared.title, session.title);
  assert.equal(prepared.goal, session.goal);
  assert.equal(prepared.documentId, '3');
  assert.deepEqual(prepared.studyScope, input.studyScope);
});

test('invalid AI-session durations are rejected before calling the planner', async () => {
  for (const minutes of [0, 10, 181, 60.5]) {
    const input = {
      ...session,
      end: new Date(+new Date(session.start) + minutes * 60000).toISOString(),
    };
    await assert.rejects(
      scopedSession(input, [], () => assert.fail('must not generate')),
      { code: 'LESSON_DURATION' },
    );
  }
});

test('calendar and study-set routes share outline identities, isolated by pool and configuration', () => {
  const pool = {},
    config = {};
  assert.equal(sharedLearningOutlines(pool, config), sharedLearningOutlines(pool, config));
  assert.notEqual(sharedLearningOutlines(pool, config), sharedLearningOutlines({}, config));
  assert.notEqual(sharedLearningOutlines(pool, config), sharedLearningOutlines(pool, {}));
});

test('confirmed resources cannot add an unselected document, chunk or page', () => {
  const sources = [{ documentId: '2', chunkId: '31', pageFrom: 2, pageTo: 3 }];
  const resource = { documentId: '2', chunkIds: ['31'], pageFrom: 2, pageTo: 3 };
  assert.ok(lessonWithinSelectedSources({ resources: [resource] }, sources));
  for (const changed of [{ documentId: '3' }, { chunkIds: ['32'] }, { pageFrom: 1 }, { pageTo: 4 }])
    assert.ok(!lessonWithinSelectedSources({ resources: [{ ...resource, ...changed }] }, sources));
  assert.ok(!lessonWithinSelectedSources(null, sources));
});
