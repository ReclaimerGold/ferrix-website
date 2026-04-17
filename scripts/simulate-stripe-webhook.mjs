#!/usr/bin/env node
/**
 * Local dev helper: simulate a successful Stripe checkout for a given user + plan
 * by inserting the same rows the real webhook would create.
 *
 * Example:
 *   npm run stripe:simulate -- --email user@ferrix.test --plan pro --name "Creeper Cove"
 *   npm run stripe:simulate -- --email user@ferrix.test --plan starter --panel-id 4242
 *
 * Flags:
 *   --email <addr>     (required) user to attach the server to
 *   --plan <slug>      (default: starter) plan slug from src/lib/plans.ts
 *   --name <str>       server display name (default: "<Plan> server")
 *   --panel-id <num>   fake pterodactyl server id (default: none → leaves status=pending)
 *   --status <str>     subscription status (default: active)
 *
 * NEVER enable or expose this in production. It bypasses Stripe signature verification
 * and creates real rows in your DB.
 *
 * For real Stripe integration testing, use STRIPE_MODE=test, test Price IDs, and
 * Stripe test cards (see README "Testing the Stripe gateway") instead of this script.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

if (process.env.NODE_ENV === 'production') {
	console.error('Refusing to run in NODE_ENV=production.');
	process.exit(1);
}

function parseArgs(argv) {
	const out = {};
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a.startsWith('--')) {
			const key = a.slice(2);
			const next = argv[i + 1];
			if (!next || next.startsWith('--')) {
				out[key] = true;
			} else {
				out[key] = next;
				i++;
			}
		}
	}
	return out;
}

const args = parseArgs(process.argv.slice(2));
const email = args.email;
const planSlug = args.plan ?? 'starter';
const panelId = args['panel-id'] ? Number(args['panel-id']) : null;
const subStatus = args.status ?? 'active';
const providedName = typeof args.name === 'string' ? args.name : null;

if (!email) {
	console.error('Usage: simulate-stripe-webhook.mjs --email <addr> [--plan <slug>] [--name <str>] [--panel-id <num>] [--status <str>]');
	process.exit(1);
}

// Keep in sync with src/lib/plans.ts so this tool works without the TS loader.
const PLAN_DEFAULTS = {
	starter: { label: 'Starter', memoryMb: 4096, diskMb: 20480 },
	pro: { label: 'Pro', memoryMb: 8192, diskMb: 51200 },
	elite: { label: 'Elite', memoryMb: 16384, diskMb: 102400 },
};
const plan = PLAN_DEFAULTS[planSlug];
if (!plan) {
	console.error(`Unknown plan "${planSlug}". Known: ${Object.keys(PLAN_DEFAULTS).join(', ')}`);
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
	const { rows: users } = await pool.query(
		'SELECT id, email FROM "user" WHERE email = $1 LIMIT 1',
		[email],
	);
	const row = users[0];
	if (!row) {
		console.error(`No user found with email ${email}. Register first.`);
		process.exit(1);
	}

	const subId = randomUUID();
	const stripeSubId = `sim_sub_${Date.now().toString(36)}`;
	const gameServerId = randomUUID();
	const serverName = providedName ?? `${plan.label} server`;
	const serverStatus = panelId != null ? 'active' : 'pending';

	await pool.query(
		`INSERT INTO subscription (id, "userId", "stripeSubscriptionId", status, "priceId", "currentPeriodEnd")
		 VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '30 days')`,
		[subId, row.id, stripeSubId, subStatus, `price_sim_${planSlug}`],
	);

	await pool.query(
		`INSERT INTO game_server
			(id, "userId", "subscriptionId", name, "planSlug", status, "pterodactylServerId", "memoryMb", "diskMb", "dockerImage")
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		[
			gameServerId,
			row.id,
			subId,
			serverName,
			planSlug,
			serverStatus,
			panelId,
			plan.memoryMb,
			plan.diskMb,
			process.env.PTERODACTYL_DEFAULT_DOCKER_IMAGE ?? 'ghcr.io/pterodactyl/yolks:java_21',
		],
	);

	await pool.query(
		`INSERT INTO audit_log (id, "actorUserId", action, details)
		 VALUES ($1, $2, $3, $4)`,
		[
			randomUUID(),
			null,
			'dev.stripe.simulated',
			JSON.stringify({ gameServerId, subscriptionId: subId, email, planSlug }),
		],
	);

	console.log('Simulated checkout complete:');
	console.log('  user             ', row.email);
	console.log('  plan             ', planSlug, `(${plan.memoryMb}MB / ${plan.diskMb}MB)`);
	console.log('  subscription     ', subId, `(${subStatus})`);
	console.log('  stripe_sub_id    ', stripeSubId);
	console.log('  game_server      ', gameServerId, `(${serverStatus})`);
	if (panelId != null) console.log('  pterodactyl id   ', panelId);
}

main()
	.catch((e) => {
		console.error(e);
		process.exit(1);
	})
	.finally(async () => {
		await pool.end();
	});
