import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is required for migrations.');
	process.exit(1);
}

const sslMode = process.env.DATABASE_SSL?.toLowerCase();
let ssl = false;
if (sslMode === 'true' || sslMode === 'require') {
	ssl = { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
}

const maxAttempts = Number(process.env.DATABASE_MIGRATE_MAX_ATTEMPTS ?? 30);
const delayMs = Number(process.env.DATABASE_MIGRATE_RETRY_MS ?? 1000);

/** Matches the handful of transient errors we see before a freshly-started Postgres accepts real queries. */
function isTransient(err) {
	const msg = (err?.message ?? String(err ?? '')).toLowerCase();
	const code = err?.code ?? err?.cause?.code;
	return (
		msg.includes('connection terminated') ||
		msg.includes('econnrefused') ||
		msg.includes('enotfound') ||
		msg.includes('etimedout') ||
		msg.includes('getaddrinfo') ||
		msg.includes('the database system is starting up') ||
		code === 'ECONNREFUSED' ||
		code === 'ENOTFOUND' ||
		code === 'ETIMEDOUT' ||
		code === '57P03'
	);
}

async function ping() {
	const probe = new pg.Pool({
		connectionString: url,
		ssl,
		connectionTimeoutMillis: 5_000,
		max: 1,
	});
	try {
		const c = await probe.connect();
		await c.query('SELECT 1');
		c.release();
	} finally {
		await probe.end();
	}
}

let lastErr;
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
	try {
		await ping();
		break;
	} catch (e) {
		lastErr = e;
		if (!isTransient(e) || attempt === maxAttempts) {
			console.error(`\nCould not reach Postgres after ${attempt} attempt(s).`);
			console.error(e);
			process.exit(1);
		}
		if (attempt === 1 || attempt % 5 === 0) {
			console.log(`Waiting for Postgres… (attempt ${attempt}/${maxAttempts})`);
		}
		await new Promise((r) => setTimeout(r, delayMs));
	}
}

const pool = new pg.Pool({
	connectionString: url,
	ssl,
	connectionTimeoutMillis: Number(process.env.DATABASE_CONNECTION_TIMEOUT_MS ?? 15_000),
	max: 1,
});
const db = drizzle(pool);

try {
	await migrate(db, { migrationsFolder: path.join(root, 'drizzle') });
	console.log('Migrations applied.');
} catch (e) {
	console.error(
		'\nMigration failed. Check:\n',
		'  • Postgres is running and reachable (DATABASE_URL host must match where Postgres listens — use 127.0.0.1 if localhost is flaky).\n',
		'  • DATABASE_SSL=false for typical local Postgres; true for Neon/Supabase/RDS.\n',
		'  • User/password/database exist.\n',
	);
	console.error(e);
	process.exit(1);
} finally {
	await pool.end();
}
