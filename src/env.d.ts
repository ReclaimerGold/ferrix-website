/// <reference path="../.astro/types.d.ts" />

type AppUser = {
	id: string;
	name: string;
	email: string;
	emailVerified: boolean;
	image?: string | null;
	role?: string;
};

declare namespace App {
	interface Locals {
		user: AppUser | null;
		session: { user: AppUser; session: { id: string } } | null;
	}
}
