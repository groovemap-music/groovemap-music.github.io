import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

import { reusableCallerPattern } from './automation-pin.mjs';
import { repositoryRoot as root } from './filesystem.mjs';

const workflows = path.join(root, '.github', 'workflows');
const requiredInputs = [
  'language: node',
  'setup-command: just setup',
  'check-command: just ci-check',
  'coverage-command: just coverage',
  'audit-command: just audit',
  'license-command: just license-check',
  'secret-scan-command: just secret-scan',
  'package-command: just build',
  'install-command: just install-check',
  'coverage-files: coverage/lcov.info',
];

assert.deepEqual(
  (await readdir(workflows)).sort(),
  ['ci.yml', 'links.yml', 'pages.yml'],
  'only the reviewed CI, Links, and Pages workflows may be active',
);

const ci = await readFile(path.join(workflows, 'ci.yml'), 'utf8');
const pages = await readFile(path.join(workflows, 'pages.yml'), 'utf8');
const links = await readFile(path.join(workflows, 'links.yml'), 'utf8');
const dependabot = await readFile(
  path.join(root, '.github', 'dependabot.yml'),
  'utf8',
);

for (const [name, workflow] of [
  ['CI', ci],
  ['Pages', pages],
]) {
  assert.match(
    workflow,
    reusableCallerPattern,
    `${name} must pin shared validation`,
  );
  for (const input of requiredInputs) {
    assert.ok(workflow.includes(input), `${name} must supply ${input}`);
  }
  assert.doesNotMatch(workflow, /github\.actor|dependabot\[bot\]/iu);
  assert.doesNotMatch(workflow, /uses:\s+[^\n]+@(main|master|v\d+)/u);
}

assert.match(ci, /^\s{2}pull_request:\s*$/mu);
assert.match(ci, /^\s{2}push:\n\s{4}branches: \[main\]$/mu);
assert.match(ci, /^\s{2}schedule:\s*$/mu);
assert.match(ci, /^permissions:\n\s{2}contents: read$/mu);
assert.doesNotMatch(ci, /^\s+if:/mu);

// The tag check must be a caller-owned job, never routed through the reusable
// workflow, whose pinned code decides what runs.
const pinJob =
  ci.match(/^ {2}automation-pin:\n((?: {4}.*\n|\n)+)/mu)?.[1] ?? '';
assert.match(
  pinJob,
  /^ {4}name: Automation pin$/mu,
  'CI must keep the Automation pin job',
);
assert.match(pinJob, /^ {4}runs-on: ubuntu-24\.04$/mu);
assert.doesNotMatch(pinJob, /^ {4}(uses|needs|secrets|if):/mu);
assert.match(pinJob, /^ {4}permissions:\n {6}contents: read$/mu);
assert.match(pinJob, /node scripts\/verify-automation-tag\.mjs$/mu);
assert.equal([...pinJob.matchAll(/^\s+(?:- )?uses: (\S+)/gmu)].length, 1);
assert.match(
  pinJob,
  /uses: actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 /u,
);
assert.doesNotMatch(ci.replace(pinJob, ''), /verify-automation-tag/u);
assert.match(
  await readFile(path.join(root, 'CODEOWNERS'), 'utf8'),
  /^\/scripts\/verify-automation-tag\.mjs\s+@groovemap-music\/maintainers$/mu,
);

assert.match(pages, /^\s{2}validation:\n\s{4}uses:/mu);
assert.match(pages, /^\s{2}build:\n\s{4}needs: validation$/mu);
assert.match(pages, /^\s{2}deploy:\n\s{4}needs: build$/mu);
assert.match(pages, /^\s{6}pages: write$/mu);
assert.match(pages, /^\s{6}id-token: write$/mu);

// The weekly external link check: read-only, scheduled, pinned, and it must
// actually build the site and run the checker.
assert.match(links, /^\s{2}schedule:\n\s{4}- cron: '[^']+'$/mu);
assert.match(links, /^\s{2}workflow_dispatch:\s*$/mu);
assert.doesNotMatch(links, /^\s{2}(pull_request|push|pull_request_target):/mu);
assert.match(links, /^permissions:\n\s{2}contents: read\n\n/mu);
assert.doesNotMatch(links, /: write\b|secrets\./u);
assert.match(links, /persist-credentials: false/u);
for (const action of links.matchAll(/uses:\s+([^\s]+)/gu)) {
  assert.match(action[1], /@[0-9a-f]{40}$/u, `${action[1]} must be pinned`);
}
assert.match(links, /^\s+npm ci$/mu);
assert.match(links, /run: npm run build$/mu);
assert.match(links, /run: npm run links:check$/mu);
assert.match(links, /repository: groovemap-music\/deployment$/mu);
assert.match(
  links,
  /GROOVEMAP_DEPLOYMENT_REPO: \$\{\{ github\.workspace \}\}\/deployment\n\s+run: npm test$/mu,
  'Links must run the tests against the deployment checkout',
);
assert.match(
  links,
  /- name: '[^']*Compare[^']*'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n/u,
  'the comparison must run even when the link check fails',
);
assert.match(links, /^\s+path: deployment$/mu);
assert.match(
  await readFile(path.join(root, '.gitignore'), 'utf8'),
  /^\/deployment\/$/mu,
  'the deployment checkout path must be git-ignored, or the text scan trips on it',
);

assert.match(dependabot, /package-ecosystem: github-actions/u);
assert.match(dependabot, /package-ecosystem: npm/u);
assert.match(dependabot, /labels: \[dependencies, github-actions\]/u);

for (const file of [ci, pages, links, dependabot]) {
  assert.doesNotMatch(file, /renovate|claude/iu);
}

console.log('CI, Links, Pages, and Dependabot automation contracts are valid.');
