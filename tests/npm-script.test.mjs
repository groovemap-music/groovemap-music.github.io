import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'scripts', 'npm.sh');
const pinned = /^node = "([^"]+)"/m.exec(
  readFileSync(path.join(root, '.mise.toml'), 'utf8'),
)[1];
const dirs = [];

after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// Build a PATH directory of stub executables. The PATH keeps only the system
// directories after it so `bash`, `sed` and `head` still resolve, and real mise,
// node and npm (Homebrew, mise shims) do not.
function stubs(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'npm-script-'));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    const file = path.join(dir, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
  }
  return dir;
}

function run(dir, args = ['ci']) {
  return spawnSync('/bin/bash', [script, ...args], {
    encoding: 'utf8',
    env: { PATH: `${dir}:/usr/bin:/bin` },
  });
}

describe('scripts/npm.sh', () => {
  it('falls back to plain npm without mise when Node matches the pin', () => {
    const dir = stubs({
      node: `echo v${pinned}`,
      npm: 'echo "plain npm $*"',
    });
    const result = run(dir, ['run', 'dev']);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'plain npm run dev');
  });

  it('stops without mise when Node differs from the pin, naming the version and both routes', () => {
    const dir = stubs({ node: 'echo v22.1.0', npm: 'echo should not run' });
    const result = run(dir);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
    assert.match(
      result.stderr,
      new RegExp(`Node ${pinned.replaceAll('.', '\\.')} is required`),
    );
    assert.match(result.stderr, /22\.1\.0 is on PATH/);
    assert.match(result.stderr, /install mise/);
    assert.match(result.stderr, /install Node/);
  });

  it('stops with the same guidance when neither mise nor node is installed', () => {
    const result = run(stubs({}));
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      new RegExp(`Node ${pinned.replaceAll('.', '\\.')} is required`),
    );
  });

  it('hints at mise trust instead of printing the raw mise error', () => {
    const dir = stubs({
      mise: 'echo "mise ERROR Config files in .mise.toml are not trusted." >&2; exit 1',
      node: `echo v${pinned}`,
      npm: 'echo should not run',
    });
    const result = run(dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Run: mise trust/);
    assert.doesNotMatch(result.stderr, /ERROR/);
  });

  it('uses the mise toolchain when mise is installed and trusted', () => {
    const dir = stubs({
      mise: 'echo /nonexistent-tool-root',
      node: 'echo "pinned node $*"',
    });
    const result = run(dir, ['ci']);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /pinned node .*npm-cli\.js ci/);
  });
});
