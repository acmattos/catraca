import { existsSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { root, step, testRun, withTestProfile } from './lib.mjs';

const [argument, ...extra] = process.argv.slice(2);
const file = argument && relative(root, resolve(root, argument)).split(sep).join('/');

if (
  extra.length > 0 ||
  !file ||
  !/^tests\/(unit|integration)\/[\w./-]+\.test\.ts$/.test(file) ||
  !existsSync(resolve(root, file))
) {
  console.error('usage: npm run test:file -- tests/(unit|integration)/<name>.test.ts');
  process.exit(2);
}

process.exitCode = await withTestProfile(async () => {
  await step('build test image', '--profile', 'test', 'build', 'test');
  await step('start database', 'up', '--detach', '--wait', 'db');
  await step(
    'recreate test database',
    ...testRun,
    'node',
    'dist/db/reset-test-databases.js',
    'catraca_test',
  );
  await step(file, ...testRun, 'npm', 'test', '--', file);
});
