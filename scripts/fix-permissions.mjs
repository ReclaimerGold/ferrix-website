/**
 * Ensures directories Astro / Vite need to write are present and writable.
 * Fixes common cases: missing dirs, wrong mode for owner, root-owned trees after Docker/sudo.
 *
 * Usage:
 *   node scripts/fix-permissions.mjs
 *   node scripts/fix-permissions.mjs --dry-run
 *   node scripts/fix-permissions.mjs --dev   # quieter summary (used from npm run dev)
 */
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { userInfo } from 'node:os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const argv = new Set(process.argv.slice(2));
const dryRun = argv.has('--dry-run');
const devMode = argv.has('--dev');
const verbose = argv.has('--verbose') || argv.has('-v');

/** Paths relative to repo root that must be writable for local dev / build. */
const RELATIVE_WRITABLE_DIRS = [
	'.astro',
	'dist',
	'node_modules/.cache',
	'node_modules/.vite',
];

const isWin = process.platform === 'win32';
const posixUid = typeof process.getuid === 'function' ? process.getuid() : null;
const posixGid = typeof process.getgid === 'function' ? process.getgid() : null;
const isRoot = posixUid === 0;

function log(...args) {
	console.log(...args);
}

function warn(...args) {
	console.warn(...args);
}

async function isWritableDir(dir) {
	try {
		await fs.mkdir(dir, { recursive: true });
		const probe = path.join(dir, `.write-probe-${process.pid}-${Date.now()}`);
		await fs.writeFile(probe, 'ok', { flag: 'wx' });
		await fs.unlink(probe);
		return true;
	} catch {
		return false;
	}
}

async function statSafe(p) {
	try {
		return await fs.stat(p);
	} catch {
		return null;
	}
}

/** chmod -R u+rwX on POSIX (fixes dirs without world-writable perms). */
function chmodTreeUserRWX(target) {
	if (dryRun || isWin) return false;
	const r = spawnSync('chmod', ['-R', 'u+rwX', target], { stdio: verbose ? 'inherit' : 'pipe' });
	return r.status === 0;
}

/** chown -R uid:gid on POSIX (e.g. root fixing a tree created by Docker). */
function chownTree(target, uid, gid) {
	if (dryRun || isWin) return false;
	const r = spawnSync('chown', ['-R', `${uid}:${gid}`, target], { stdio: verbose ? 'inherit' : 'pipe' });
	return r.status === 0;
}

function sudoChownHint(rel) {
	const full = path.join(root, rel);
	const u = userInfo().username || '$USER';
	return `sudo chown -R ${u}:${u} ${JSON.stringify(full)}`;
}

async function ensureDirChain(rel, { create }) {
	const full = path.join(root, rel);
	if (!create) return full;
	const parts = rel.split(path.sep);
	let cur = root;
	for (const part of parts) {
		cur = path.join(cur, part);
		await fs.mkdir(cur, { recursive: true, mode: 0o755 });
	}
	return full;
}

/**
 * @param {string} rel
 * @returns {Promise<{ rel: string, ok: boolean, detail?: string }>}
 */
async function fixWritableDir(rel) {
	const create = !dryRun;
	const full = await ensureDirChain(rel, { create });
	let st = await statSafe(full);

	if (!st && dryRun) {
		return { rel, ok: true, detail: 'would create (dry-run)' };
	}
	if (!st) {
		return { rel, ok: false, detail: 'could not stat after mkdir' };
	}

	let ok = await isWritableDir(full);
	if (ok) return { rel, ok: true };

	if (dryRun) {
		const ownerHint =
			!isWin && posixUid != null && st.uid !== posixUid
				? `owned by uid ${st.uid} (you are ${posixUid})`
				: 'wrong mode or missing execute bit';
		return {
			rel,
			ok: true,
			detail: `dry-run: not currently writable (${ownerHint}); would try chmod/chown. If stuck: ${sudoChownHint(rel)}`,
		};
	}

	// Try chmod for current owner (wrong mode).
	if (!isWin && st.uid === posixUid && posixUid != null) {
		try {
			await fs.chmod(full, 0o755);
		} catch {
			/* ignore */
		}
		chmodTreeUserRWX(full);
		ok = await isWritableDir(full);
		if (ok) return { rel, ok: true, detail: 'fixed with chmod' };
	}

	// Running as root after `sudo npm …` — hand ownership back to the invoking user.
	if (isRoot && !isWin) {
		const suid = process.env.SUDO_UID ? parseInt(process.env.SUDO_UID, 10) : NaN;
		const sgid = process.env.SUDO_GID ? parseInt(process.env.SUDO_GID, 10) : suid;
		if (Number.isFinite(suid) && Number.isFinite(sgid)) {
			chownTree(full, suid, sgid);
			chmodTreeUserRWX(full);
			ok = await isWritableDir(full);
			if (ok) return { rel, ok: true, detail: `chown to ${suid}:${sgid}` };
		}
	}

	st = await statSafe(full);
	const ownerHint =
		st && !isWin && posixUid != null && st.uid !== posixUid
			? ` (owned by uid ${st.uid}, you are ${posixUid})`
			: '';
	return {
		rel,
		ok: false,
		detail: `not writable${ownerHint}. Run: ${sudoChownHint(rel)}`,
	};
}

async function main() {
	if (!dryRun && !fssync.existsSync(path.join(root, 'package.json'))) {
		console.error('fix-permissions: run from the repository root (package.json not found).');
		process.exit(2);
	}

	if (devMode && process.env.SKIP_PERMISSIONS_FIX === '1') {
		if (verbose) log('fix-permissions: skipped (SKIP_PERMISSIONS_FIX=1).');
		process.exit(0);
	}

	if (!devMode) {
		log('fix-permissions: checking writable dirs for Astro / Vite…');
	}
	if (dryRun) log('(dry-run: no changes will be made)\n');

	const results = [];
	for (const rel of RELATIVE_WRITABLE_DIRS) {
		results.push(await fixWritableDir(rel));
	}

	const bad = results.filter((r) => !r.ok);
	const good = results.filter((r) => r.ok);

	if (!devMode || bad.length > 0) {
		for (const r of good) {
			if (r.detail && (verbose || !devMode)) log(`  OK  ${r.rel}${r.detail ? ` (${r.detail})` : ''}`);
			else if (!devMode) log(`  OK  ${r.rel}`);
		}
		for (const r of bad) {
			warn(`  BAD ${r.rel}: ${r.detail ?? 'unknown'}`);
		}
	}

	if (bad.length > 0 && !dryRun) {
		warn('\nfix-permissions: some paths are still not writable. Fix ownership/modes, then retry.');
		warn(`Example (Linux/macOS): ${sudoChownHint('.astro')}`);
		process.exit(1);
	}

	if (dryRun) {
		log('\nfix-permissions: dry-run finished (no changes made).');
		process.exit(0);
	}

	if (!devMode) log('\nfix-permissions: all set.');
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
