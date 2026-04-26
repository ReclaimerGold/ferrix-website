import { column, defineDb, defineTable } from 'astro:db';

const user = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		name: column.text(),
		email: column.text({ unique: true }),
		emailVerified: column.boolean({ default: false }),
		image: column.text({ optional: true }),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
		role: column.text({ default: 'customer' }),
	},
	indexes: [{ on: ['email'] }, { on: ['role'] }],
});

const session = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		userId: column.text({ references: () => user.columns.id }),
		token: column.text({ unique: true }),
		expiresAt: column.date(),
		ipAddress: column.text({ optional: true }),
		userAgent: column.text({ optional: true }),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['userId'] }, { on: ['token'] }],
});

const account = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		userId: column.text({ references: () => user.columns.id }),
		accountId: column.text(),
		providerId: column.text(),
		accessToken: column.text({ optional: true }),
		refreshToken: column.text({ optional: true }),
		accessTokenExpiresAt: column.date({ optional: true }),
		refreshTokenExpiresAt: column.date({ optional: true }),
		scope: column.text({ optional: true }),
		idToken: column.text({ optional: true }),
		password: column.text({ optional: true }),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['userId'] }],
});

const verification = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		identifier: column.text(),
		value: column.text(),
		expiresAt: column.date(),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['identifier'] }],
});

const stripeCustomer = defineTable({
	columns: {
		userId: column.text({ primaryKey: true, references: () => user.columns.id }),
		stripeCustomerId: column.text({ unique: true }),
		createdAt: column.date({ default: new Date() }),
	},
});

const subscription = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		userId: column.text({ references: () => user.columns.id }),
		stripeSubscriptionId: column.text({ unique: true }),
		status: column.text(),
		priceId: column.text({ optional: true }),
		currentPeriodEnd: column.date({ optional: true }),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['userId'] }, { on: ['stripeSubscriptionId'] }, { on: ['status'] }],
});

const gameServer = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		userId: column.text({ references: () => user.columns.id }),
		subscriptionId: column.text({ optional: true, references: () => subscription.columns.id }),
		name: column.text(),
		planSlug: column.text(),
		status: column.text({ default: 'pending' }),
		pterodactylUserId: column.number({ optional: true }),
		pterodactylServerId: column.number({ optional: true }),
		memoryMb: column.number(),
		diskMb: column.number(),
		eggId: column.number({ optional: true }),
		nestId: column.number({ optional: true }),
		dockerImage: column.text({ optional: true }),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['userId'] }, { on: ['subscriptionId'] }, { on: ['status'] }],
});

const auditLog = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		actorUserId: column.text({ optional: true, references: () => user.columns.id }),
		action: column.text(),
		details: column.json({ optional: true }),
		createdAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['createdAt'] }, { on: ['actorUserId'] }, { on: ['action'] }],
});

const stripeEvent = defineTable({
	columns: {
		id: column.text({ primaryKey: true }),
		type: column.text(),
		receivedAt: column.date({ default: new Date() }),
	},
	indexes: [{ on: ['receivedAt'] }],
});

const appConfig = defineTable({
	columns: {
		id: column.number({ primaryKey: true }),
		setupComplete: column.boolean({ default: false }),
		createdAt: column.date({ default: new Date() }),
		updatedAt: column.date({ default: new Date() }),
	},
});

export default defineDb({
	tables: {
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
	},
});
