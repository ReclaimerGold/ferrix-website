import type { PoolConfig } from 'pg';

/**
 * Shared Postgres pool options. Local Postgres often needs explicit `ssl: false`
 * or connections drop mid-handshake ("Connection terminated unexpectedly").
 */
export function getPoolConfig(): PoolConfig {
	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) {
		throw new Error(
			'DATABASE_URL is not set. Copy .env.example to .env and configure DATABASE_URL.',
		);
	}

	const sslMode = process.env.DATABASE_SSL?.toLowerCase();
	let ssl: PoolConfig['ssl'] = false;
	if (sslMode === 'true' || sslMode === 'require') {
		ssl = { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
	}

	return {
		connectionString,
		ssl,
		max: Number(process.env.DATABASE_POOL_MAX ?? 10),
		connectionTimeoutMillis: Number(process.env.DATABASE_CONNECTION_TIMEOUT_MS ?? 15_000),
		idleTimeoutMillis: 30_000,
	};
}
