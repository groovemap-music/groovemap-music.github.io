// Built-HTML metadata checks and the three-state theme toggle. Needs
// `just build` first (`just smoke`).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import { pathExists, repositoryRoot } from '../../scripts/filesystem.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const html = (file) => readFile(path.join(outputRoot, file), 'utf8');
const storageKey = 'groovemap-theme';

let browser;
let server;

before(async () => {
  assert.ok(
    await pathExists(path.join(outputRoot, 'index.html')),
    'dist/index.html is missing: run `just build` before the smoke test',
  );
  server = await serveDirectory(outputRoot);
  browser = await launchChrome();
});

after(async () => {
  await browser?.close();
  await server?.close();
});

test('the 404 page is noindex and has no canonical link', async () => {
  const page = await html('404.html');
  assert.match(page, /<meta name="robots" content="noindex"/);
  assert.doesNotMatch(page, /rel="canonical"/);
});

test('indexable pages keep their canonical link and no noindex', async () => {
  for (const file of ['index.html', 'about/index.html']) {
    const page = await html(file);
    assert.match(page, /rel="canonical"/, file);
    assert.doesNotMatch(page, /noindex/, file);
  }
});

test('the share image alt describes the image, not the tagline', async () => {
  const page = await html('index.html');
  for (const name of ['og:image:alt', 'twitter:image:alt']) {
    const alt = page.match(
      new RegExp(`(?:property|name)="${name}"\\s+content="([^"]*)"`),
    )?.[1];
    assert.ok(alt, `${name} is missing`);
    assert.match(alt, /music knowledge graph/);
    assert.doesNotMatch(alt, /connections behind music/);
  }
});

test('the theme button carries no aria-pressed', async () => {
  const page = await html('index.html');
  assert.doesNotMatch(page, /aria-pressed/);
});

async function open(colorScheme, stored) {
  const context = await browser.newContext({ colorScheme });
  const page = await context.newPage();
  await page.goto(`${server.origin}/`, { waitUntil: 'load' });
  if (stored) {
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k, v),
      [storageKey, stored],
    );
    await page.reload({ waitUntil: 'load' });
  }
  return { context, page };
}

const settled = (page, theme) =>
  page.waitForFunction(
    (value) => document.documentElement.dataset.theme === value,
    theme,
  );

const state = (page) =>
  page.evaluate((key) => {
    const button = document.querySelector('[data-theme-toggle]');
    return {
      theme: document.documentElement.dataset.theme,
      stored: localStorage.getItem(key),
      label: button.getAttribute('aria-label'),
      pressed: button.hasAttribute('aria-pressed'),
    };
  }, storageKey);

for (const [system, opposite] of [
  ['dark', 'light'],
  ['light', 'dark'],
]) {
  test(`toggle cycles system -> ${opposite} -> ${system} -> system on a ${system} OS`, async () => {
    const { context, page } = await open(system);
    try {
      const button = page.locator('[data-theme-toggle]');
      let s = await state(page);
      assert.deepEqual(
        [s.theme, s.stored, s.label, s.pressed],
        [system, null, `Switch to ${opposite} theme`, false],
      );

      await button.click();
      s = await state(page);
      assert.deepEqual(
        [s.theme, s.stored, s.label],
        [opposite, opposite, `Switch to ${system} theme`],
      );

      // The choice survives a reload.
      await page.reload({ waitUntil: 'load' });
      s = await state(page);
      assert.deepEqual([s.theme, s.stored], [opposite, opposite]);

      await button.click();
      s = await state(page);
      assert.deepEqual(
        [s.theme, s.stored, s.label],
        [system, system, 'Use system theme'],
      );

      await button.click();
      s = await state(page);
      assert.deepEqual(
        [s.theme, s.stored, s.label],
        [system, null, `Switch to ${opposite} theme`],
      );
    } finally {
      await context.close();
    }
  });
}

test('system mode follows prefers-color-scheme live and after reload', async () => {
  const { context, page } = await open('dark');
  try {
    assert.equal((await state(page)).theme, 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await settled(page, 'light');
    assert.equal((await state(page)).theme, 'light');
    await page.reload({ waitUntil: 'load' });
    assert.equal((await state(page)).theme, 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await settled(page, 'dark');
    assert.equal((await state(page)).theme, 'dark');
  } finally {
    await context.close();
  }
});

test('a pinned theme ignores the OS, and applies before first paint', async () => {
  const { context, page } = await open('dark', 'light');
  try {
    assert.equal((await state(page)).theme, 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(100);
    assert.equal((await state(page)).theme, 'light');
    // The inline script sets the theme before the body parses.
    const early = await page.evaluate(async () => {
      const response = await fetch('/');
      const text = await response.text();
      return text.indexOf('dataset.theme') < text.indexOf('<body');
    });
    assert.ok(early);
  } finally {
    await context.close();
  }
});
