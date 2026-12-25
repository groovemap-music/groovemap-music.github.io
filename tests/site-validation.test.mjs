import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import sharp from 'sharp';

import { brandProvenanceErrors } from '../scripts/brand-validation.mjs';
import {
  canonicalOrigin,
  deployedAssetPath,
  idsFromHtml,
  letterTouchingCodeErrors,
  normalizeInternalReference,
  outputPathForUrl,
  referencesFromHtml,
  securityTxtErrors,
} from '../scripts/site-validation.mjs';
import {
  brandContractErrors,
  designRepository,
  designRevision,
  promotedAssets,
} from '../scripts/brand-contract.mjs';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

test('normalizes only same-origin site references', () => {
  assert.equal(
    normalizeInternalReference('/about/', `${canonicalOrigin}/`).href,
    `${canonicalOrigin}/about/`,
  );
  assert.equal(
    normalizeInternalReference('#details', `${canonicalOrigin}/about/`).href,
    `${canonicalOrigin}/about/#details`,
  );
  assert.equal(
    normalizeInternalReference('https://github.com/groovemap-music'),
    null,
  );
  assert.equal(normalizeInternalReference('mailto:test@example.com'), null);
});

test('maps routes and assets to generated output paths', () => {
  assert.equal(
    outputPathForUrl('/tmp/dist', new URL('/', canonicalOrigin)),
    '/tmp/dist/index.html',
  );
  assert.equal(
    outputPathForUrl('/tmp/dist', new URL('/about/', canonicalOrigin)),
    '/tmp/dist/about/index.html',
  );
  assert.equal(
    outputPathForUrl(
      '/tmp/dist',
      new URL('/brand/favicon.svg', canonicalOrigin),
    ),
    '/tmp/dist/brand/favicon.svg',
  );
});

test('extracts references and fragment identifiers from HTML', () => {
  const html =
    '<main id="content"><a href="#content"><img src="/brand/favicon.svg" alt=""></a></main>';
  assert.deepEqual(referencesFromHtml(html), [
    '#content',
    '/brand/favicon.svg',
  ]);
  assert.deepEqual([...idsFromHtml(html)], ['content']);
});

test('flags a letter touching inline code on either side', () => {
  // The shape the built self-host page shipped: a source line break before
  // <code> left no space in the output.
  const joinedBefore =
    '<p>In Claude Code, the<code>groovemap-homelab</code> plugin</p>';
  const joinedAfter = '<p>Run <code>make</code>then stop</p>';
  assert.deepEqual(
    letterTouchingCodeErrors(joinedBefore).map(({ line }) => line),
    [1],
  );
  assert.deepEqual(
    letterTouchingCodeErrors(joinedAfter).map(({ line }) => line),
    [1],
  );
  assert.equal(
    letterTouchingCodeErrors(joinedBefore)[0].context.includes('the<code>'),
    true,
  );
});

test('accepts a space or punctuation around inline code', () => {
  const html = [
    '<p>In Claude Code, the <code>groovemap-homelab</code> plugin.</p>',
    '<p>Run <code>make</code>, then <code>make test</code>.</p>',
    '<p>Multi-arch (<code>linux/amd64</code>) images, and (<code>x</code>)</p>',
  ].join('\n');
  assert.deepEqual(letterTouchingCodeErrors(html), []);
});

test('reports the line of each letter-touching code element', () => {
  const html =
    '<p>ok <code>a</code></p>\n<p>bad<code>b</code></p>\n<p>x</code>y</p>';
  assert.deepEqual(
    letterTouchingCodeErrors(html).map(({ line }) => line),
    [2, 3],
  );
});

test('keeps the Astro root-site and active deployment contracts', async () => {
  const astroConfig = await readFile(
    path.join(repositoryRoot, 'astro.config.mjs'),
    'utf8',
  );
  assert.match(astroConfig, /site: 'https:\/\/groovemap\.music'/u);
  assert.doesNotMatch(astroConfig, /\bbase\s*:/u);

  const pagesWorkflow = await readFile(
    path.join(repositoryRoot, '.github', 'workflows', 'pages.yml'),
    'utf8',
  );
  assert.match(pagesWorkflow, /contents: read/u);
  assert.match(pagesWorkflow, /pages: write/u);
  assert.match(pagesWorkflow, /id-token: write/u);
  assert.match(pagesWorkflow, /environment:\n\s+name: github-pages/u);
  assert.match(pagesWorkflow, /uses: [^@]+@[0-9a-f]{40}/u);
  assert.match(pagesWorkflow, /uses: actions\/setup-node@[0-9a-f]{40}/u);
  assert.match(
    pagesWorkflow,
    /uses: actions\/upload-pages-artifact@[0-9a-f]{40}/u,
  );
  assert.doesNotMatch(pagesWorkflow, /uses: withastro\/action@/u);
});

