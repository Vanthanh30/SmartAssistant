import test from 'node:test';
import assert from 'node:assert/strict';
import { selectedWindows, workload } from '../src/features/studyCalendar/chatPlan.js';

test('day controls preserve Monday/Sunday and exact time values in the scheduling payload', () => {
  const selection = { days: [7, 1, 1], start: '19:15', end: '20:30' };
  assert.deepEqual(selectedWindows(selection), [
    { day: 1, start: '19:15', end: '20:30' },
    { day: 7, start: '19:15', end: '20:30' },
  ]);
  assert.deepEqual(selection.days, [7, 1, 1]);
  assert.deepEqual(selectedWindows({ days: [5], start: '23:00', end: '01:00' }), [
    { day: 5, start: '23:00', end: '01:00' },
  ]);
});

test('empty days and incomplete or invalid time ranges cannot advance the schedule', () => {
  const valid = { days: [1], start: '19:00', end: '21:00' };
  for (const patch of [
    { days: [] },
    { days: [0] },
    { days: [8] },
    { start: '' },
    { start: '24:00' },
    { end: '20:60' },
    { end: '19:00' },
  ])
    assert.throws(() => selectedWindows({ ...valid, ...patch }));
});

test('numeric workload values are preserved without extracting numbers from prose', () => {
  assert.deepEqual(workload({ sessions: '4', duration: '75' }), {
    sessions: 4,
    duration: 75,
    goal: 'Học toàn bộ tài liệu',
  });
  for (const sessions of ['', '0', '1.5', '30'])
    assert.throws(() => workload({ sessions, duration: '75' }));
});
