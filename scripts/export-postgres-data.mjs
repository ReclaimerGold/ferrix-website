#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const outPath =
	process.argv[2] ?? path.join(process.cwd(), 'tmp', 'postgres-export.json');
const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is required for export.');
	process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
const tables = [
	'user',
	'session',
	'account',
	'verification',
	'stripe_customer',
	'subscription',
	'game_server',
	'audit_log',
	'stripe_event',
];

await fs.mkdir(path.dirname(outPath), { recursive: true });

try {
	const data = {};
	for (const table of tables) {
		const { rows } = await pool.query(`SELECT * FROM "${table}"`);
		data[table] = rows;
	}
	await fs.writeFile(outPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
	console.log(`Exported ${tables.length} tables to ${outPath}`);
} finally {
	await pool.end();
}
