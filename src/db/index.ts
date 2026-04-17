import 'dotenv/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';
import { getPoolConfig } from './pool-config';

export type AppDatabase = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
	db?: AppDatabase;
	pool?: pg.Pool;
};

export function getDb(): AppDatabase {
	if (!globalForDb.db) {
		globalForDb.pool ??= new pg.Pool(getPoolConfig());
		globalForDb.db = drizzle(globalForDb.pool, { schema });
	}
	return globalForDb.db;
}

export async function closeDb(): Promise<void> {
	await globalForDb.pool?.end();
	globalForDb.pool = undefined;
	globalForDb.db = undefined;
}
