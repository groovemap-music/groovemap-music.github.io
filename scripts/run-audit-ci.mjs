// Runs the audit-ci pinned in package-lock.json. npm exports allowScripts as a
// CLI-only setting that `npm audit` rejects, so clear it for this child only;
// package installation keeps its policy.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { repositoryRoot } from './filesystem.mjs';

const env = { ...process.env };
delete env.npm_config_allow_scripts;
const bin = path.join(
  repositoryRoot,
  'node_modules',
  'audit-ci',
  'dist',
  'bin.js',
);
const result = spawnSync(
  process.execPath,
  [bin, '--config', path.join(repositoryRoot, 'audit-ci.json')],
  { env, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
