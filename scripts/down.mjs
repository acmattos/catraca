import { compose } from './lib.mjs';

// Stops everything this project started. The database volume is kept.
process.exitCode = await compose('--profile', 'test', 'down', '--remove-orphans');
