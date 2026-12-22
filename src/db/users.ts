import type { Queryable } from './queryable.js';

export type Role = 'organizer' | 'participant';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface NewUser extends User {
  passwordHash: string;
}

/** Returns false when the e-mail is already taken: the UNIQUE constraint decides. */
export async function insertUser(db: Queryable, user: NewUser): Promise<boolean> {
  const { rowCount } = await db.query(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO NOTHING`,
    [user.id, user.name, user.email, user.passwordHash, user.role],
  );
  return rowCount === 1;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<NewUser | null> {
  const { rows } = await db.query<NewUser>(
    `SELECT id, name, email, role, password_hash AS "passwordHash" FROM users WHERE email = $1`,
    [email],
  );
  return rows[0] ?? null;
}
