import type { Pool, PoolClient } from 'pg';

/** A query can run on the pool or inside a transaction. */
export type Queryable = Pool | PoolClient;