test('declares an unversioned non-publishable package with no release hooks', async () => {
  const manifest = JSON.parse(
    await readFile(path.join(repositoryRoot, 'package.json'), 'utf8'),
  );
  assert.equal(manifest.private, true);
  assert.equal(manifest.version, '0.0.0-private');
  assert.equal(manifest.packageManager, 'npm@12.0.2');
  assert.equal(manifest.scripts.release, undefined);
  assert.equal(manifest.devDependencies?.commitizen, undefined);
});

test('builds once before license validation in the local check DAG', async () => {
  const justfile = await readFile(
    path.join(repositoryRoot, 'Justfile'),
    'utf8',
  );
  const checkRecipe = /^check:\s+(.+)$/mu.exec(justfile);
  assert.ok(checkRecipe, 'Justfile must define the check recipe');

  const dependencies = checkRecipe[1].trim().split(/\s+/u);
  assert.equal(
    dependencies.filter((dependency) => dependency === 'build').length,
    1,
  );
  assert.ok(
    dependencies.indexOf('build') < dependencies.indexOf('license-check'),
    'check must build dist before validating distributed licenses',
  );

  const installRecipe = /^install-check:\s+(.+)$/mu.exec(justfile);
  assert.ok(installRecipe, 'Justfile must define the install-check recipe');
  // install-check is the CI step that runs after the build, so the browser
  // smoke test rides on it and CI cannot skip it.
  assert.deepEqual(installRecipe[1].trim().split(/\s+/u), [
    'validate-site',
    'smoke',
  ]);
  assert.ok(!dependencies.includes('promote-brand'));
});

test('keeps public copy current and out of internal transition language', async () => {
  const publicCopy = (
    await Promise.all(
      [
        'src/pages/index.astro',
        'src/pages/about/index.astro',
        'src/pages/self-host/index.astro',
      ].map((file) => readFile(path.join(repositoryRoot, file), 'utf8')),
    )
  ).join('\n');

  for (const stalePhrase of [
    'private-first',
    'decomposing its original platform',
    'come online',
  ]) {
    assert.doesNotMatch(publicCopy, new RegExp(stalePhrase, 'iu'));
  }
  assert.match(publicCopy, /public repositories/iu);
  assert.match(publicCopy, /https:\/\/github\.com\/groovemap-music\b/u);
});

