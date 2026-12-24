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

test('Home, About and Self-host each render the shared status', async () => {
  for (const page of pages) {
    const source = await readSource(page);
    assert.match(source, /content\/status\.mjs/u, `${page} imports the status`);
    assert.match(source, /\{status\.works\}/u, `${page} renders what works`);
    assert.match(
      source,
      /\{status\.notYet\}/u,
      `${page} renders what does not`,
    );
    assert.match(source, /data-status/u, `${page} marks the status line`);
  }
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
