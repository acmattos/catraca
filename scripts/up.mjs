import { compose } from './lib.mjs';

const port = process.env.APP_PORT || '3100';
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  console.error('APP_PORT must be an integer between 1 and 65535');
  process.exit(2);
}

const code = await compose('up', '--detach', '--build', '--wait', '--wait-timeout', '180', 'app', 'worker');
if (code !== 0) {
  await compose('logs', '--tail', '50', 'db', 'app', 'worker');
  console.error('\nstartup did not complete (see the output above)');
  process.exit(code);
}

// Real readiness, seen from the host through the published port.
const url = `http://127.0.0.1:${port}/health`;
try {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  console.log(`\nGET ${url} -> ${response.status} ${await response.text()}`);
} catch (error) {
  console.error(`\nGET ${url} did not answer: ${error.cause?.message ?? error.message}`);
  process.exit(1);
}
console.log(`Catraca is ready at http://localhost:${port}`);
