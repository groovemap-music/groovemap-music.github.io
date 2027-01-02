import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { status, statusLine } from '../src/content/status.mjs';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const pages = [
  'src/pages/index.astro',
  'src/pages/about/index.astro',
  'src/pages/self-host/index.astro',
];
const readSource = (file) => readFile(path.join(repositoryRoot, file), 'utf8');

// Wording that says the project is a plan while the Self-host page says to run it.
const planWording =
  /being built|is being built|as it grows|follow the build|coming soon|work in progress|under construction/iu;

async function sourceFiles(directory) {
  const entries = await readdir(path.join(repositoryRoot, directory), {
    withFileTypes: true,
  });
  const files = [];
  for (const entry of entries) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await sourceFiles(relative)));
    else files.push(relative);
  }
  return files;
}

test('only the home page prints the status, and it prints all of it', async () => {
  const [home, ...others] = pages;
  const source = await readSource(home);
  assert.match(source, /content\/status\.mjs/u, 'home imports the status');
  assert.match(source, /\{status\.works\}/u, 'home renders what works');
  assert.match(source, /\{status\.notYet\}/u, 'home renders what does not');
  assert.match(source, /data-status/u, 'home marks the status line');
  for (const page of others) {
    const text = await readSource(page);
    assert.doesNotMatch(text, /status\.mjs|data-status/u, `${page} repeats it`);
  }
});

test('the home page leads with what a visitor can do today', async () => {
  const source = await readSource(pages[0]);
  const buttons = [
    ...source.matchAll(/<a class="button[^"]*" href="([^"]+)"/gu),
  ];
  const actions = source.slice(source.indexOf('<div class="actions">'));
  const firstRow = [
    ...actions.slice(0, actions.indexOf('</div>')).matchAll(/href="([^"]+)"/gu),
  ];
  assert.deepEqual(
    firstRow.map((match) => match[1]),
    ['/self-host/', 'https://github.com/groovemap-music'],
    'two buttons, homelab first',
  );
  assert.ok(buttons.length >= 2);
});

test('the home page shows the product with a real screenshot', async () => {
  const source = await readSource(pages[0]);
  const shot = /<img\s+src="(\/images\/[^"]+)"\s+alt="([^"]{20,})"/u.exec(
    source,
  );
  assert.ok(shot, 'a described screenshot sits on the home page');
  await readFile(path.join(repositoryRoot, 'public', shot[1]));
});

test('no page repeats the status wording instead of using the constant', async () => {
  for (const page of pages) {
    const source = await readSource(page);
    assert.ok(!source.includes(status.works), `${page} copies the status`);
    assert.ok(!source.includes(status.notYet), `${page} copies the status`);
  }
});

test('no source says the project is only being built', async () => {
  for (const file of await sourceFiles('src')) {
    const text = await readSource(file);
    assert.doesNotMatch(text, planWording, `${file} reads like a plan`);
  }
});

test('the status says what works and what does not, with no promises', () => {
  assert.match(status.works, /run .* on your own Docker host/iu);
  assert.match(status.notYet, /no hosted copy/iu);
  assert.match(statusLine, /^Today: /u);
  assert.ok(statusLine.length < 200, 'the status stays short');
  assert.doesNotMatch(
    statusLine,
    /\b(soon|will|planned|roadmap|v?\d+\.\d+|20\d\d|GB|TB|fast|best)\b/iu,
    'no dates, versions, sizes, promises or superlatives',
  );
});
