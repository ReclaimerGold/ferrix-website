import { defineMiddleware } from 'astro:middleware';
import { auth } from './lib/auth';

export const onRequest = defineMiddleware(async (context, next) => {
	const session = await auth.api.getSession({
		headers: context.request.headers,
	});
	context.locals.session = session;
	context.locals.user = session?.user
		? {
				id: session.user.id,
				name: session.user.name,
				email: session.user.email,
				emailVerified: session.user.emailVerified,
				image: session.user.image,
				role: (session.user as { role?: string }).role ?? 'customer',
			}
		: null;

	const path = context.url.pathname;
	if (path.startsWith('/dashboard') || path.startsWith('/admin')) {
		if (!context.locals.user) {
			return context.redirect(`/login?redirect=${encodeURIComponent(path)}`);
		}
	}
	if (path.startsWith('/admin') && context.locals.user?.role !== 'admin') {
		return new Response('Forbidden', { status: 403 });
	}

	return next();
});
