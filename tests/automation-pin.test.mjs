import assert from 'node:assert/strict';
import test from 'node:test';

import { reusableCallerPattern } from '../scripts/automation-pin.mjs';

const sha = '8e00573c94eac5e4f9a5cad6b989b51f6572fde5';
const line = (rest) =>
  `    uses: groovemap-music/automation/.github/workflows/reusable-ci.yml@${rest}`;

test('accepts any full SHA pin with a version comment', () => {
  assert.match(line(`${sha} # v0.1.0`), reusableCallerPattern);
  assert.match(line(`${'a'.repeat(40)} # v12.3.45`), reusableCallerPattern);
});

test('rejects pins without the SHA-plus-version shape', () => {
  for (const rest of [
    sha,
    `${sha} # 0.1.0`,
    `${sha} # v0.1`,
    `${sha.slice(0, 39)} # v0.1.0`,
    `${sha.toUpperCase()} # v0.1.0`,
    'main # v0.1.0',
    'v0.1.0',
  ]) {
    assert.doesNotMatch(line(rest), reusableCallerPattern, rest);
  }
});
