import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { checkAllowlist } from './audit-allowlist.mjs';
import { readJson, repositoryRoot } from './filesystem.mjs';

const [auditJsonPath] = process.argv.slice(2);
if (!auditJsonPath) {
  console.error('usage: check-audit-allowlist.mjs <npm-audit.json>');
  process.exit(2);
}

const config = await readJson(path.join(repositoryRoot, 'audit-ci.json'));
const report = JSON.parse(await readFile(auditJsonPath, 'utf8'));
const failures = checkAllowlist(config, report);
if (failures.length > 0) {
  console.error(
    `audit-ci.json allowlist is stale:\n${failures.map((f) => `  ${f}`).join('\n')}`,
  );
  process.exit(1);
}
console.log(
  `audit-ci.json allowlist: ${config.allowlist?.length ?? 0} entries, all live.`,
);
