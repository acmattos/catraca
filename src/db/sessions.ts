import type { Queryable } from './queryable.js';
import type { User } from './users.js';

export async function insertSession(
  db: Queryable,
  tokenHash: string,
  userId: string,
  ttlSeconds: number,
): Promise<void> {
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, clock_timestamp() + make_interval(secs => $3))`,
    [tokenHash, userId, ttlSeconds],
  );
}

export async function findSessionUser(db: Queryable, tokenHash: string): Promise<User | null> {
  const { rows } = await db.query<User>(
    `SELECT u.id, u.name, u.email, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > clock_timestamp()`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function deleteSession(db: Queryable, tokenHash: string): Promise<void> {
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}
