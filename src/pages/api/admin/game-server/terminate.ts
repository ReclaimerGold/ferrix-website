import type { APIRoute } from 'astro';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '../../../../db';
import { gameServer } from '../../../../db/schema';
import { auth } from '../../../../lib/auth';
import { PterodactylError, deleteServer } from '../../../../lib/pterodactyl';
import { writeAudit } from '../../../../lib/audit';

export const prerender = false;

const bodySchema = z.object({
	gameServerId: z.string().min(1).max(64),
	force: z.boolean().optional(),
});

export const POST: APIRoute = async ({ request }) => {
	const session = await auth.api.getSession({ headers: request.headers });
	if (!session?.user || (session.user as { role?: string }).role !== 'admin') {
		return new Response('Forbidden', { status: 403 });
	}

	let parsed: z.infer<typeof bodySchema>;
	try {
		parsed = bodySchema.parse(await request.json());
	} catch {
		return new Response(JSON.stringify({ error: 'Invalid body' }), {
			status: 400,
			headers: { 'content-type': 'application/json' },
		});
	}

	const [row] = await getDb()
		.select()
		.from(gameServer)
		.where(eq(gameServer.id, parsed.gameServerId))
		.limit(1);

	if (!row) {
		return new Response(JSON.stringify({ error: 'Service not found' }), {
			status: 404,
			headers: { 'content-type': 'application/json' },
		});
	}

	// If there's a panel id, try to delete on Pterodactyl. A missing panel id means
	// this service never provisioned — fine to mark terminated locally.
	if (row.pterodactylServerId) {
		try {
			await deleteServer(row.pterodactylServerId, { force: parsed.force === true });
		} catch (e) {
			const status = e instanceof PterodactylError ? e.status : 502;
			// 404 means the panel already doesn't have this server — proceed to mark terminated.
			if (!(e instanceof PterodactylError && e.status === 404)) {
				const message =
					e instanceof PterodactylError
						? e.message
						: 'Could not reach the game panel. Check panel URL and API key in the environment.';
				await writeAudit(session.user.id, 'admin.game_server.terminate.failed', {
					gameServerId: parsed.gameServerId,
					error: message,
				});
				return new Response(JSON.stringify({ error: message }), {
					status: status >= 400 && status < 600 ? status : 502,
					headers: { 'content-type': 'application/json' },
				});
			}
		}
	}

	await getDb()
		.update(gameServer)
		.set({
			status: 'terminated',
			pterodactylServerId: null,
			updatedAt: new Date(),
		})
		.where(eq(gameServer.id, parsed.gameServerId));

	await writeAudit(session.user.id, 'admin.game_server.terminated', {
		gameServerId: parsed.gameServerId,
		hadPanelId: row.pterodactylServerId != null,
		force: parsed.force === true,
	});

	return new Response(JSON.stringify({ ok: true }), {
		headers: { 'content-type': 'application/json' },
	});
};
