/**
 * Hosting plan catalog. Plans are defined in code; Stripe Price IDs come from env
 * so the same image can be deployed against test vs live Stripe accounts.
 */

export type HostingPlan = {
	slug: string;
	label: string;
	tagline: string;
	description: string;
	memoryMb: number;
	diskMb: number;
	cpus: number;
	priceIdEnv: string;
	highlight?: boolean;
	features: string[];
};

const CATALOG: HostingPlan[] = [
	{
		slug: 'starter',
		label: 'Starter',
		tagline: 'A small survival world or modded server for you and a few friends.',
		description: 'Enough headroom for vanilla or light modpacks.',
		memoryMb: 4096,
		diskMb: 20480,
		cpus: 200,
		priceIdEnv: 'STRIPE_PRICE_ID_STARTER',
		features: ['4 GB RAM', '20 GB SSD', 'Up to ~10 players', 'Unmetered bandwidth'],
	},
	{
		slug: 'pro',
		label: 'Pro',
		tagline: 'Our most popular plan — fits most modpacks and medium communities.',
		description: 'Smooth ticks for mid-size modpacks and 15–25 concurrent players.',
		memoryMb: 8192,
		diskMb: 51200,
		cpus: 300,
		priceIdEnv: 'STRIPE_PRICE_ID_PRO',
		highlight: true,
		features: ['8 GB RAM', '50 GB SSD', 'Up to ~25 players', 'Priority support'],
	},
	{
		slug: 'elite',
		label: 'Elite',
		tagline: 'Heavy modpacks, big multiplayer servers, or when performance matters.',
		description: 'Ghost-free performance for large modpacks and active communities.',
		memoryMb: 16384,
		diskMb: 102400,
		cpus: 400,
		priceIdEnv: 'STRIPE_PRICE_ID_ELITE',
		features: ['16 GB RAM', '100 GB SSD', '25+ players', 'Priority support'],
	},
];

/** Plans are returned in the order the customer should see them. */
export function listPlans(): HostingPlan[] {
	return CATALOG;
}

export function getPlanBySlug(slug: string): HostingPlan | null {
	return CATALOG.find((p) => p.slug === slug) ?? null;
}

/**
 * Resolves the Stripe Price ID for a plan. Prefers the plan-specific env var
 * (e.g. `STRIPE_PRICE_ID_PRO`) and falls back to the legacy single-plan
 * `STRIPE_PRICE_ID` only for `starter`.
 */
export function getPriceIdForPlan(plan: HostingPlan): string | null {
	const specific = process.env[plan.priceIdEnv];
	if (specific) return specific;
	if (plan.slug === 'starter' && process.env.STRIPE_PRICE_ID) {
		return process.env.STRIPE_PRICE_ID;
	}
	return null;
}

/** Backwards-compatible helper used by existing provisioning code paths. */
export function getDefaultPlan(): HostingPlan {
	return CATALOG[0];
}
