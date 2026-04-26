import { randomUUID } from 'node:crypto';
import { auditLog, db, eq, gameServer, subscription, user } from 'astro:db';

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
			if (!next || next.startsWith('--')) out[key] = true;
			else {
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
	console.error(
		'Usage: simulate-stripe-webhook-db.mjs --email <addr> [--plan <slug>] [--name <str>] [--panel-id <num>] [--status <str>]',
	);
	process.exit(1);
}

const PLAN_DEFAULTS = {
	starter: { label: 'Starter', memoryMb: 4096, diskMb: 20480 },
	pro: { label: 'Pro', memoryMb: 8192, diskMb: 51200 },
	elite: { label: 'Elite', memoryMb: 16384, diskMb: 102400 },
};
const plan = PLAN_DEFAULTS[planSlug];
if (!plan) {
	console.error(
		`Unknown plan "${planSlug}". Known: ${Object.keys(PLAN_DEFAULTS).join(', ')}`,
	);
	process.exit(1);
}

const users = await db
	.select({ id: user.id, email: user.email })
	.from(user)
	.where(eq(user.email, email))
	.limit(1);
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

await db.insert(subscription).values({
	id: subId,
	userId: row.id,
	stripeSubscriptionId: stripeSubId,
	status: subStatus,
	priceId: `price_sim_${planSlug}`,
	currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
});

await db.insert(gameServer).values({
	id: gameServerId,
	userId: row.id,
	subscriptionId: subId,
	name: serverName,
	planSlug,
	status: serverStatus,
	pterodactylServerId: panelId,
	memoryMb: plan.memoryMb,
	diskMb: plan.diskMb,
	dockerImage: process.env.PTERODACTYL_DEFAULT_DOCKER_IMAGE ?? 'ghcr.io/pterodactyl/yolks:java_21',
});

await db.insert(auditLog).values({
	id: randomUUID(),
	actorUserId: null,
	action: 'dev.stripe.simulated',
	details: { gameServerId, subscriptionId: subId, email, planSlug },
});

console.log('Simulated checkout complete:');
console.log('  user             ', row.email);
console.log(
	'  plan             ',
	planSlug,
	`(${plan.memoryMb}MB / ${plan.diskMb}MB)`,
);
console.log('  subscription     ', subId, `(${subStatus})`);
console.log('  stripe_sub_id    ', stripeSubId);
console.log('  game_server      ', gameServerId, `(${serverStatus})`);
if (panelId != null) console.log('  pterodactyl id   ', panelId);
