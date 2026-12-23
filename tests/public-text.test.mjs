import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  privateReferences,
  privateReferencesIn,
} from '../scripts/public-text.mjs';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

// Samples are assembled from parts so this file never contains a string the
// scan hunts for; the scan reads this file too.
const join = (...parts) => parts.join('');
const labelsOf = (text) => privateReferences(text).map(({ label }) => label);

test('flags each kind of private infrastructure reference', () => {
  const cases = [
    [join('groovemap-music', '/', 'secret-ops'), 'private-repository'],
    [
      join('https://github.com/', 'groovemap-music', '/', 'secret-ops.git'),
      'private-repository',
    ],
    [join('Simplicity', 'Guy', '/', 'example'), 'personal-repository'],
    [join('opentofu/example/dns', '.tf'), 'infrastructure-file'],
    [join('prod', '.tf', 'vars'), 'infrastructure-file'],
    [join('cloudflare', '_zone_example'), 'infrastructure-variable'],
    [join('groovemap', '_example_token'), 'infrastructure-variable'],
    [join('10', '.0.12.7'), 'private-address'],
    [join('172', '.20.1.1'), 'private-address'],
    [join('192', '.168.1.20'), 'private-address'],
    [join('100', '.101.4.2'), 'private-address'],
    [join('fd', '12:3456::1'), 'private-address'],
    [join('nas', '.lan'), 'private-host'],
    [join('db.example', '.internal'), 'private-host'],
    [join('box.tail0', '.ts.net'), 'private-host'],
    [join('router', '.home.arpa'), 'private-host'],
    [join('gm-', 'site-', '2uh'), 'ticket-id'],
    [join('gm-', 'deployment-', 'w63g'), 'ticket-id'],
    [join('hq-', 'xu5e'), 'ticket-id'],
  ];
  for (const [text, label] of cases) {
    assert.deepEqual(labelsOf(`See ${text}.`), [label], text);
  }
});

test('reports the line of each finding', () => {
  const text = ['first', 'second', join('host', '.lan'), 'fourth'].join('\n');
  assert.deepEqual(privateReferences(text), [
    {
      label: 'private-host',
      advice: 'internal host names identify private machines',
      line: 3,
      match: join('host', '.lan'),
    },
  ]);
});

test('leaves public references and look-alikes alone', () => {
  for (const text of [
    'https://github.com/groovemap-music/design/blob/main/TRADEMARKS.md',
    'groovemap-music/automation/.github/workflows/reusable-ci.yml',
    'https://github.com/groovemap-music/automation.git',
    'groovemap-music/groovemap-music.github.io',
    'See groovemap-music/deployment.',
    '@groovemap-music/maintainers and @groovemap-music/organization-site',
    'https://github.com/groovemap-music',
    'Review the OpenTofu plan before each apply.',
    'Pages and DNS are managed in private infrastructure repos.',
    'eslint 10.17.0, version 10.1.0, http://127.0.0.1:4321/',
    '.mise.local.toml',
    'GROOVEMAP_DESIGN_REPO and GROOVEMAP_DEPLOYMENT_REPO',
    'groovemap.music and www.groovemap.music',
    'gm-site and the gm prefix',
  ]) {
    assert.deepEqual(privateReferences(text), [], text);
  }
});

test('no public file maps private infrastructure', async () => {
  const findings = await privateReferencesIn(repositoryRoot);
  assert.deepEqual(
    findings.map(
      ({ file, line, label, match, advice }) =>
        `${file}:${line} ${label} ${match} (${advice})`,
    ),
    [],
  );
});