test('documents current Pages, DNS, and brand ownership', async () => {
  const [readme, runbook, provenanceText] = await Promise.all([
    readFile(path.join(repositoryRoot, 'README.md'), 'utf8'),
    readFile(path.join(repositoryRoot, 'docs', 'pages-runbook.md'), 'utf8'),
    readFile(
      path.join(repositoryRoot, 'public', 'brand', 'provenance.json'),
      'utf8',
    ),
  ]);
  const provenance = JSON.parse(provenanceText);

  assert.match(readme, /github\.com\/groovemap-music\/design/u);
  assert.match(readme, /github\.com\/groovemap-music\/automation/u);
  assert.match(runbook, /groovemap-music\/groovemap-music\.github\.io/u);
  // Pages and DNS ownership is stated once, without mapping the private
  // repositories; tests/public-text.test.mjs keeps their internals out.
  assert.match(
    readme,
    /Pages\s+and\s+DNS\s+are\s+managed\s+in\s+private\s+infrastructure\s+repos/u,
  );
  assert.match(
    runbook,
    /Pages and DNS configuration: managed in private infrastructure repos/u,
  );
  assert.match(runbook, /dig \+short groovemap\.music A/u);
  assert.match(runbook, /https:\/\/www\.groovemap\.music\//u);
  assert.equal(provenance.canonicalRepository, designRepository);
  assert.equal(provenance.canonicalRevision, designRevision);
});

const digest = (contents) =>
  createHash('sha256').update(contents).digest('hex');

// Builds a throwaway repository/build pair whose promoted brand files satisfy
// the pinned contract, so each test can introduce exactly one drift.
async function brandFixture() {
  const repositoryRoot = await mkdtemp(path.join(tmpdir(), 'brand-'));
  const outputRoot = path.join(repositoryRoot, 'dist');
  const assets = promotedAssets.map((asset, index) => {
    const contents = `promoted-brand-asset-${index}`;
    return { ...asset, contents, sha256: digest(contents) };
  });
  const contract = assets.map(({ contents: _contents, ...asset }) => asset);

  for (const asset of assets) {
    for (const target of [
      path.join(repositoryRoot, asset.destination),
      deployedAssetPath(outputRoot, asset.destination),
    ]) {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, asset.contents, 'utf8');
    }
  }

  const provenance = `${JSON.stringify(
    {
      assets: contract,
      canonicalRepository: designRepository,
      canonicalRevision: designRevision,
      editableSources: ['brand/tokens.json', 'brand/templates/'],
      generatedBy: 'brand/render.mjs',
    },
    null,
    2,
  )}\n`;
  for (const target of [
    path.join(repositoryRoot, 'public', 'brand', 'provenance.json'),
    path.join(outputRoot, 'brand', 'provenance.json'),
  ]) {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, provenance, 'utf8');
  }

  const check = () =>
    brandProvenanceErrors({
      designRepository,
      designRevision,
      outputRoot,
      promotedAssets: contract,
      repositoryRoot,
    });

  return { assets, check, outputRoot, repositoryRoot };
}

test('maps every promoted brand file onto its deployed copy', () => {
  assert.equal(
    deployedAssetPath('/tmp/dist', 'public/brand/favicon.svg'),
    '/tmp/dist/brand/favicon.svg',
  );
  assert.equal(
    deployedAssetPath('/tmp/dist', 'public/site.webmanifest'),
    '/tmp/dist/site.webmanifest',
  );
});

test('validates brand contract state without filesystem access', () => {
  const [asset] = promotedAssets;
  assert.deepEqual(
    brandContractErrors({
      assetDigests: [
        {
          asset,
          deployedDigest: asset.sha256,
          deployedPath: 'dist/brand/favicon.svg',
          sourceDigest: asset.sha256,
        },
      ],
      designRepository,
      designRevision,
      deployedProvenancePath: 'dist/brand/provenance.json',
      promotedAssets: [asset],
      provenance: {
        assets: [asset],
        canonicalRepository: designRepository,
        canonicalRevision: designRevision,
      },
      provenanceMatchesDeployment: true,
    }),
    [],
  );
});

test('accepts a build whose brand files match the pinned design digests', async (t) => {
  const fixture = await brandFixture();
  t.after(() => rm(fixture.repositoryRoot, { force: true, recursive: true }));

  assert.deepEqual(await fixture.check(), []);
});

test('rejects drift in a promoted brand source file', async (t) => {
  const fixture = await brandFixture();
  t.after(() => rm(fixture.repositoryRoot, { force: true, recursive: true }));

  const [asset] = fixture.assets;
  await writeFile(
    path.join(fixture.repositoryRoot, asset.destination),
    'tampered',
    'utf8',
  );

  assert.deepEqual(await fixture.check(), [
    `${asset.destination} does not match its pinned design digest`,
  ]);
});

test('rejects drift in the deployed copy of a promoted brand file', async (t) => {
  const fixture = await brandFixture();
  t.after(() => rm(fixture.repositoryRoot, { force: true, recursive: true }));

  const [asset] = fixture.assets;
  const deployed = deployedAssetPath(fixture.outputRoot, asset.destination);
  await writeFile(deployed, 'tampered', 'utf8');

  assert.deepEqual(await fixture.check(), [
    `${path.relative(fixture.repositoryRoot, deployed)} does not match its pinned design digest`,
  ]);
});

test('rejects a missing deployed brand file', async (t) => {
  const fixture = await brandFixture();
  t.after(() => rm(fixture.repositoryRoot, { force: true, recursive: true }));

  const [asset] = fixture.assets;
  const deployed = deployedAssetPath(fixture.outputRoot, asset.destination);
  await rm(deployed);

  assert.deepEqual(await fixture.check(), [
    `${path.relative(fixture.repositoryRoot, deployed)} does not match its pinned design digest`,
  ]);
});

