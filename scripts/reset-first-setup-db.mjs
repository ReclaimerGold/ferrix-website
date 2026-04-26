import {
	account,
	appConfig,
	auditLog,
	db,
	eq,
	gameServer,
	session,
	stripeCustomer,
	stripeEvent,
	subscription,
	user,
	verification,
} from 'astro:db';

export default async function () {
	// Reset data that depends on users/auth and restore first-run setup state.
	await db.delete(stripeEvent);
	await db.delete(auditLog);
	await db.delete(gameServer);
	await db.delete(subscription);
	await db.delete(stripeCustomer);
	await db.delete(account);
	await db.delete(session);
	await db.delete(verification);
	await db.delete(user);

	const existing = await db
		.select({ id: appConfig.id })
		.from(appConfig)
		.where(eq(appConfig.id, 1))
		.limit(1);

	if (existing.length === 0) {
		await db.insert(appConfig).values({
			id: 1,
			setupComplete: false,
			createdAt: new Date(),
			updatedAt: new Date(),
		});
	} else {
		await db
			.update(appConfig)
			.set({
				setupComplete: false,
				updatedAt: new Date(),
			})
			.where(eq(appConfig.id, 1));
	}

	console.log('Reset complete: app is back to first-time setup state.');
}
