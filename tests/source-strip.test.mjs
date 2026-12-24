import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

import { repositoryRoot } from './helpers/stylesheet.mjs';

const source = path.join(repositoryRoot, 'src');
const home = await readFile(path.join(source, 'pages', 'index.astro'), 'utf8');
const strip = home.slice(
  home.indexOf('<section class="signal"'),
  home.indexOf('</section>', home.indexOf('<section class="signal"')),
);
const visible = strip.slice(strip.indexOf('signal-line'));
const text = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

test('the source strip reads Discogs + MusicBrainz → knowledge graph → discovery', () => {
  assert.equal(
    text(visible.slice(visible.indexOf('>') + 1)),
    'Discogs + MusicBrainz → Knowledge graph → Discovery',
  );
});

test('Discogs and MusicBrainz stay grouped as parallel inputs', () => {
  const group = strip.match(
    /<span class="signal-sources">([\s\S]*?)<\/span>\s*<span class="signal-arrow"/,
  );
  assert.ok(group, 'sources are wrapped in one group');
  assert.match(text(group[1]), /^Discogs \+ MusicBrainz$/);
});

test('the visual strip is hidden from assistive tech and has a text equivalent', () => {
  assert.match(strip, /class="shell signal-line"\s+aria-hidden="true"/);
  assert.match(
    text(strip),
    /Discogs and MusicBrainz data feed the knowledge graph, which powers discovery\./,
  );
});

test('no ↗ appears outside an external link', async () => {
  const files = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(astro|css|md|mdx|html|mjs|ts)$/.test(entry.name))
        files.push(full);
    }
  };
  await walk(source);
  for (const file of files) {
    const body = await readFile(file, 'utf8');
    const stripped = body.replace(/<a\b[\s\S]*?<\/a>/g, '');
    assert.ok(
      !stripped.includes('↗'),
      `${path.relative(repositoryRoot, file)} has ↗ outside an <a>`,
    );
  }
});
