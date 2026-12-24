import assert from 'node:assert/strict';
import test from 'node:test';

import { parsePins, verifyTag } from '../scripts/verify-automation-tag.mjs';

const sha = '8e00573c94eac5e4f9a5cad6b989b51f6572fde5';
const tagObject = '1111111111111111111111111111111111111111';
const other = '2222222222222222222222222222222222222222';

// Recorded `git ls-remote --tags <repo> refs/tags/v0.1.0 refs/tags/v0.1.0^{}` shapes.
const annotated = `${tagObject}\trefs/tags/v0.1.0\n${sha}\trefs/tags/v0.1.0^{}\n`;
const lightweight = `${sha}\trefs/tags/v0.1.0\n`;

test('accepts an annotated tag whose peeled commit is the pin', () => {
  assert.equal(verifyTag(annotated, 'v0.1.0', sha).ok, true);
});

test('accepts a lightweight tag that points at the pin', () => {
  assert.equal(verifyTag(lightweight, 'v0.1.0', sha).ok, true);
});

test('never treats an annotated tag object as the commit', () => {
  const result = verifyTag(annotated, 'v0.1.0', tagObject);
  assert.equal(result.ok, false);
  assert.match(result.message, new RegExp(sha, 'u'));
});

test('rejects a pin that differs from the tag commit', () => {
  for (const out of [annotated, lightweight]) {
    const result = verifyTag(out, 'v0.1.0', other);
    assert.equal(result.ok, false);
    assert.match(result.message, /is not tag v0\.1\.0/u);
  }
});

test('rejects a tag that does not exist', () => {
  for (const out of ['', `${sha}\trefs/tags/v0.2.0\n`]) {
    const result = verifyTag(out, 'v0.1.0', sha);
    assert.equal(result.ok, false);
    assert.match(result.message, /does not exist/u);
  }
});

test('does not match a different tag sharing a prefix', () => {
  assert.equal(
    verifyTag(`${sha}\trefs/tags/v0.1.01\n`, 'v0.1.0', sha).ok,
    false,
  );
});

test('parses distinct pins from workflow text', () => {
  const line = `    uses: groovemap-music/automation/.github/workflows/reusable-ci.yml@${sha} # v0.1.0`;
  assert.deepEqual(parsePins([line, `- ${line.trim()}`, 'name: x']), [
    { sha, version: 'v0.1.0' },
  ]);
  assert.equal(
    parsePins([line, line.replace(sha, other.replace(/2/gu, 'a'))]).length,
    2,
  );
  for (const bad of [
    `    "\\x75ses": x/y@${sha}`,
    `name: a\r    uses: groovemap-music/automation/x@${sha}`,
    line.replace('groovemap-music', 'GrooveMap-Music'),
    `    "uses": groovemap-music/automation/x@${sha} # v0.1.0`,
    '    uses: "groo\\x76emap-music/automation/.github/workflows/reusable-ci.yml@' +
      sha +
      '"',
    '    uses: >',
    '    { uses: x/y@' + sha + ' }',
    `    uses: "groovemap-music/automation/.github/workflows/reusable-ci.yml@${sha}" # v0.1.0`,
    `# groovemap-music/automation is pinned elsewhere`,
    line.replace(' # v0.1.0', ''),
    line.replace('# v0.1.0', '# 0.1.0'),
    line.replace(sha, 'main'),
  ]) {
    assert.throws(() => parsePins([bad]), /malformed|unsupported|bare CR/u);
  }
});
