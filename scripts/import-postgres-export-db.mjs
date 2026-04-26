import fs from 'node:fs/promises';
import {
	account,
	auditLog,
	db,
	gameServer,
	session,
	stripeCustomer,
	stripeEvent,
	subscription,
	user,
	verification,
} from 'astro:db';

const sourcePath =
	process.argv[2] ?? `${process.cwd()}/tmp/postgres-export.json`;
const raw = await fs.readFile(sourcePath, 'utf8');
const payload = JSON.parse(raw);

function toDate(value) {
	if (!value) return null;
	return new Date(value);
}

const tables = [
	['stripe_event', stripeEvent],
	['audit_log', auditLog],
	['game_server', gameServer],
	['subscription', subscription],
	['stripe_customer', stripeCustomer],
	['verification', verification],
	['account', account],
	['session', session],
	['user', user],
];

for (const [name, table] of tables) {
	const rows = payload[name] ?? [];
	if (rows.length === 0) continue;
	const normalized = rows.map((row) => ({
		...row,
		createdAt: toDate(row.createdAt),
		updatedAt: toDate(row.updatedAt),
		expiresAt: toDate(row.expiresAt),
		receivedAt: toDate(row.receivedAt),
		currentPeriodEnd: toDate(row.currentPeriodEnd),
	}));
	await db.insert(table).values(normalized);
	console.log(`Imported ${rows.length} rows into ${name}`);
}
