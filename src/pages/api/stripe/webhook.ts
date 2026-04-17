import type { APIRoute } from 'astro';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type Stripe from 'stripe';
import { getDb } from '../../../db';
import { gameServer, stripeEvent, subscription } from '../../../db/schema';
import { writeAudit } from '../../../lib/audit';
import { getStripeWebhookSecret } from '../../../lib/stripe-mode';
import { getStripe } from '../../../lib/stripe-server';
import { provisionGameServerRow } from '../../../services/provision';
import { suspendServer, unsuspendServer } from '../../../lib/pterodactyl';

export const prerender = false;

const terminalBad = new Set([
	'canceled',
	'unpaid',
	'past_due',
	'incomplete_expired',
	'paused',
]);

async function upsertSubscriptionFromStripe(sub: Stripe.Subscription) {
	const userId = sub.metadata?.userId;
	if (!userId) return;

	const [existing] = await getDb()
		.select()
		.from(subscription)
		.where(eq(subscription.stripeSubscriptionId, sub.id))
		.limit(1);

	const firstItem = sub.items.data[0];
	const priceId = firstItem?.price.id ?? null;
	// Stripe v2025+: current_period_end lives on the subscription item, not the subscription.
	const periodEndEpoch = firstItem?.current_period_end;
	const periodEnd = periodEndEpoch ? new Date(periodEndEpoch * 1000) : null;

	if (existing) {
		await getDb()
			.update(subscription)
			.set({
				status: sub.status,
				priceId,
				currentPeriodEnd: periodEnd,
				updatedAt: new Date(),
			})
			.where(eq(subscription.id, existing.id));
		return existing.id;
	}

	const id = randomUUID();
	await getDb().insert(subscription).values({
		id,
		userId,
		stripeSubscriptionId: sub.id,
		status: sub.status,
		priceId,
		currentPeriodEnd: periodEnd,
	});

	const gameServerId = sub.metadata?.gameServerId;
	if (gameServerId) {
		await getDb()
			.update(gameServer)
			.set({
				subscriptionId: id,
				updatedAt: new Date(),
			})
			.where(eq(gameServer.id, gameServerId));
	}

	return id;
}

async function syncServersToSubscriptionStatus(
	stripeSubscriptionId: string,
	status: string,
) {
	const [subRow] = await getDb()
		.select()
		.from(subscription)
		.where(eq(subscription.stripeSubscriptionId, stripeSubscriptionId))
		.limit(1);
	if (!subRow) return;

	const servers = await getDb()
		.select()
		.from(gameServer)
		.where(eq(gameServer.subscriptionId, subRow.id));

	const shouldSuspend = terminalBad.has(status);

	for (const gs of servers) {
		if (!gs.pterodactylServerId) continue;
		try {
			if (shouldSuspend) {
				await suspendServer(gs.pterodactylServerId);
				await getDb()
					.update(gameServer)
					.set({ status: 'suspended', updatedAt: new Date() })
					.where(eq(gameServer.id, gs.id));
			} else {
				await unsuspendServer(gs.pterodactylServerId);
				await getDb()
					.update(gameServer)
					.set({ status: 'active', updatedAt: new Date() })
					.where(eq(gameServer.id, gs.id));
			}
		} catch {
			await writeAudit(null, 'game_server.panel_sync_failed', {
				gameServerId: gs.id,
				stripeSubscriptionId,
				status,
			});
		}
	}
}

export const POST: APIRoute = async ({ request }) => {
	const secret = getStripeWebhookSecret();
	if (!secret) {
		return new Response('Webhook secret not configured', { status: 503 });
	}

	const signature = request.headers.get('stripe-signature');
	if (!signature) {
		return new Response('Missing signature', { status: 400 });
	}

	const rawBody = await request.text();
	let event: Stripe.Event;
	try {
		const stripe = getStripe();
		event = stripe.webhooks.constructEvent(rawBody, signature, secret);
	} catch {
		return new Response('Invalid signature', { status: 400 });
	}

	// Idempotency: Stripe retries on non-2xx and on network hiccups. Record the event id
	// before processing; conflict on PK means we already handled it (safely no-op).
	try {
		await getDb().insert(stripeEvent).values({ id: event.id, type: event.type });
	} catch {
		return new Response(JSON.stringify({ received: true, duplicate: true }), {
			status: 200,
			headers: { 'content-type': 'application/json' },
		});
	}

	try {
		switch (event.type) {
			case 'checkout.session.completed': {
				const session = event.data.object as Stripe.Checkout.Session;
				if (session.mode !== 'subscription' || !session.subscription) break;

				const stripeSub = await getStripe().subscriptions.retrieve(
					session.subscription as string,
				);
				await upsertSubscriptionFromStripe(stripeSub);

				const gameServerId = session.metadata?.gameServerId;
				if (
					gameServerId &&
					(stripeSub.status === 'active' || stripeSub.status === 'trialing')
				) {
					await provisionGameServerRow(gameServerId, null);
					await writeAudit(null, 'checkout.completed', {
						gameServerId,
						subscriptionId: stripeSub.id,
					});
				}

				break;
			}
			case 'customer.subscription.updated':
			case 'customer.subscription.deleted': {
				const sub = event.data.object as Stripe.Subscription;
				await upsertSubscriptionFromStripe(sub);
				await syncServersToSubscriptionStatus(sub.id, sub.status);
				break;
			}
			default:
				break;
		}
	} catch (e) {
		console.error('stripe webhook handler error', e);
		// Roll back the idempotency marker so Stripe's retry actually re-runs the handler
		// rather than short-circuiting on "duplicate". Best-effort; ignore delete errors.
		try {
			await getDb().delete(stripeEvent).where(eq(stripeEvent.id, event.id));
		} catch {
			/* ignore */
		}
		return new Response('Handler error', { status: 500 });
	}

	return new Response(JSON.stringify({ received: true }), {
		status: 200,
		headers: { 'content-type': 'application/json' },
	});
};
