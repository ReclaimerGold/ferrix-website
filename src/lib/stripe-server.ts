import Stripe from 'stripe';

let stripe: Stripe | null = null;

export function getStripe(): Stripe {
	if (!stripe) {
		const key = process.env.STRIPE_SECRET_KEY;
		if (!key) {
			throw new Error('STRIPE_SECRET_KEY is not set');
		}
		stripe = new Stripe(key, {
			apiVersion: '2026-03-25.dahlia',
		});
	}
	return stripe;
}

export function getPublicSiteUrl(): string {
	const url = process.env.PUBLIC_SITE_URL ?? process.env.BETTER_AUTH_URL ?? 'http://localhost:4321';
	return url.replace(/\/$/, '');
}
