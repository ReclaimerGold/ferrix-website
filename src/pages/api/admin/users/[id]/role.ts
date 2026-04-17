import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../../../db';
import { user as userTable } from '../../../../../db/schema';
import { auth } from '../../../../../lib/auth';
import { writeAudit } from '../../../../../lib/audit';

export const prerender = false;

const ALLOWED_ROLES = new Set(['admin', 'customer']);

export const POST: APIRoute = async ({ request, params, redirect }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user || (session.user as { role?: string }).role !== 'admin') {
		return new Response('Forbidden', { status: 403 });
	}

	const targetId = params.id;
	if (!targetId) {
		return new Response('Missing id', { status: 400 });
	}

	// Accept both form-encoded (progressive enhancement) and JSON bodies.
	const contentType = request.headers.get('content-type') ?? '';
	let nextRole: string | undefined;
	if (contentType.includes('application/json')) {
		try {
			const body = (await request.json()) as { role?: unknown };
			if (typeof body.role === 'string') nextRole = body.role;
		} catch {
			/* ignore */
		}
	} else {
		const form = await request.formData();
		const value = form.get('role');
		if (typeof value === 'string') nextRole = value;
	}

	if (!nextRole || !ALLOWED_ROLES.has(nextRole)) {
		return new Response(JSON.stringify({ error: 'Invalid role' }), {
			status: 400,
			headers: { 'content-type': 'application/json' },
		});
	}

	// Refuse to self-demote the only admin — prevents locking yourself out.
	if (session.user.id === targetId && nextRole !== 'admin') {
		const db = getDb();
		const admins = await db
			.select({ id: userTable.id })
			.from(userTable)
			.where(eq(userTable.role, 'admin'));
		if (admins.length <= 1) {
			return new Response(
				JSON.stringify({ error: 'Refusing to demote the only remaining admin.' }),
				{ status: 409, headers: { 'content-type': 'application/json' } },
			);
		}
	}

	const db = getDb();
	const result = await db
		.update(userTable)
		.set({ role: nextRole, updatedAt: new Date() })
		.where(eq(userTable.id, targetId))
		.returning({ id: userTable.id, email: userTable.email, role: userTable.role });

	if (result.length === 0) {
		return new Response(JSON.stringify({ error: 'User not found' }), {
			status: 404,
			headers: { 'content-type': 'application/json' },
		});
	}

	await writeAudit(session.user.id, 'admin.user.role_changed', {
		targetUserId: targetId,
		targetEmail: result[0].email,
		newRole: nextRole,
	});

	if (contentType.includes('application/json')) {
		return new Response(JSON.stringify({ ok: true, user: result[0] }), {
			headers: { 'content-type': 'application/json' },
		});
	}
	return redirect(`/admin/users/${targetId}`, 303);
};
