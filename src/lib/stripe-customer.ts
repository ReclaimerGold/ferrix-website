import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { stripeCustomer } from '../db/schema';
import { getStripe } from './stripe-server';

export async function ensureStripeCustomerIdForUser(
	userId: string,
	email: string,
): Promise<string> {
	const db = getDb();
	const [existing] = await db
		.select()
		.from(stripeCustomer)
		.where(eq(stripeCustomer.userId, userId))
		.limit(1);
	if (existing) return existing.stripeCustomerId;

	const stripe = getStripe();
	const customer = await stripe.customers.create({
		email,
		metadata: { userId },
	});
	await db.insert(stripeCustomer).values({
		userId,
		stripeCustomerId: customer.id,
	});
	return customer.id;
}
