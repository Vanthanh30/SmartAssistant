import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/config/db.js';
import { withOwnerLock, transaction } from '../src/modules/studyCalendar/locks.js';
import { documentSourceSnapshot } from '../src/modules/documents/sourceSnapshot.js';
import {
  completeLessonSources,
  lessonTopicGaps,
  lessonTopicResources,
} from '../src/modules/studyCalendar/lessonTopicCoverage.js';
import { mergeLessonResources } from '../src/modules/studyCalendar/planCoverage.js';
import { lessonSchema } from '../src/modules/studyCalendar/lessonPlan.js';

const sessionId = process.argv.find((arg) => /^--session=\d+$/u.test(arg))?.split('=')[1];
assert.ok(sessionId, 'Use --session=<ID> [--apply]');
assert.ok(
  process.argv.slice(2).every((arg) => arg === '--apply' || arg === `--session=${sessionId}`),
  'Unknown argument',
);
const apply = process.argv.includes('--apply');
const config = loadConfig();
assert.equal(config.NODE_ENV, 'development');
assert.equal(config.DB_SCHEMA_VERSION, 16);
assert.ok(['localhost', '127.0.0.1', '::1'].includes(config.DB_HOST));
assert.ok(['smartassistant', 'tro_ly_hoc_tap'].includes(config.DB_NAME.toLowerCase()));
const pool = createPool(config);
try {
  const [[owner]] = await pool.execute(
    'SELECT p.ma_nguoi_dung FROM buoi_hoc b JOIN ke_hoach_hoc p USING(ma_ke_hoach) WHERE b.ma_buoi_hoc=?',
    [sessionId],
  );
  assert.ok(owner, 'Session not found');
  await withOwnerLock(pool, String(owner.ma_nguoi_dung), (db) =>
    transaction(db, async () => {
      const [[row]] = await db.execute(
        'SELECT b.*,p.ma_mon_hoc,p.ma_nguoi_dung,p.dieu_kien_hoc FROM buoi_hoc b JOIN ke_hoach_hoc p USING(ma_ke_hoach) WHERE b.ma_buoi_hoc=? AND p.ma_nguoi_dung=? FOR UPDATE',
        [sessionId, owner.ma_nguoi_dung],
      );
      assert.equal(row.trang_thai, 'DA_LEN_LICH', 'Only repair planned sessions');
      const before = row.dieu_kien_hoc.sessions?.[sessionId];
      assert.ok(before?.lesson?.resources?.length, 'Session has no structured lesson');
      assert.ok(
        !before.studyScope?.unitIds?.length && !before.studyScope?.pageRange,
        'Explicit user-selected origins/pages require a new scoped plan',
      );
      const sources = [];
      for (const id of new Set(before.lesson.resources.map((r) => r.ma_tai_lieu))) {
        const snapshot = await documentSourceSnapshot(
          db,
          String(row.ma_nguoi_dung),
          String(row.ma_mon_hoc),
          id,
          { lock: true },
        );
        sources.push(...snapshot.sources);
      }
      const gaps = lessonTopicGaps(before.lesson, sources);
      if (!gaps.length) {
        console.log(JSON.stringify({ sessionId, changed: false, alreadyComplete: true }));
        return;
      }
      const after = structuredClone(before);
      const selectedIds = before.lesson.resources.flatMap((r) => r.chunkIds);
      after.lesson.resources = lessonTopicResources(
        after.lesson.topics,
        sources,
        mergeLessonResources(completeLessonSources(after.lesson.topics, sources, selectedIds)),
      );
      lessonSchema.parse(after.lesson);
      assert.deepEqual(lessonTopicGaps(after.lesson, sources), []);
      const primary = after.lesson.resources.find((r) => r.ma_tai_lieu === String(row.ma_tai_lieu));
      assert.ok(primary);
      after.trang_bat_dau = primary.trang_bat_dau;
      after.trang_ket_thuc = primary.trang_ket_thuc;
      let backup;
      if (apply) {
        const directory = fileURLToPath(new URL('../.cache/session-topic-scope/', import.meta.url));
        await mkdir(directory, { recursive: true });
        backup = path.join(directory, `${sessionId}-${Date.now()}.json`);
        await writeFile(
          backup,
          JSON.stringify(
            {
              schemaVersion: 16,
              ma_buoi_hoc: sessionId,
              ma_ke_hoach: row.ma_ke_hoach,
              before,
              after,
            },
            null,
            2,
          ),
          { flag: 'wx' },
        );
        const jsonPath = `$.sessions."${sessionId}"`;
        const [updated] = await db.execute(
          'UPDATE ke_hoach_hoc SET dieu_kien_hoc=JSON_SET(dieu_kien_hoc,?,CAST(? AS JSON)) WHERE ma_ke_hoach=? AND ma_nguoi_dung=?',
          [jsonPath, JSON.stringify(after), row.ma_ke_hoach, row.ma_nguoi_dung],
        );
        assert.equal(updated.affectedRows, 1);
        const [[saved]] = await db.execute(
          'SELECT JSON_EXTRACT(dieu_kien_hoc,?) AS scope FROM ke_hoach_hoc WHERE ma_ke_hoach=?',
          [jsonPath, row.ma_ke_hoach],
        );
        assert.equal(saved.scope.trang_ket_thuc, after.trang_ket_thuc);
        assert.deepEqual(lessonTopicGaps(saved.scope.lesson, sources), []);
      }
      console.log(
        JSON.stringify({
          sessionId,
          applied: apply,
          missingTopics: gaps.map((g) => g.title),
          before: before.lesson.resources,
          after: after.lesson.resources,
          ...(backup ? { backup } : {}),
        }),
      );
    }),
  );
} finally {
  await pool.end();
}
