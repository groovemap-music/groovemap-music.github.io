import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { creditLine, credits, dataSources } from '../src/content/credits.mjs';
import { footerCreditErrors } from '../scripts/site-validation.mjs';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const readSource = (file) => readFile(path.join(repositoryRoot, file), 'utf8');

// The footer as it stood before the credits: brand and three links only.
const footerWithoutCredits = `<footer class="site-footer"><div class="shell footer-layout"><p><strong class="wordmark">groovemap</strong><br><span class="tagline">explore the connections behind music</span></p><p><a href="https://github.com/groovemap-music">Source on GitHub</a><span aria-hidden="true"> · </span><a href="/about/">About the project</a><span aria-hidden="true"> · </span><a href="/self-host/">Self-host</a></p></div></footer>`;

const sourceLinks = dataSources
  .map((source) => `<a href="${source.href}">${source.name}</a>`)
  .join(' and ');
const footerWithCredits = footerWithoutCredits.replace(
  '</div></footer>',
  `<p class="footer-credits" data-credits>${credits.dataLead} ${sourceLinks}. ${credits.notAffiliated} ${credits.licenceLead} <a href="${credits.licenceHref}">${credits.licenceName}</a>.</p></div></footer>`,
);

test('the credit line names both sources, independence and the licence', () => {
  assert.equal(
    creditLine,
    'Music data from Discogs and MusicBrainz. GrooveMap is not affiliated with Discogs or MusicBrainz. Site source under the MIT License.',
  );
  assert.deepEqual(
    dataSources.map((source) => new URL(source.href).origin),
    ['https://www.discogs.com', 'https://musicbrainz.org'],
  );
});

test('the credit states no data licence or attribution form', () => {
  // No GrooveMap repository documents one licence for each source's data (the
  // MusicBrainz data GrooveMap loads is split across licences), so the line
  // must not claim one.
  assert.doesNotMatch(
    creditLine,
    /\bCC[ -]?(0|BY)|creative commons|public domain|licensed under|courtesy of/iu,
  );
});

test("the licence link points at this repository's MIT LICENSE", async () => {
  assert.equal(
    credits.licenceHref,
    'https://github.com/groovemap-music/groovemap-music.github.io/blob/main/LICENSE',
  );
  const licence = await readSource('LICENSE');
  assert.equal(licence.split('\n')[0], credits.licenceName);
});

test('the footer renders the shared constants instead of copying them', async () => {
  const layout = await readSource('src/layouts/BaseLayout.astro');
  assert.match(layout, /content\/credits\.mjs/u);
  for (const expression of [
    'credits.dataLead',
    'credits.notAffiliated',
    'credits.licenceLead',
    'credits.licenceHref',
    'credits.licenceName',
    'dataSources.map',
  ]) {
    assert.ok(
      layout.includes(`{${expression}`),
      `layout renders ${expression}`,
    );
  }
  for (const file of [
    'src/layouts/BaseLayout.astro',
    'src/pages/index.astro',
    'src/pages/about/index.astro',
    'src/pages/self-host/index.astro',
    'src/pages/404.astro',
  ]) {
    const source = await readSource(file);
    assert.ok(!source.includes(credits.notAffiliated), `${file} copies it`);
    assert.ok(!source.includes(credits.licenceHref), `${file} copies it`);
  }
});

test('the built-page check fails a footer without the credits', () => {
  const errors = footerCreditErrors(footerWithoutCredits);
  assert.ok(
    errors.some((error) => error.includes(creditLine)),
    `missing credit line not reported: ${errors}`,
  );
  for (const name of ['Discogs', 'MusicBrainz', 'MIT License']) {
    assert.ok(
      errors.some((error) => error.includes(`"${name}" link`)),
      `missing ${name} link not reported: ${errors}`,
    );
  }
  assert.deepEqual(footerCreditErrors('<main></main>'), ['has no <footer>']);
});

test('the built-page check passes the credited footer', () => {
  assert.deepEqual(footerCreditErrors(`<body>${footerWithCredits}</body>`), []);
});

test('the built-page check reads the footer, not the rest of the page', () => {
  const page = `<main><p>${creditLine}</p></main>${footerWithoutCredits}`;
  assert.notDeepEqual(footerCreditErrors(page), []);
  const wrongLink = footerWithCredits.replace(
    'https://musicbrainz.org/',
    'https://example.invalid/',
  );
  assert.deepEqual(footerCreditErrors(wrongLink), [
    'footer has no "MusicBrainz" link to https://musicbrainz.org/',
  ]);
});
