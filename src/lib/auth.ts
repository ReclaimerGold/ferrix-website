import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { getDb } from '../db';
import { account, session, user, verification } from '../db/schema';

const authSchema = { user, session, account, verification };

const baseUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:4321';
const extraOrigins =
	process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(',')
		.map((o) => o.trim())
		.filter(Boolean) ?? [];
/** Must include the site origin or sign-up / sign-in fetch() calls fail CSRF (no cookie on first request). */
const trustedOrigins = [...new Set([baseUrl, ...extraOrigins])];

export const auth = betterAuth({
	baseURL: baseUrl,
	secret: process.env.BETTER_AUTH_SECRET,
	database: drizzleAdapter(getDb(), {
		provider: 'sqlite',
		schema: authSchema,
	}),
	emailAndPassword: { enabled: true },
	user: {
		additionalFields: {
			role: {
				type: 'string',
				required: false,
				defaultValue: 'customer',
				input: false,
			},
		},
	},
	trustedOrigins,
});
