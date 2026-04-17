import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { gameServer, user } from '../db/schema';
import { writeAudit } from '../lib/audit';
import { getDefaultPlan } from '../lib/plans';
import {
	createPanelUser,
	createServer,
	findUserByExternalId,
	type CreateServerInput,
} from '../lib/pterodactyl';

function panelUsername(email: string, userId: string): string {
	const base =
		email
			.split('@')[0]
			?.replace(/[^a-zA-Z0-9_]/g, '')
			.slice(0, 20) || 'user';
	return `${base}_${userId.slice(0, 8)}`.slice(0, 32).toLowerCase();
}

/**
 * Ensures `game_server` is created on the Pterodactyl panel when subscription is active.
 */
export async function provisionGameServerRow(
	gameServerId: string,
	actorUserId: string | null,
): Promise<void> {
	const db = getDb();
	const [row] = await db
		.select({ gs: gameServer, u: user })
		.from(gameServer)
		.innerJoin(user, eq(gameServer.userId, user.id))
		.where(eq(gameServer.id, gameServerId))
		.limit(1);

	if (!row) {
		throw new Error(`game_server ${gameServerId} not found`);
	}

	if (row.gs.pterodactylServerId) {
		return;
	}

	const eggId = row.gs.eggId ?? Number(process.env.PTERODACTYL_DEFAULT_EGG_ID);
	const nestId = row.gs.nestId ?? Number(process.env.PTERODACTYL_DEFAULT_NEST_ID);
	const allocationId = Number(process.env.PTERODACTYL_DEFAULT_ALLOCATION_ID);
	const locationId = Number(process.env.PTERODACTYL_LOCATION_ID ?? 1);

	if (!eggId || !nestId || !allocationId) {
		throw new Error(
			'Missing Pterodactyl provisioning env: PTERODACTYL_DEFAULT_EGG_ID, PTERODACTYL_DEFAULT_NEST_ID, PTERODACTYL_DEFAULT_ALLOCATION_ID',
		);
	}

	const dockerImage =
		row.gs.dockerImage ??
		process.env.PTERODACTYL_DEFAULT_DOCKER_IMAGE ??
		'ghcr.io/pterodactyl/yolks:java_21';
	const startup =
		process.env.PTERODACTYL_STARTUP_CMD ??
		'bash -c "/bin/bash /mnt/server/run.sh"';
	let environment: Record<string, string> = {};
	try {
		environment = JSON.parse(process.env.PTERODACTYL_SERVER_ENV_JSON ?? '{}');
	} catch {
		environment = {};
	}

	let panelUserId = row.gs.pterodactylUserId;
	if (!panelUserId) {
		let existing = await findUserByExternalId(row.u.id);
		if (!existing) {
			const password = randomBytes(18).toString('base64url');
			existing = await createPanelUser({
				email: row.u.email,
				username: panelUsername(row.u.email, row.u.id),
				first_name: row.u.name.split(' ')[0] ?? 'Minecraft',
				last_name: row.u.name.split(' ').slice(1).join(' ') || 'Player',
				password,
				external_id: row.u.id,
			});
		}
		panelUserId = existing.id;
		await db
			.update(gameServer)
			.set({ pterodactylUserId: panelUserId })
			.where(eq(gameServer.id, gameServerId));
	}

	const plan = getDefaultPlan();
	const cpuLimit = Number(process.env.PTERODACTYL_DEFAULT_CPU_LIMIT ?? 200);

	const body: CreateServerInput = {
		name: row.gs.name,
		user: panelUserId,
		egg: eggId,
		nest: nestId,
		docker_image: dockerImage,
		startup,
		environment,
		limits: {
			memory: row.gs.memoryMb,
			swap: 0,
			disk: row.gs.diskMb,
			io: 500,
			cpu: cpuLimit,
		},
		feature_limits: {
			databases: 1,
			backups: 3,
			allocations: 1,
		},
		allocation: { default: allocationId },
		deploy: {
			locations: [locationId],
			dedicated_ip: false,
			port_range: [],
		},
		start_on_completion: true,
		skip_scripts: false,
	};

	const created = await createServer(body);

	await db
		.update(gameServer)
		.set({
			pterodactylServerId: created.id,
			status: 'active',
			eggId,
			nestId,
			dockerImage,
		})
		.where(eq(gameServer.id, gameServerId));

	await writeAudit(actorUserId, 'game_server.provisioned', {
		gameServerId,
		pterodactylServerId: created.id,
		planSlug: plan.slug,
	});
}
