/**
 * Server-only Pterodactyl Panel **Application** API client.
 * @see https://pterodactyl-api-docs.netvpx.com/docs/api/application
 */

export class PterodactylError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly body?: unknown,
	) {
		super(message);
		this.name = 'PterodactylError';
	}
}

function getConfig() {
	const baseUrl = process.env.PTERODACTYL_PANEL_URL?.replace(/\/$/, '');
	const token = process.env.PTERODACTYL_APPLICATION_KEY;
	if (!baseUrl || !token) {
		throw new Error('PTERODACTYL_PANEL_URL and PTERODACTYL_APPLICATION_KEY must be set');
	}
	return { baseUrl, token };
}

function unwrapAttributes<T extends Record<string, unknown>>(json: unknown): T {
	const o = json as { attributes?: T; data?: { attributes?: T } };
	const attrs = o.attributes ?? o.data?.attributes;
	if (!attrs) {
		throw new PterodactylError('Unexpected Pterodactyl response shape', 500, json);
	}
	return attrs;
}

async function request<T>(
	method: string,
	path: string,
	body?: unknown,
): Promise<T> {
	const { baseUrl, token } = getConfig();
	const url = `${baseUrl}/api/application${path}`;
	const res = await fetch(url, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.pterodactyl.v1+json',
			'Content-Type': 'application/json',
		},
		body: body !== undefined ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let json: unknown;
	try {
		json = text ? JSON.parse(text) : null;
	} catch {
		json = text;
	}
	if (!res.ok) {
		throw new PterodactylError(
			`Pterodactyl ${method} ${path} failed: ${res.status}`,
			res.status,
			json,
		);
	}
	return json as T;
}

export type PteroCreatedUser = {
	attributes: {
		id: number;
		uuid: string;
		username: string;
		email: string;
	};
};

export type PteroCreatedServer = {
	attributes: {
		id: number;
		uuid: string;
		name: string;
	};
};

/** Find panel user by storefront external id (our user id). */
export async function findUserByExternalId(
	externalId: string,
): Promise<PteroCreatedUser['attributes'] | null> {
	try {
		const json = await request<unknown>(
			'GET',
			`/users/external/${encodeURIComponent(externalId)}`,
		);
		return unwrapAttributes<PteroCreatedUser['attributes']>(json);
	} catch (e) {
		if (e instanceof PterodactylError && e.status === 404) return null;
		throw e;
	}
}

export async function createPanelUser(input: {
	email: string;
	username: string;
	first_name: string;
	last_name: string;
	password: string;
	external_id: string;
}): Promise<PteroCreatedUser['attributes']> {
	const json = await request<unknown>('POST', '/users', input);
	return unwrapAttributes<PteroCreatedUser['attributes']>(json);
}

export async function suspendServer(serverId: number): Promise<void> {
	await request('POST', `/servers/${serverId}/suspend`);
}

export async function unsuspendServer(serverId: number): Promise<void> {
	await request('POST', `/servers/${serverId}/unsuspend`);
}

/** Destructive: removes the server from the panel entirely. */
export async function deleteServer(
	serverId: number,
	opts: { force?: boolean } = {},
): Promise<void> {
	const suffix = opts.force ? '/force' : '';
	await request('DELETE', `/servers/${serverId}${suffix}`);
}

export type CreateServerInput = {
	name: string;
	user: number;
	egg: number;
	nest: number;
	docker_image: string;
	startup: string;
	environment: Record<string, string>;
	limits: {
		memory: number;
		swap: number;
		disk: number;
		io: number;
		cpu: number;
	};
	feature_limits: {
		databases: number;
		backups: number;
		allocations: number;
	};
	allocation: {
		default: number;
		additional?: number[];
	};
	deploy?: {
		locations: number[];
		dedicated_ip: boolean;
		port_range: string[];
	};
	start_on_completion?: boolean;
	skip_scripts?: boolean;
};

export async function createServer(
	body: CreateServerInput,
): Promise<PteroCreatedServer['attributes']> {
	const json = await request<unknown>('POST', '/servers', body);
	return unwrapAttributes<PteroCreatedServer['attributes']>(json);
}
