import { randomUUID } from 'node:crypto';
import { getDb } from '../db';
import { auditLog } from '../db/schema';

export async function writeAudit(
	actorUserId: string | null,
	action: string,
	details?: Record<string, unknown>,
): Promise<void> {
	await getDb().insert(auditLog).values({
		id: randomUUID(),
		actorUserId,
		action,
		details: details ?? null,
	});
}
