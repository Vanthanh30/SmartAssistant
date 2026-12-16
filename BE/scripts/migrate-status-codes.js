import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/config/db.js';
import { assertDatabaseSchema } from '../src/config/schema.js';
import { verifyIntegrity } from '../database/schema-contract/verify.js';
import { statusDefinitions, statusTables } from '../src/helpers/statusCodes.js';

const config = loadConfig();
const apply = process.argv.includes('--apply');
if (process.argv.slice(2).some((arg) => !['--apply', '--check'].includes(arg)))
  throw new Error('Use --check (default) or --apply');
if (
  config.NODE_ENV !== 'development' ||
  config.DB_SCHEMA_VERSION !== 16 ||
  !['localhost', '127.0.0.1', '::1'].includes(config.DB_HOST) ||
  !['smartassistant', 'tro_ly_hoc_tap'].includes(config.DB_NAME.toLowerCase())
)
  throw new Error('LOCAL_DEV_TARGET_REQUIRED');

const pool = createPool(config);
const db = await pool.getConnection();
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
let locked = false;
let backupFile;
try {
  const [[lock]] = await db.query("SELECT GET_LOCK('study_assistant_status_codes', 10) acquired");
  assert.equal(Number(lock.acquired), 1, 'STATUS_MIGRATION_BUSY');
  locked = true;
  const [[{ tables }]] = await db.query(
    "SELECT COUNT(*) tables FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'",
  );
  assert.equal(Number(tables), 16, 'UNEXPECTED_DATABASE_SCHEMA');
  const snapshots = [];
  for (const spec of statusTables) {
    const [ddl] = await db.query(`SHOW CREATE TABLE \`${spec.table}\``);
    const createTable = ddl[0]['Create Table'];
    const [rows] = await db.query(`SELECT \`${spec.primary}\`, trang_thai FROM \`${spec.table}\``);
    const definitions = spec.states.map((api) => statusDefinitions[api]);
    const allowed = new Set(definitions.flat());
    assert.ok(
      rows.every((row) => allowed.has(row.trang_thai)),
      `${spec.table}: UNKNOWN_STATUS`,
    );
    const defaultCode = statusDefinitions[spec.default][0];
    const statusColumn = createTable
      .split('\n')
      .find((line) => line.trimStart().startsWith('`trang_thai` '));
    const statusConstraint = spec.check
      ? createTable.split('\n').find((line) => line.includes(`CONSTRAINT \`${spec.check}\` CHECK`))
      : statusColumn;
    assert.ok(statusColumn && statusConstraint, `${spec.table}: STATUS_SCHEMA_MISSING`);
    const finished =
      !definitions.some(([, legacy]) => statusConstraint.includes(quote(legacy))) &&
      statusColumn.includes(`DEFAULT ${quote(defaultCode)}`) &&
      rows.every((row) => definitions.some(([code]) => row.trang_thai === code));
    snapshots.push({ ...spec, definitions, createTable, rows, finished });
  }
  const summary = snapshots.map(({ table, rows, finished }) => ({
    table,
    rows: rows.length,
    migrated: finished,
  }));
  if (!apply || snapshots.every((item) => item.finished)) {
    if (snapshots.every((item) => item.finished)) await assertDatabaseSchema(db);
    console.log(
      JSON.stringify({
        applied: false,
        complete: snapshots.every((item) => item.finished),
        tables: summary,
      }),
    );
  } else {
    const directory = new URL('../.cache/status-code-migration/', import.meta.url);
    await mkdir(directory, { recursive: true });
    backupFile = fileURLToPath(
      new URL(`status-backup-${new Date().toISOString().replaceAll(':', '-')}.json`, directory),
    );
    // Backup contains DDL and primary key/status pairs only, no credentials or document contents.
    await writeFile(
      backupFile,
      JSON.stringify(
        { database: config.DB_NAME, capturedAt: new Date().toISOString(), tables: snapshots },
        null,
        2,
      ),
      { flag: 'wx' },
    );

    // MySQL DDL commits implicitly. Widen first so an interrupted migration can be rerun
    // and the data conversion itself can remain one transaction across all eight tables.
    for (const spec of snapshots.filter((item) => !item.finished)) {
      const codes = spec.definitions.map(([code]) => code);
      const both = [...codes, ...spec.definitions.map(([, legacy]) => legacy)];
      const defaultCode = statusDefinitions[spec.default][0];
      const type = spec.type === 'ENUM' ? `ENUM(${both.map(quote).join(',')})` : spec.type;
      const clauses = [`MODIFY COLUMN trang_thai ${type} NOT NULL DEFAULT ${quote(defaultCode)}`];
      if (spec.check) {
        clauses.push(`DROP CHECK \`${spec.check}\``);
        clauses.push(
          `ADD CONSTRAINT \`${spec.check}\` CHECK (trang_thai IN (${both.map(quote).join(',')}))`,
        );
      }
      await db.query(`ALTER TABLE \`${spec.table}\` ${clauses.join(', ')}`);
    }
    await db.beginTransaction();
    try {
      for (const spec of snapshots) {
        const cases = spec.definitions
          .map(([code, legacy]) => `WHEN ${quote(legacy)} THEN ${quote(code)}`)
          .join(' ');
        await db.query(
          `UPDATE \`${spec.table}\` SET trang_thai = CASE trang_thai ${cases} ELSE trang_thai END WHERE trang_thai IN (${spec.definitions.map(([, legacy]) => quote(legacy)).join(',')})`,
        );
      }
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    for (const spec of snapshots.filter((item) => !item.finished)) {
      const codes = spec.definitions.map(([code]) => code);
      if (spec.check) {
        await db.query(
          `ALTER TABLE \`${spec.table}\` DROP CHECK \`${spec.check}\`, ADD CONSTRAINT \`${spec.check}\` CHECK (trang_thai IN (${codes.map(quote).join(',')}))`,
        );
      } else {
        await db.query(
          `ALTER TABLE \`${spec.table}\` MODIFY COLUMN trang_thai ENUM(${codes.map(quote).join(',')}) NOT NULL DEFAULT ${quote(statusDefinitions[spec.default][0])}`,
        );
      }
    }
    for (const spec of snapshots) {
      const [current] = await db.query(
        `SELECT \`${spec.primary}\`, trang_thai FROM \`${spec.table}\``,
      );
      assert.equal(current.length, spec.rows.length, `${spec.table}: ROW_COUNT_CHANGED`);
      const after = new Map(current.map((row) => [String(row[spec.primary]), row.trang_thai]));
      for (const row of spec.rows) {
        const code = spec.definitions.find((pair) => pair.includes(row.trang_thai))[0];
        assert.equal(after.get(String(row[spec.primary])), code, `${spec.table}: STATUS_MISMATCH`);
      }
    }
    await assertDatabaseSchema(db);
    await verifyIntegrity(db);
    console.log(
      JSON.stringify({
        applied: true,
        complete: true,
        backupFile,
        tables: summary.map((item) => ({ ...item, migrated: true })),
      }),
    );
  }
} catch (error) {
  if (backupFile)
    console.error(
      `Status backup: ${backupFile}. The migration can be rerun after correcting the error.`,
    );
  throw error;
} finally {
  if (locked) await db.query("SELECT RELEASE_LOCK('study_assistant_status_codes')");
  db.release();
  await pool.end();
}
