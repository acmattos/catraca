// Host-side orchestration. Uses only Node built-ins: no `npm install` on the host.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));

let interrupted = false;
// Ctrl-C reaches the child processes too; staying alive lets the cleanup run.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    interrupted = true;
  });
}

/** Runs `docker compose` with inherited output and returns its exit code. */
export function compose(...args) {
  return new Promise((resolve) => {
    const child = spawn('docker', ['compose', ...args], { cwd: root, stdio: 'inherit' });
    child.on('error', (error) => {
      console.error(`cannot run docker compose: ${error.message}`);
      resolve(127);
    });
    child.on('close', (code) => resolve(code ?? 1));
  });
}

export class StepError extends Error {
  constructor(title, code) {
    super(`step "${title}" exited with code ${code}`);
    this.code = code || 1;
  }
}

/** Like `compose`, but stops the script on a non-zero exit code. */
export async function step(title, ...args) {
  if (interrupted) throw new StepError(title, 130);
  console.log(`\n==> ${title}`);
  const code = await compose(...args);
  if (code !== 0 || interrupted) throw new StepError(title, code || 130);
}

function runningServices() {
  const result = spawnSync('docker', ['compose', 'ps', '--status', 'running', '--services'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new StepError(`docker compose ps: ${result.stderr || result.error?.message}`, 1);
  }
  return result.stdout.split('\n').filter(Boolean);
}

export const testRun = ['--profile', 'test', 'run', '--rm', '-T', 'test'];

/**
 * Runs `work` against the test profile and leaves the project as it was found:
 * test containers are always removed, and nothing that was stopped stays up.
 * The database volume is never removed.
 */
export async function withTestProfile(work) {
  let before;
  let exitCode = 0;
  try {
    before = runningServices();
    await work();
  } catch (error) {
    if (!(error instanceof StepError)) throw error;
    console.error(`\n${error.message}`);
    exitCode = error.code;
  }

  if (before !== undefined) {
    console.log('\n==> remove test containers');
    let code;
    if (before.length === 0) {
      code = await compose('--profile', 'test', 'down', '--remove-orphans');
    } else {
      code = await compose('--profile', 'test', 'rm', '--stop', '--force', 'app-test', 'worker-test', 'test', 'e2e');
      if (!before.includes('db')) code ||= await compose('rm', '--stop', '--force', 'db');
    }
    exitCode ||= code;
  }
  return exitCode;
}
