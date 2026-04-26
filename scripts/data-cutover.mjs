#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const exportPath = path.join(process.cwd(), 'tmp', 'postgres-export.json');

function run(command, args) {
	const result = spawnSync(command, args, { stdio: 'inherit' });
	if (result.status !== 0) {
		process.exit(result.status ?? 1);
	}
}

console.log('1) Exporting Postgres data snapshot');
run(process.execPath, ['scripts/export-postgres-data.mjs', exportPath]);

console.log('2) Applying Astro DB schema');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
run(npx, ['astro', 'db', 'push']);

console.log('3) Importing snapshot into Astro DB');
run(npx, [
	'astro',
	'db',
	'execute',
	'scripts/import-postgres-export-db.mjs',
	'--',
	exportPath,
]);

console.log('Cutover complete. Validate data before deleting Postgres.');
