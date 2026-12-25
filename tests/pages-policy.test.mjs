import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { pagesPolicyErrors } from '../scripts/pages-policy.mjs';

const workflow = await readFile(
  new URL('../.github/workflows/pages.yml', import.meta.url),
  'utf8',
);

test('the real Pages workflow deploys an artifact that validate:site checked', () => {
  assert.deepEqual(pagesPolicyErrors(workflow), []);
});

test('a build job that uploads without validate:site is rejected', () => {
  const broken = workflow.replace(
    /^ +- name: .*\n(?: +#.*\n)* +run: npm run validate:site\n/m,
    '',
  );
  assert.notEqual(broken, workflow);
  assert.match(
    pagesPolicyErrors(broken).join('\n'),
    /without running npm run validate:site/,
  );
});

test('validate:site before the build or after the upload is rejected', () => {
  const stepAfter = workflow.replace(
    /(^ +- name: .*\n(?: +#.*\n)* +run: npm run validate:site\n)/m,
    '',
  );
  const tail = workflow.match(
    /^ +- name: .*\n(?: +#.*\n)* +run: npm run validate:site\n/m,
  )[0];
  const early = stepAfter.replace(/( +- name: '📦)/, `${tail}$1`);
  assert.match(pagesPolicyErrors(early).join('\n'), /after npm run build/);
  const late = stepAfter.replace(/(include-hidden-files: true\n)/, `$1${tail}`);
  assert.match(
    pagesPolicyErrors(late).join('\n'),
    /uploaded after npm run validate:site/,
  );
});

test('an unpinned or mismatched runner is rejected', () => {
  const latest = workflow.replace(
    /runs-on: ubuntu-24\.04/,
    'runs-on: ubuntu-latest',
  );
  assert.match(pagesPolicyErrors(latest).join('\n'), /pinned runner/);
  const other = workflow.replace(
    /runs-on: ubuntu-24\.04/,
    'runs-on: ubuntu-22.04',
  );
  assert.match(
    pagesPolicyErrors(other).join('\n'),
    /differs from the validation runner/,
  );
});

test('a deploy job fed by a job with no upload is rejected', () => {
  const orphan = workflow.replace(/needs: build/, 'needs: validation');
  assert.match(
    pagesPolicyErrors(orphan).join('\n'),
    /exactly one job that uploads/,
  );
});
