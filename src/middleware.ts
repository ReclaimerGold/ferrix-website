import { defineMiddleware } from 'astro:middleware';
import { auth } from './lib/auth';
import { getOrInitializeSetupState } from './lib/setup';

export const onRequest = defineMiddleware(async (context, next) => {
	const { setupComplete } = await getOrInitializeSetupState();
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
	const isSetupPath = path === '/setup';
	const isAuthApi = path.startsWith('/api/auth');
	const isSetupApi = path.startsWith('/api/setup');
	const isHealthApi = path === '/api/health';
	const isStaticAsset =
		path.startsWith('/_astro/') ||
		path.startsWith('/assets/') ||
		path === '/favicon.ico' ||
		path === '/robots.txt' ||
		path === '/sitemap-index.xml';
	if (
		!setupComplete &&
		!isSetupPath &&
		!isAuthApi &&
		!isSetupApi &&
		!isHealthApi &&
		!isStaticAsset
	) {
		return context.redirect('/setup');
	}
	if (setupComplete && isSetupPath) {
		if (context.locals.user?.role === 'admin') return context.redirect('/admin');
		if (context.locals.user) return context.redirect('/dashboard');
		return context.redirect('/login');
	}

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
