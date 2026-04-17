import Stripe from 'stripe';
import {
	assertModeMatchesKey,
	getStripeMode,
	getStripeSecretKey,
	type StripeMode,
} from './stripe-mode';

const clients = new Map<StripeMode, Stripe>();

export function getStripe(): Stripe {
	const mode = getStripeMode();
	let stripe = clients.get(mode);
	if (!stripe) {
		const key = getStripeSecretKey();
		assertModeMatchesKey(key, mode);
		stripe = new Stripe(key, {
			apiVersion: '2026-03-25.dahlia',
		});
		clients.set(mode, stripe);
	}
	return stripe;
}

export function getPublicSiteUrl(): string {
	const url = process.env.PUBLIC_SITE_URL ?? process.env.BETTER_AUTH_URL ?? 'http://localhost:4321';
	return url.replace(/\/$/, '');
}
