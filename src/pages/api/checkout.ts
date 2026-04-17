import type { APIRoute } from 'astro';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../../db';
import { gameServer } from '../../db/schema';
import { auth } from '../../lib/auth';
import { getPlanBySlug, getPriceIdForPlan, getDefaultPlan } from '../../lib/plans';
import { ensureStripeCustomerIdForUser } from '../../lib/stripe-customer';
import { stripePriceIdEnvName } from '../../lib/stripe-mode';
import { getPublicSiteUrl, getStripe } from '../../lib/stripe-server';

export const prerender = false;

const bodySchema = z.object({
	serverName: z.string().min(2).max(64),
	planSlug: z.string().min(1).max(32).optional(),
});

export const POST: APIRoute = async ({ request }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user) {
		return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
	}

	let parsed: z.infer<typeof bodySchema>;
	try {
		parsed = bodySchema.parse(await request.json());
	} catch {
		return new Response(JSON.stringify({ error: 'Invalid body' }), { status: 400 });
	}

	const plan =
		(parsed.planSlug && getPlanBySlug(parsed.planSlug)) || getDefaultPlan();

	const priceId = getPriceIdForPlan(plan);
	if (!priceId) {
		return new Response(
			JSON.stringify({
				error: `No plan price configured for "${plan.slug}". Set ${stripePriceIdEnvName(plan.slug)} in .env.`,
			}),
			{ status: 503, headers: { 'content-type': 'application/json' } },
		);
	}

	const gameServerId = randomUUID();
	const eggId = process.env.PTERODACTYL_DEFAULT_EGG_ID
		? Number(process.env.PTERODACTYL_DEFAULT_EGG_ID)
		: null;
	const nestId = process.env.PTERODACTYL_DEFAULT_NEST_ID
		? Number(process.env.PTERODACTYL_DEFAULT_NEST_ID)
		: null;

	await getDb().insert(gameServer).values({
		id: gameServerId,
		userId: session.user.id,
		name: parsed.serverName,
		planSlug: plan.slug,
		status: 'pending',
		memoryMb: plan.memoryMb,
		diskMb: plan.diskMb,
		pterodactylUserId: null,
		pterodactylServerId: null,
		subscriptionId: null,
		eggId,
		nestId,
		dockerImage: process.env.PTERODACTYL_DEFAULT_DOCKER_IMAGE ?? null,
	});

	const customerId = await ensureStripeCustomerIdForUser(
		session.user.id,
		session.user.email,
	);
	const stripe = getStripe();
	const base = getPublicSiteUrl();

	const checkoutSession = await stripe.checkout.sessions.create({
		mode: 'subscription',
		customer: customerId,
		line_items: [{ price: priceId, quantity: 1 }],
		success_url: `${base}/dashboard?checkout=success`,
		cancel_url: `${base}/pricing`,
		metadata: {
			userId: session.user.id,
			gameServerId,
			planSlug: plan.slug,
		},
		subscription_data: {
			metadata: {
				userId: session.user.id,
				gameServerId,
				planSlug: plan.slug,
			},
		},
	});

	return new Response(
		JSON.stringify({ url: checkoutSession.url, gameServerId }),
		{
			status: 200,
			headers: { 'content-type': 'application/json' },
		},
	);
};
