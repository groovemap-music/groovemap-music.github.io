// Binds the automation pin to the release tag its comment names. The shape
// check in automation-pin.mjs is offline; this check needs the network and runs
// from the fetch step only, before any automation code is fetched or run.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const automationRepo =
  'https://github.com/groovemap-music/automation.git';

const anyRef =
  /^[ \t]*(?:-[ \t]+)?uses:[ \t]*groovemap-music\/automation\/\.github\/workflows\/reusable-ci\.yml@(\S*)(.*)$/gmu;
const strictRef = /^([0-9a-f]{40}) # (v\d+\.\d+\.\d+)[ \t]*$/u;

/**
 * Every distinct { sha, version } pin in the given workflow texts. Any
 * reusable-ci.yml reference that is not exactly 'SHA # vX.Y.Z' is an error, so
 * a malformed pin can never be skipped while another one is verified.
 */
export function parsePins(texts) {
  const seen = new Map();
  for (const text of texts) {
    for (const [, ref, rest] of text.matchAll(anyRef)) {
      const m = strictRef.exec(`${ref}${rest}`);
      if (m === null)
        throw new Error(`malformed reusable-ci.yml pin: '${ref}${rest}'`);
      seen.set(`${m[1]} ${m[2]}`, { sha: m[1], version: m[2] });
    }
  }
  return [...seen.values()];
}

/**
 * Check `git ls-remote --tags` output for `version` against `sha`.
 * An annotated tag lists refs/tags/X (tag object) and refs/tags/X^{} (the
 * commit); a lightweight tag lists only refs/tags/X (the commit). The peeled
 * line wins when present.
 */
export function verifyTag(lsRemote, version, sha) {
  const direct = `refs/tags/${version}`;
  const peeled = `${direct}^{}`;
  const refs = new Map();
  for (const row of lsRemote.split('\n')) {
    const [id, ref, ...extra] = row.trim().split(/\s+/u);
    if (id && ref && extra.length === 0) refs.set(ref, id);
  }
  const commit = refs.get(peeled) ?? refs.get(direct);
  if (commit === undefined) {
    return {
      ok: false,
      message: `tag ${version} does not exist in groovemap-music/automation`,
    };
  }
  if (commit !== sha) {
    return {
      ok: false,
      message: `pin ${sha} is not tag ${version}: that tag peels to ${commit} in groovemap-music/automation`,
    };
  }
  return { ok: true, message: `pin ${sha} is tag ${version}` };
}

function lsRemoteTags(version) {
  return execFileSync(
    'git',
    [
      'ls-remote',
      '--tags',
      automationRepo,
      `refs/tags/${version}`,
      `refs/tags/${version}^{}`,
    ],
    { encoding: 'utf8' },
  );
}

function main() {
  const dir = '.github/workflows';
  const texts = readdirSync(dir)
    .filter((name) => name.endsWith('.yml'))
    .map((name) => readFileSync(`${dir}/${name}`, 'utf8'));
  let pins;
  try {
    pins = parsePins(texts);
  } catch (error) {
    console.error(`ERROR ${error.message}`);
    process.exit(2);
  }
  if (pins.length === 0) {
    console.error(
      `ERROR no groovemap-music/automation pin found in ${dir}/*.yml`,
    );
    process.exit(2);
  }
  // The Justfile fetches the SHA it extracted itself; with an argument, that
  // must be the only pin verified here.
  const expected = process.argv[2];
  if (expected !== undefined && pins.some((pin) => pin.sha !== expected)) {
    console.error(
      `ERROR pin to fetch (${expected}) is not the only pin in ${dir}/*.yml`,
    );
    process.exit(2);
  }
  let failed = false;
  for (const { sha, version } of pins) {
    const result = verifyTag(lsRemoteTags(version), version, sha);
    if (result.ok) console.log(result.message);
    else {
      console.error(`ERROR ${result.message}`);
      failed = true;
    }
  }
  if (failed) {
    console.error('refusing to fetch or run automation code');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
