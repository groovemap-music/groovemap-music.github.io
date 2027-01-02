import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

// What the deployment repository's homelab guide (docs/homelab.md, "Hardware
// and sizing" and "Architecture support") states, read at deployment commit
// f40f6e9. `just deploy` enforces the minimums (scripts/deploy_helpers.py:
// RAM_MINIMUMS, DATA_VOLUMES, SUPPORTED_ARCHITECTURES). The self-host page
// must not contradict them: a reader who follows the page must pass deploy.
const guide = {
  memoryMinimumGb: 16,
  memoryRecommendedGb: 32,
  diskMinimumGb: 310,
  diskWithMusicBrainzGb: 450,
  architectures: ['amd64', 'arm64'],
};

function textOf(html) {
  return html
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .replace(/ ([),.;])/gu, '$1')
    .replace(/\( /gu, '(')
    .trim();
}

async function requirementItems() {
  const source = await readFile(
    path.join(repositoryRoot, 'src/pages/self-host/index.astro'),
    'utf8',
  );
  const list = source.match(/<ul class="requirements">([\s\S]*?)<\/ul>/u);
  assert.ok(list, 'the self-host page lists its requirements');
  const items = new Map();
  for (const [, body] of list[1].matchAll(/<li>([\s\S]*?)<\/li>/gu)) {
    const heading = body.match(/<strong>([\s\S]*?)<\/strong>/u);
    assert.ok(heading, 'each requirement starts with a bold heading');
    items.set(textOf(heading[1]), textOf(body));
  }
  return items;
}

function itemMatching(items, pattern) {
  const found = [...items].filter(([heading]) => pattern.test(heading));
  assert.equal(found.length, 1, `one requirement heading matches ${pattern}`);
  return found[0][1];
}

test('self-host page states the memory and disk the deploy checks enforce', async () => {
  const sizing = itemMatching(await requirementItems(), /memory and disk/iu);
  assert.match(
    sizing,
    new RegExp(`\\b${guide.memoryMinimumGb} GB of memory\\b`, 'u'),
  );
  assert.match(
    sizing,
    new RegExp(`\\b${guide.memoryRecommendedGb} GB of memory\\b`, 'u'),
  );
  assert.match(
    sizing,
    new RegExp(`\\b${guide.diskMinimumGb} GB of free disk\\b`, 'u'),
  );
  assert.match(
    sizing,
    new RegExp(
      `\\b${guide.diskWithMusicBrainzGb} GB of disk with MusicBrainz\\b`,
      'u',
    ),
  );
  assert.match(sizing, /refuses to start below/u);

  // Every disk figure on the page is one the guide gives; a smaller one would
  // send readers to a host that deploy refuses.
  for (const [, gb] of sizing.matchAll(/\b(\d+) GB of (?:free )?disk\b/gu)) {
    assert.ok(
      [guide.diskMinimumGb, guide.diskWithMusicBrainzGb].includes(Number(gb)),
      `${gb} GB of disk is not a figure from the homelab guide`,
    );
  }
});

test('self-host page prints the deploy command and the unproven-path warning', async () => {
  const source = await readFile(
    path.join(repositoryRoot, 'src/pages/self-host/index.astro'),
    'utf8',
  );
  const text = textOf(source);
  for (const line of [
    'git clone https://github.com/groovemap-music/deployment.git',
    'cd deployment',
    'bash scripts/deploy.sh',
  ]) {
    assert.ok(text.includes(line), `the page prints "${line}"`);
  }
  assert.match(text, /not been run end to end on a clean host/u);
  const sizing = itemMatching(await requirementItems(), /memory and disk/iu);
  assert.match(sizing, /32 GB of memory is recommended/u);
  assert.match(sizing, /neither size is proven/u);
  assert.doesNotMatch(sizing, /tested on/u);
  assert.match(text, /about 22 hours/u);
});

test('self-host page lists every architecture the images are built for', async () => {
  const items = await requirementItems();
  const machine = itemMatching(items, /machine/iu);
  for (const architecture of guide.architectures) {
    assert.match(machine, new RegExp(`\\b${architecture}\\b`, 'u'));
    assert.match(machine, new RegExp(`linux/${architecture}\\b`, 'u'));
  }
  assert.doesNotMatch(machine, /\bonly\b/u);
});

// Optional drift check against the guide itself. Point GROOVEMAP_DEPLOYMENT_REPO
// at a checkout of groovemap-music/deployment to confirm the figures recorded
// above still match docs/homelab.md. The pre-merge gate stays offline, so it
// skips when the variable is unset.
const deploymentRoot = process.env.GROOVEMAP_DEPLOYMENT_REPO;

test(
  'recorded requirements match the deployment homelab guide',
  {
    skip: deploymentRoot
      ? false
      : 'set GROOVEMAP_DEPLOYMENT_REPO to a deployment checkout to compare',
  },
  async () => {
    const homelab = await readFile(
      path.join(deploymentRoot, 'docs/homelab.md'),
      'utf8',
    );
    const row = (label) => {
      const match = homelab.match(
        new RegExp(
          `^\\| ${label}[^|]*\\| (\\d+) GB[^|]*\\| (\\d+) GB[^|]*\\|`,
          'mu',
        ),
      );
      assert.ok(match, `the guide's sizing table has a "${label}" row`);
      return [Number(match[1]), Number(match[2])];
    };
    assert.deepEqual(row('Memory for Docker, production'), [
      guide.memoryMinimumGb,
      guide.memoryRecommendedGb,
    ]);
    assert.deepEqual(row('Free disk, new install'), [
      guide.diskMinimumGb,
      guide.diskWithMusicBrainzGb,
    ]);

    assert.match(
      homelab,
      /memory minimums \(16 GB, 32 GB recommended\) were \*\*not\*\* measured/u,
      'the guide still says the minimums were not measured; update the self-host page if someone has measured them',
    );

    const architecture = homelab.match(
      /### Architecture support\n+([\s\S]*?)(?:\n#|$)/u,
    );
    assert.ok(architecture, 'the guide has an Architecture support section');
    const published = [
      ...architecture[1].matchAll(/`linux\/([a-z0-9]+)`/gu),
    ].map(([, name]) => name);
    assert.deepEqual(
      [...new Set(published)].sort(),
      [...guide.architectures].sort(),
    );
  },
);
