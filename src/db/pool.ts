import pg from 'pg';

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5_000 });
  // An idle connection dropped by the server must not crash the process.
  pool.on('error', (error) => console.error(`database connection lost: ${error.message}`));
  return pool;
}
