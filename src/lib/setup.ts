import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import {
	account,
	appConfig,
	auditLog,
	gameServer,
	session,
	stripeCustomer,
	stripeEvent,
	subscription,
	user,
	verification,
} from '../db/schema';

type SetupState = {
	setupComplete: boolean;
};

async function purgeAllUsersAndRelatedData() {
	const db = getDb();
	await db.delete(stripeEvent);
	await db.delete(auditLog);
	await db.delete(gameServer);
	await db.delete(subscription);
	await db.delete(stripeCustomer);
	await db.delete(account);
	await db.delete(session);
	await db.delete(verification);
	await db.delete(user);
}

export async function getOrInitializeSetupState(): Promise<SetupState> {
	const db = getDb();
	const rows = await db
		.select({ setupComplete: appConfig.setupComplete })
		.from(appConfig)
		.where(eq(appConfig.id, 1))
		.limit(1);
	const existing = rows[0];
	if (existing) {
		return { setupComplete: Boolean(existing.setupComplete) };
	}

	await purgeAllUsersAndRelatedData();
	try {
		await db.insert(appConfig).values({
			id: 1,
			setupComplete: false,
		});
	} catch {
		// Another concurrent request likely initialized row id=1 first.
	}
	return { setupComplete: false };
}

export async function completeSetup(): Promise<void> {
	const db = getDb();
	await db
		.update(appConfig)
		.set({
			setupComplete: true,
			updatedAt: new Date(),
		})
		.where(eq(appConfig.id, 1));
}