test('rejects deployed provenance that diverges from the reviewed source', async (t) => {
  const fixture = await brandFixture();
  t.after(() => rm(fixture.repositoryRoot, { force: true, recursive: true }));

  const deployed = path.join(fixture.outputRoot, 'brand', 'provenance.json');
  await writeFile(deployed, '{"canonicalRevision": "0"}\n', 'utf8');

  assert.deepEqual(await fixture.check(), [
    `${path.relative(fixture.repositoryRoot, deployed)} does not match the reviewed brand provenance`,
  ]);
});

test('rejects provenance that unpins the design repository or commit', async (t) => {
  const fixture = await brandFixture();
  t.after(() => rm(fixture.repositoryRoot, { force: true, recursive: true }));

  const errors = await brandProvenanceErrors({
    designRepository: 'https://github.com/example/design',
    designRevision: '0000000000000000000000000000000000000000',
    outputRoot: fixture.outputRoot,
    promotedAssets: [],
    repositoryRoot: fixture.repositoryRoot,
  });

  assert.deepEqual(errors, [
    'brand provenance must name the public design repository https://github.com/example/design',
    'brand provenance must name the pinned full design commit 0000000000000000000000000000000000000000',
    'brand provenance asset contract does not match the reviewed design outputs',
  ]);
});

test('PNG previews match the promoted SVG sources and declared sizes', async () => {
  const manifest = JSON.parse(
    await readFile(
      path.join(repositoryRoot, 'public/brand/previews.json'),
      'utf8',
    ),
  );
  assert.equal(manifest.previews.length, 2);
  for (const preview of manifest.previews) {
    const source = await readFile(path.join(repositoryRoot, preview.source));
    assert.equal(
      createHash('sha256').update(source).digest('hex'),
      preview.sourceSha256,
      `${preview.destination} must be regenerated with just render-previews`,
    );
    const png = await readFile(path.join(repositoryRoot, preview.destination));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), preview.width);
    assert.equal(png.readUInt32BE(20), preview.height);
  }
});

test('preview manifest records the locked sharp and libvips versions', async () => {
  const manifest = JSON.parse(
    await readFile(
      path.join(repositoryRoot, 'public/brand/previews.json'),
      'utf8',
    ),
  );
  const lock = JSON.parse(
    await readFile(path.join(repositoryRoot, 'package-lock.json'), 'utf8'),
  );
  assert.equal(
    manifest.tool.sharp,
    lock.packages['node_modules/sharp'].version,
    'previews.json must be regenerated with just render-previews after a sharp update',
  );
  assert.equal(
    manifest.tool.libvips,
    sharp.versions.vips,
    'previews.json must be regenerated with just render-previews after a libvips update',
  );
});

test('security.txt follows RFC 9116 and names no mailbox', async () => {
  const shipped = await readFile(
    path.join(repositoryRoot, 'public', '.well-known', 'security.txt'),
    'utf8',
  );
  assert.deepEqual(securityTxtErrors(shipped), []);

  const now = Date.parse('2026-12-24T00:00:00Z');
  const base = [
    'Contact: https://github.com/groovemap-music/groovemap-music.github.io/security/advisories/new',
    'Expires: 2027-06-01T00:00:00Z',
    'Preferred-Languages: en',
    `Canonical: ${canonicalOrigin}/.well-known/security.txt`,
  ];
  assert.deepEqual(securityTxtErrors(base.join('\n'), now), []);
  const variant = (index, line) =>
    securityTxtErrors(base.with(index, line).join('\n'), now);
  assert.match(
    variant(0, 'Contact: mailto:security@example.com')[0],
    /mailbox/u,
  );
  assert.match(variant(0, 'Contact: not a uri')[0], /not a URI/u);
  assert.match(variant(0, 'Contact: http://example.com/x')[0], /https/u);
  assert.match(variant(1, 'Expires: 2026-01-01T00:00:00Z')[0], /future/u);
  assert.match(variant(1, 'Expires: 2028-06-01T00:00:00Z')[0], /year/u);
  assert.match(variant(1, 'Expires: soon')[0], /ISO 8601/u);
  assert.match(variant(3, 'Canonical: https://example.com/x')[0], /Canonical/u);
});
