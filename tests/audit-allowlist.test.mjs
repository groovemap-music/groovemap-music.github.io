import assert from 'node:assert/strict';
import test from 'node:test';

import { checkAllowlist } from '../scripts/audit-allowlist.mjs';

const now = new Date('2026-12-24T00:00:00Z');
const id = 'GHSA-aaaa-bbbb-cccc';
const report = {
  vulnerabilities: {
    picomatch: {
      via: [{ url: `https://github.com/advisories/${id}` }, 'other'],
    },
  },
};
const entry = (expiry) => ({ [id]: { active: true, expiry, notes: 'n' } });

test('accepts a live entry with a future expiry', () => {
  assert.deepEqual(
    checkAllowlist({ allowlist: [entry('2027-01-01T00:00:00Z')] }, report, now),
    [],
  );
});

test('rejects an expired entry', () => {
  const [failure] = checkAllowlist(
    { allowlist: [entry('2026-12-18T00:00:00Z')] },
    report,
    now,
  );
  assert.match(failure, /expired/u);
});

test('rejects an entry without an expiry', () => {
  assert.match(checkAllowlist({ allowlist: [id] }, report, now)[0], /expiry/u);
});

test('rejects an entry npm audit no longer reports', () => {
  const clean = { vulnerabilities: {} };
  const failures = checkAllowlist(
    { allowlist: [entry('2027-01-01T00:00:00Z')] },
    clean,
    now,
  );
  assert.match(failures.join(), /no longer reported/u);
});

test('fails when the audit output is not a report', () => {
  assert.throws(
    () => checkAllowlist({ allowlist: [] }, { error: {} }, now),
    /did not run/u,
  );
});

test('an empty allowlist passes', () => {
  assert.deepEqual(checkAllowlist({ allowlist: [] }, report, now), []);
});
