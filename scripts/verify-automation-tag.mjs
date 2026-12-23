// Binds the automation pin to the release tag its comment names. The shape
// check in automation-pin.mjs is offline; this check needs the network and runs
// from the fetch step only, before any automation code is fetched or run.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const automationRepo =
  'https://github.com/groovemap-music/automation.git';

const pinLine =
  /^\s*(?:-\s+)?uses:\s*groovemap-music\/automation\/\.github\/workflows\/reusable-ci\.yml@([0-9a-f]{40}) # (v\d+\.\d+\.\d+)\s*$/gmu;

/** Every distinct { sha, version } pin found in the given workflow texts. */
export function parsePins(texts) {
  const seen = new Map();
  for (const text of texts) {
    for (const [, sha, version] of text.matchAll(pinLine)) {
      seen.set(`${sha} ${version}`, { sha, version });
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
  const pins = parsePins(texts);
  if (pins.length !== 1) {
    console.error(
      `ERROR ${dir}/*.yml must pin reusable-ci.yml to exactly one 'SHA # vX.Y.Z', found ${pins.length}`,
    );
    process.exit(2);
  }
  const [{ sha, version }] = pins;
  const result = verifyTag(lsRemoteTags(version), version, sha);
  if (!result.ok) {
    console.error(
      `ERROR ${result.message}; refusing to fetch or run automation code`,
    );
    process.exit(2);
  }
  console.log(result.message);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
