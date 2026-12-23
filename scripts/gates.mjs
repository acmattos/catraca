import { compose, step, testRun, withTestProfile } from './lib.mjs';

process.exitCode = await withTestProfile(async () => {
  await step('build images', '--profile', 'test', 'build');
  await step('start database', 'up', '--detach', '--wait', 'db');
  await step(
    'recreate test databases',
    ...testRun,
    'node',
    'dist/db/reset-test-databases.js',
    'catraca_test',
    'catraca_e2e',
  );
  await step('type check', ...testRun, 'npm', 'run', 'typecheck');
  await step('build', ...testRun, 'npm', 'run', 'build');
  await step('unit and integration tests (Vitest)', ...testRun, 'npm', 'test');
  try {
    await step(
      'start test application and worker',
      ...['--profile', 'test', 'up', '--detach', '--wait', 'app-test', 'worker-test'],
    );
    await step('browser tests (Playwright)', '--profile', 'test', 'run', '--rm', '-T', 'e2e');
  } catch (error) {
    await compose('--profile', 'test', 'logs', '--tail', '50', 'app-test', 'worker-test');
    throw error;
  }
});

console.log(process.exitCode === 0 ? '\ngates: OK' : `\ngates: NOT OK (exit ${process.exitCode})`);
