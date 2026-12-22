import { hashPassword } from '../domain/identity/password.js';
import { newId } from '../domain/ids.js';
import type { SeedStep } from './seed.js';
import { insertUser, type Role } from './users.js';

/** Demo accounts, also listed in the README. Organizers only exist through this seed. */
export const SEED_ACCOUNTS: ReadonlyArray<{
  name: string;
  email: string;
  password: string;
  role: Role;
}> = [
  {
    name: 'Organizador A',
    email: 'organizer.a@catraca.test',
    password: 'organizer-a-password',
    role: 'organizer',
  },
  {
    name: 'Organizador B',
    email: 'organizer.b@catraca.test',
    password: 'organizer-b-password',
    role: 'organizer',
  },
  {
    name: 'Participante',
    email: 'participant@catraca.test',
    password: 'participant-password',
    role: 'participant',
  },
];

/** Idempotent: an account that already exists is left as it is. */
export const seedAccounts: SeedStep = async (client) => {
  for (const { password, ...account } of SEED_ACCOUNTS) {
    await insertUser(client, {
      ...account,
      id: newId('usr'),
      passwordHash: await hashPassword(password),
    });
  }
};
