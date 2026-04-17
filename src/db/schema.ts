import { relations } from 'drizzle-orm';
import {
	boolean,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
} from 'drizzle-orm/pg-core';

/** Better Auth core + `role` additional field */
export const user = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: boolean('emailVerified').notNull().default(false),
	image: text('image'),
	createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
	updatedAt: timestamp('updatedAt', { mode: 'date' })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
	role: text('role').notNull().default('customer'),
});

export const session = pgTable(
	'session',
	{
		id: text('id').primaryKey(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		token: text('token').notNull().unique(),
		expiresAt: timestamp('expiresAt', { mode: 'date' }).notNull(),
		ipAddress: text('ipAddress'),
		userAgent: text('userAgent'),
		createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
		updatedAt: timestamp('updatedAt', { mode: 'date' })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [index('session_userId_idx').on(t.userId)],
);

export const account = pgTable(
	'account',
	{
		id: text('id').primaryKey(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accountId: text('accountId').notNull(),
		providerId: text('providerId').notNull(),
		accessToken: text('accessToken'),
		refreshToken: text('refreshToken'),
		accessTokenExpiresAt: timestamp('accessTokenExpiresAt', { mode: 'date' }),
		refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', { mode: 'date' }),
		scope: text('scope'),
		idToken: text('idToken'),
		password: text('password'),
		createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
		updatedAt: timestamp('updatedAt', { mode: 'date' })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [index('account_userId_idx').on(t.userId)],
);

export const verification = pgTable('verification', {
	id: text('id').primaryKey(),
	identifier: text('identifier').notNull(),
	value: text('value').notNull(),
	expiresAt: timestamp('expiresAt', { mode: 'date' }).notNull(),
	createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
	updatedAt: timestamp('updatedAt', { mode: 'date' })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
});

/** Stripe customer id per storefront user */
export const stripeCustomer = pgTable(
	'stripe_customer',
	{
		userId: text('userId')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		stripeCustomerId: text('stripeCustomerId').notNull().unique(),
		createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
	},
);

/** Subscription / entitlement (Stripe is source of truth; we mirror status) */
export const subscription = pgTable(
	'subscription',
	{
		id: text('id').primaryKey(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		stripeSubscriptionId: text('stripeSubscriptionId').notNull().unique(),
		status: text('status').notNull(),
		priceId: text('priceId'),
		currentPeriodEnd: timestamp('currentPeriodEnd', { mode: 'date' }),
		createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
		updatedAt: timestamp('updatedAt', { mode: 'date' })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [index('subscription_userId_idx').on(t.userId)],
);

/** Game server row: links Stripe entitlement to Pterodactyl */
export const gameServer = pgTable(
	'game_server',
	{
		id: text('id').primaryKey(),
		userId: text('userId')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		subscriptionId: text('subscriptionId').references(() => subscription.id, {
			onDelete: 'set null',
		}),
		name: text('name').notNull(),
		planSlug: text('planSlug').notNull(),
		status: text('status').notNull().default('pending'),
		pterodactylUserId: integer('pterodactylUserId'),
		pterodactylServerId: integer('pterodactylServerId'),
		memoryMb: integer('memoryMb').notNull(),
		diskMb: integer('diskMb').notNull(),
		eggId: integer('eggId'),
		nestId: integer('nestId'),
		dockerImage: text('dockerImage'),
		createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
		updatedAt: timestamp('updatedAt', { mode: 'date' })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	},
	(t) => [index('game_server_userId_idx').on(t.userId)],
);

export const auditLog = pgTable(
	'audit_log',
	{
		id: text('id').primaryKey(),
		actorUserId: text('actorUserId').references(() => user.id, {
			onDelete: 'set null',
		}),
		action: text('action').notNull(),
		details: jsonb('details').$type<Record<string, unknown>>(),
		createdAt: timestamp('createdAt', { mode: 'date' }).notNull().defaultNow(),
	},
	(t) => [index('audit_log_createdAt_idx').on(t.createdAt)],
);

/** Stripe webhook event log for idempotency. Stripe retries may deliver the same event id; we skip if seen. */
export const stripeEvent = pgTable('stripe_event', {
	id: text('id').primaryKey(),
	type: text('type').notNull(),
	receivedAt: timestamp('receivedAt', { mode: 'date' }).notNull().defaultNow(),
});

export const userRelations = relations(user, ({ one, many }) => ({
	sessions: many(session),
	accounts: many(account),
	gameServers: many(gameServer),
	stripeCustomer: one(stripeCustomer, {
		fields: [user.id],
		references: [stripeCustomer.userId],
	}),
}));

export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const stripeCustomerRelations = relations(stripeCustomer, ({ one }) => ({
	user: one(user, { fields: [stripeCustomer.userId], references: [user.id] }),
}));

export const subscriptionRelations = relations(subscription, ({ one, many }) => ({
	user: one(user, { fields: [subscription.userId], references: [user.id] }),
	gameServers: many(gameServer),
}));

export const gameServerRelations = relations(gameServer, ({ one }) => ({
	user: one(user, { fields: [gameServer.userId], references: [user.id] }),
	subscription: one(subscription, {
		fields: [gameServer.subscriptionId],
		references: [subscription.id],
	}),
}));
