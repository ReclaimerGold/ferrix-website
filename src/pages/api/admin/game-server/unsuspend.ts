import type { APIRoute } from 'astro';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../../db';
import { gameServer } from '../../../../db/schema';
import { auth } from '../../../../lib/auth';
import { PterodactylError, unsuspendServer } from '../../../../lib/pterodactyl';
import { writeAudit } from '../../../../lib/audit';

export const prerender = false;

const bodySchema = z.object({ gameServerId: z.string().min(1).max(64) });

export const POST: APIRoute = async ({ request }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user || (session.user as { role?: string }).role !== 'admin') {
		return new Response('Forbidden', { status: 403 });
	}

	let parsed: z.infer<typeof bodySchema>;
	try {
		parsed = bodySchema.parse(await request.json());
	} catch {
		return new Response(JSON.stringify({ error: 'Invalid body' }), { status: 400 });
	}

	const [row] = await getDb()
		.select()
		.from(gameServer)
		.where(eq(gameServer.id, parsed.gameServerId))
		.limit(1);

	if (!row?.pterodactylServerId) {
		return new Response(JSON.stringify({ error: 'Server not provisioned' }), { status: 400 });
	}

	try {
		await unsuspendServer(row.pterodactylServerId);
	} catch (e) {
		const status = e instanceof PterodactylError ? e.status : 502;
		const message =
			e instanceof PterodactylError
				? e.message
				: 'Could not reach Pterodactyl panel. Check PTERODACTYL_PANEL_URL and PTERODACTYL_APPLICATION_KEY.';
		await writeAudit(session.user.id, 'admin.game_server.unsuspend.failed', {
			gameServerId: parsed.gameServerId,
			error: message,
		});
		return new Response(JSON.stringify({ error: message }), {
			status: status >= 400 && status < 600 ? status : 502,
			headers: { 'content-type': 'application/json' },
		});
	}
	await getDb()
		.update(gameServer)
		.set({ status: 'active', updatedAt: new Date() })
		.where(eq(gameServer.id, parsed.gameServerId));

	await writeAudit(session.user.id, 'admin.game_server.unsuspend', {
		gameServerId: parsed.gameServerId,
	});

	return new Response(JSON.stringify({ ok: true }), {
		headers: { 'content-type': 'application/json' },
	});
};
