import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { organization, publicRepositories } from './public-repositories.mjs';

// This repository is public, so every file in it is public text. These rules
// catch references that map the owner's private infrastructure: repositories
// a visitor cannot open, the OpenTofu files and variables inside them,
// internal network addresses and host names, and private tracker ids. None of
// them helps a visitor or a contributor. Each pattern is written so that this
// file never contains a string it hunts for.

const repositoryName = /^(?<name>[\w.-]+?)(?:\.git)?\.*$/u;

const rules = [
  {
    label: 'private-repository',
    advice: `reference only the public ${organization} repositories`,
    pattern: new RegExp(`(?<![@\\w.-])${organization}/([\\w.-]+)`, 'gu'),
    // A reference to a public repository is fine; anything else is private.
    allows: ([, reference]) =>
      publicRepositories.includes(repositoryName.exec(reference).groups.name),
  },
  {
    label: 'personal-repository',
    advice: "the owner's personal repositories are outside this organization",
    pattern: /(?<![@\w.-])SimplicityGuy\/[\w.-]+/giu,
  },
  {
    label: 'infrastructure-file',
    advice: 'OpenTofu sources live in private infrastructure repos',
    pattern: /[\w./-]*\w\.tf(?:vars|state)?\b(?![.-]?\w)/gu,
  },
  {
    label: 'infrastructure-variable',
    advice: 'OpenTofu variables live in private infrastructure repos',
    // OpenTofu variables are lower snake case. Upper-case environment
    // variables such as the design-checkout setting are public contributor
    // settings, so this rule is case-sensitive.
    pattern: /\b(?:cloudflare|groovemap)_[a-z0-9_]+/gu,
  },
  {
    label: 'private-address',
    advice: 'internal network addresses identify private hosts',
    pattern: new RegExp(
      [
        // RFC 1918, carrier-grade NAT (Tailscale) and link-local IPv4.
        String.raw`(?<![\w.])(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|169\.254)\.\d{1,3}\.\d{1,3}(?!\.?\d)`,
        // IPv6 unique local addresses.
        String.raw`(?<![\w:])f[cd][0-9a-f]{2}(?::[0-9a-f]{0,4}){2,7}`,
      ].join('|'),
      'giu',
    ),
  },
  {
    label: 'private-host',
    advice: 'internal host names identify private machines',
    pattern: new RegExp(
      String.raw`\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:lan|internal|intranet|localdomain|local|home\.arpa|ts\.net)(?![\w-]|\.[\w-])`,
      'giu',
    ),
  },
  {
    label: 'ticket-id',
    advice: 'private tracker ids mean nothing to a reader outside',
    pattern: /\b(?:gm-[a-z]+-[a-z0-9]{3,4}|hq-[a-z0-9]{4})(?:\.\d+)*\b/gu,
  },
];

// Every finding in one text, with its 1-based line.
export function privateReferences(text) {
  const findings = [];
  for (const { label, advice, pattern, allows } of rules) {
    for (const match of text.matchAll(pattern)) {
      if (allows?.(match)) {
        continue;
      }
      const line = text.slice(0, match.index).split('\n').length;
      findings.push({ label, advice, line, match: match[0] });
    }
  }
  return findings.sort((a, b) => a.line - b.line);
}

const execFileAsync = promisify(execFile);
const binaryProbe = 8192;

// Every file git would publish from this tree: tracked files plus untracked
// files that are not ignored, so a new file is checked before it is added.
// Ignored files (dependencies, builds, local environment files) are never read.
export async function publicFiles(repositoryRoot) {
  const { stdout } = await execFileAsync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: repositoryRoot, maxBuffer: 16 * 1024 * 1024 },
  );
  return [...new Set(stdout.split('\0').filter(Boolean))].sort();
}

export async function privateReferencesIn(repositoryRoot) {
  const findings = [];
  for (const file of await publicFiles(repositoryRoot)) {
    let contents;
    try {
      contents = await readFile(path.join(repositoryRoot, file));
    } catch (error) {
      // A tracked file deleted in the working tree publishes nothing.
      if (error.code === 'ENOENT') {
        continue;
      }
      throw error;
    }
    if (contents.subarray(0, binaryProbe).includes(0)) {
      continue;
    }
    for (const finding of privateReferences(contents.toString('utf8'))) {
      findings.push({ file, ...finding });
    }
  }
  return findings;
}
