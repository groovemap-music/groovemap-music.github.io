import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  organization as organizationName,
  publicRepositories,
} from '../scripts/public-repositories.mjs';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const organization = `https://github.com/${organizationName}`;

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

test('no page links a repository outside the public catalog', async () => {
  const pages = ['index.astro', 'about/index.astro', 'self-host/index.astro'];
  const linked = new RegExp(`${organization}/([\\w.-]+)`, 'gu');
  for (const page of pages) {
    const source = await readFile(
      path.join(repositoryRoot, 'src', 'pages', page),
      'utf8',
    );
    for (const [, match] of source.matchAll(linked)) {
      const name = match.replace(/\.git$/u, '');
      assert.ok(
        publicRepositories.includes(name),
        `${page} links ${name}, which is not a public repository`,
      );
    }
  }
});
