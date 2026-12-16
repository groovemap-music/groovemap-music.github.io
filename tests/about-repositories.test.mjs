import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

// The public repositories in the design repository's catalog
// (catalog/repositories.json, publication_status "public") at design commit
// 4fdf635. The private ones must never be linked: their URLs 404 for visitors.
const publicRepositories = [
  '.github',
  'analytics-engine',
  'automation',
  'catalog-api',
  'database-schema',
  'deployment',
  'design',
  'discogs-graph-enricher',
  'discogs-ingestion',
  'discogs-sql-loader',
  'graph-explorer',
  'groovemap-music.github.io',
  'mcp-server',
  'musicbrainz-graph-enricher',
  'musicbrainz-ingestion',
  'musicbrainz-sql-loader',
  'operations-console',
  'operations-toolkit',
  'postgres',
  'python-libraries',
];
const privateRepositories = ['infra', 'planning-archive'];
const organization = 'https://github.com/groovemap-music';

const textOf = (html) =>
  html
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .replace(/ ([),.;:])/gu, '$1')
    .trim();

const aboutPage = await readFile(
  path.join(repositoryRoot, 'src', 'pages', 'about', 'index.astro'),
  'utf8',
);

function listedRepositories() {
  const items = [];
  for (const [, list] of aboutPage.matchAll(
    /<ul class="repository-list">([\s\S]*?)<\/ul>/gu,
  )) {
    for (const [, body] of list.matchAll(/<li>([\s\S]*?)<\/li>/gu)) {
      const link = /<a href="([^"]+)">([\s\S]*?)<\/a>/u.exec(body);
      assert.ok(link, `each repository item links its repository: ${body}`);
      const summary = /<p>([\s\S]*?)<\/p>/u.exec(body);
      assert.ok(summary, `each repository item says what it does: ${body}`);
      items.push({
        href: link[1],
        name: textOf(link[2]),
        summary: textOf(summary[1]),
      });
    }
  }
  return items;
}

test('about page links every public repository by name', () => {
  const items = listedRepositories();
  assert.deepEqual(
    items.map((item) => item.name).sort(),
    [...publicRepositories].sort(),
  );
  for (const item of items) {
    assert.equal(item.href, `${organization}/${item.name}`);
  }
});

test('about page gives each repository one line', () => {
  for (const { name, summary } of listedRepositories()) {
    assert.ok(summary.length > 0, `${name} has a description`);
    assert.ok(
      summary.length <= 120,
      `${name}'s description fits on one line (${summary.length} characters)`,
    );
    assert.equal(
      summary.match(/[.!?](\s|$)/gu)?.length,
      1,
      `${name}'s description is one sentence`,
    );
  }
});

test('no page links a private repository', async () => {
  const pages = ['index.astro', 'about/index.astro', 'self-host/index.astro'];
  for (const page of pages) {
    const source = await readFile(
      path.join(repositoryRoot, 'src', 'pages', page),
      'utf8',
    );
    for (const name of privateRepositories) {
      assert.doesNotMatch(
        source,
        new RegExp(`${organization}/${name}(?![\\w.-])`, 'u'),
        `${page} links the private ${name} repository`,
      );
    }
  }
});
