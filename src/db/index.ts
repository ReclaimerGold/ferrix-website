import { db } from 'astro:db';

export type AppDatabase = typeof db;

export function getDb(): AppDatabase {
	return db;
}

export async function closeDb(): Promise<void> {
	// Astro DB manages its own connection lifecycle.
}
