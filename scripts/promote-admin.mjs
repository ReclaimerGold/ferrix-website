#!/usr/bin/env node
/**
 * Admin role management CLI.
 *
 * Usage:
 *   npm run admin:promote -- <email>         # flip role → admin
 *   npm run admin:promote -- --demote <email># flip role → customer
 *   npm run admin:promote -- --list          # show all admins
 */
import 'dotenv/config';
import pg from 'pg';

function parseArgs(argv) {
	const out = { flags: new Set(), positional: [] };
	for (const a of argv) {
		if (a.startsWith('--')) out.flags.add(a.slice(2));
		else out.positional.push(a);
	}
	return out;
}

const { flags, positional } = parseArgs(process.argv.slice(2));
const wantList = flags.has('list');
const wantDemote = flags.has('demote');
const email = positional[0];

if (!wantList && !email) {
	console.error('Usage:');
	console.error('  node scripts/promote-admin.mjs <email>');
	console.error('  node scripts/promote-admin.mjs --demote <email>');
	console.error('  node scripts/promote-admin.mjs --list');
	process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is required.');
	process.exit(1);
}

const sslMode = process.env.DATABASE_SSL?.toLowerCase();
let ssl = false;
if (sslMode === 'true' || sslMode === 'require') {
	ssl = { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' };
}

const pool = new pg.Pool({ connectionString: url, ssl, max: 1 });

async function main() {
	if (wantList) {
		const { rows } = await pool.query(
			'SELECT id, email, name, role, "createdAt" FROM "user" WHERE role = $1 ORDER BY "createdAt" ASC',
			['admin'],
		);
		if (rows.length === 0) {
			console.log('No admins yet. Run:  npm run admin:promote -- you@example.com');
			return;
		}
		console.log(`Admins (${rows.length}):`);
		for (const r of rows) {
			console.log(`  ${r.email.padEnd(32)}  ${r.name ?? ''}  (id=${r.id.slice(0, 8)}…)`);
		}
		return;
	}

	const nextRole = wantDemote ? 'customer' : 'admin';
	const verb = wantDemote ? 'Demoted' : 'Promoted';

	const res = await pool.query(
		'UPDATE "user" SET role = $1, "updatedAt" = NOW() WHERE email = $2 RETURNING id, email, role',
		[nextRole, email],
	);
	if (res.rowCount === 0) {
		console.error(`No user found with email ${email}. Register first, then re-run this script.`);
		process.exit(1);
	}
	const r = res.rows[0];
	console.log(`${verb} ${r.email} (id=${r.id}) → role=${r.role}.`);
}

main()
	.catch((e) => {
		console.error('Failed:', e);
		process.exit(1);
	})
	.finally(async () => {
		await pool.end();
	});
