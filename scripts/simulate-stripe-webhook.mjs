#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(
	cmd,
	[
		'astro',
		'db',
		'execute',
		'scripts/simulate-stripe-webhook-db.mjs',
		'--',
		...process.argv.slice(2),
	],
	{ stdio: 'inherit' },
);
if (result.status !== 0) {
	process.exit(result.status ?? 1);
}
