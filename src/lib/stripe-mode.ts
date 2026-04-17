/**
 * Stripe test vs live: STRIPE_MODE picks STRIPE_{TEST,LIVE}_* env vars.
 * Legacy unprefixed STRIPE_SECRET_KEY / STRIPE_PRICE_ID* are rejected at boot.
 */

export type StripeMode = 'test' | 'live';

const LEGACY_STRIPE_ENV_KEYS = [
	'STRIPE_SECRET_KEY',
	'STRIPE_WEBHOOK_SECRET',
	'STRIPE_PRICE_ID',
	'STRIPE_PRICE_ID_STARTER',
	'STRIPE_PRICE_ID_PRO',
	'STRIPE_PRICE_ID_ELITE',
] as const;

const LEGACY_HINTS: Partial<Record<(typeof LEGACY_STRIPE_ENV_KEYS)[number], string>> = {
	STRIPE_SECRET_KEY: 'Remove it. Use STRIPE_TEST_SECRET_KEY and STRIPE_LIVE_SECRET_KEY.',
	STRIPE_WEBHOOK_SECRET: 'Remove it. Use STRIPE_TEST_WEBHOOK_SECRET and STRIPE_LIVE_WEBHOOK_SECRET.',
	STRIPE_PRICE_ID: 'Remove it. Use STRIPE_TEST_PRICE_ID_* / STRIPE_LIVE_PRICE_ID_* per plan.',
	STRIPE_PRICE_ID_STARTER: 'Remove it. Use STRIPE_TEST_PRICE_ID_STARTER / STRIPE_LIVE_PRICE_ID_STARTER.',
	STRIPE_PRICE_ID_PRO: 'Remove it. Use STRIPE_TEST_PRICE_ID_PRO / STRIPE_LIVE_PRICE_ID_PRO.',
	STRIPE_PRICE_ID_ELITE: 'Remove it. Use STRIPE_TEST_PRICE_ID_ELITE / STRIPE_LIVE_PRICE_ID_ELITE.',
};

let legacyChecked = false;

export function assertNoLegacyStripeEnv(): void {
	if (legacyChecked) return;
	legacyChecked = true;
	const offenders: string[] = [];
	for (const key of LEGACY_STRIPE_ENV_KEYS) {
		const v = process.env[key];
		if (v !== undefined && String(v).trim() !== '') {
			offenders.push(key);
		}
	}
	if (offenders.length === 0) return;

	const lines = offenders.map(
		(k) => `  - ${k}: ${LEGACY_HINTS[k] ?? 'Remove this legacy variable.'}`,
	);
	throw new Error(
		`Stripe env: legacy variables are no longer read. Delete or empty:\n${lines.join('\n')}\nSee .env.example.`,
	);
}

let cachedMode: StripeMode | null = null;

export function getStripeMode(): StripeMode {
	assertNoLegacyStripeEnv();
	if (cachedMode !== null) return cachedMode;
	const raw = process.env.STRIPE_MODE?.trim().toLowerCase();
	if (raw !== 'test' && raw !== 'live') {
		throw new Error(
			'STRIPE_MODE must be exactly "test" or "live". Set it in .env (see .env.example).',
		);
	}
	cachedMode = raw;
	return cachedMode;
}

export function assertModeMatchesKey(key: string, mode: StripeMode): void {
	const isTest = key.startsWith('sk_test_');
	const isLive = key.startsWith('sk_live_');
	if (!isTest && !isLive) {
		throw new Error('Stripe secret key must start with sk_test_ or sk_live_.');
	}
	if (mode === 'test' && !isTest) {
		throw new Error(
			'STRIPE_MODE=test but the secret key is not a test key (expected sk_test_...).',
		);
	}
	if (mode === 'live' && !isLive) {
		throw new Error(
			'STRIPE_MODE=live but the secret key is not a live key (expected sk_live_...).',
		);
	}
}

export function getStripeSecretKey(): string {
	const mode = getStripeMode();
	const key =
		mode === 'test'
			? process.env.STRIPE_TEST_SECRET_KEY
			: process.env.STRIPE_LIVE_SECRET_KEY;
	if (!key?.trim()) {
		throw new Error(
			mode === 'test'
				? 'STRIPE_TEST_SECRET_KEY is not set'
				: 'STRIPE_LIVE_SECRET_KEY is not set',
		);
	}
	assertModeMatchesKey(key, mode);
	return key;
}

export function getStripeWebhookSecret(): string | null {
	const mode = getStripeMode();
	const secret =
		mode === 'test'
			? process.env.STRIPE_TEST_WEBHOOK_SECRET
			: process.env.STRIPE_LIVE_WEBHOOK_SECRET;
	if (!secret?.trim()) return null;
	return secret;
}

/** Env var name for a plan's price id in the given mode, e.g. STRIPE_TEST_PRICE_ID_PRO */
export function stripePriceIdEnvNameForMode(planSlug: string, mode: StripeMode): string {
	return `STRIPE_${mode.toUpperCase()}_PRICE_ID_${planSlug.toUpperCase()}`;
}

/** Env var name for a plan's price id in the current mode, e.g. STRIPE_TEST_PRICE_ID_PRO */
export function stripePriceIdEnvName(planSlug: string): string {
	return stripePriceIdEnvNameForMode(planSlug, getStripeMode());
}

export function fingerprintStripeKey(key: string): string {
	if (key.length <= 20) return '…';
	return `${key.slice(0, 12)}…${key.slice(-4)}`;
}
