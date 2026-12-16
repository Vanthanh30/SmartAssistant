import { join } from 'node:path';
import { readFile, mkdir, writeFile } from 'node:fs/promises';

export async function prepareStorage(config) {
  // Only the bounded pending-upload spool needs local media storage in schema v1.
  const owner = JSON.stringify({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
  });
  const binding = join(config.UPLOAD_DIR, '.storage-owner.json');
  await mkdir(join(config.UPLOAD_DIR, 'pending'), { recursive: true });
  try {
    await writeFile(binding, owner, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if ((await readFile(binding, 'utf8')) !== owner) throw new Error('STORAGE_DATABASE_MISMATCH');
}
