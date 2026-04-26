import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../../../db';
import { user as userTable } from '../../../db/schema';
import { auth } from '../../../lib/auth';
import { completeSetup, getOrInitializeSetupState } from '../../../lib/setup';

export const prerender = false;

const bodySchema = z.object({
	name: z.string().min(1).max(128),
	email: z.string().email().max(320),
	password: z.string().min(8).max(256),
});

export const POST: APIRoute = async ({ request }) => {
	const { setupComplete } = await getOrInitializeSetupState();
	if (setupComplete) {
		return new Response(JSON.stringify({ error: 'Setup already completed.' }), {
			status: 409,
			headers: { 'content-type': 'application/json' },
		});
	}

	let parsed: z.infer<typeof bodySchema>;
	try {
		parsed = bodySchema.parse(await request.json());
	} catch {
		return new Response(JSON.stringify({ error: 'Invalid setup payload.' }), {
			status: 400,
			headers: { 'content-type': 'application/json' },
		});
	}

	const signUpRequest = new Request(new URL('/api/auth/sign-up/email', request.url), {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			cookie: request.headers.get('cookie') ?? '',
			origin: request.headers.get('origin') ?? new URL(request.url).origin,
			referer:
				request.headers.get('referer') ??
				`${new URL(request.url).origin}/setup`,
		},
		body: JSON.stringify(parsed),
	});
	const signUpResponse = await auth.handler(signUpRequest);
	if (!signUpResponse.ok) {
		return new Response(await signUpResponse.text(), {
			status: signUpResponse.status,
			headers: { 'content-type': signUpResponse.headers.get('content-type') ?? 'text/plain' },
		});
	}

	await getDb()
		.update(userTable)
		.set({ role: 'admin', updatedAt: new Date() })
		.where(eq(userTable.email, parsed.email));
	await completeSetup();

	const headers = new Headers({ 'content-type': 'application/json' });
	const setCookie = signUpResponse.headers.get('set-cookie');
	if (setCookie) {
		headers.set('set-cookie', setCookie);
	}
	return new Response(JSON.stringify({ ok: true }), {
		status: 200,
		headers,
	});
};
