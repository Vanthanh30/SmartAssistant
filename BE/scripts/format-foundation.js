import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Keep source and tooling on one format policy; SQL and runtime data stay outside it.
const scope = [
  'src/**/*.js',
  'scripts/**/*.js',
  'eslint.config.js',
  '.prettierrc.json',
  'package.json',
];
const mode = process.argv[2];
if (!['--write', '--check'].includes(mode)) throw new Error('Use --write or --check');
const result = spawnSync(
  process.execPath,
  [
    fileURLToPath(new URL('../node_modules/prettier/bin/prettier.cjs', import.meta.url)),
    mode,
    ...scope,
  ],
  { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit' },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
