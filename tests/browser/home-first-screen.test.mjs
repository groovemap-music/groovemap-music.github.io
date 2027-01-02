// Checks the home page first screen in headless Chrome on a small laptop and
// wider desktops: the headline takes two lines, both buttons and the Today note
// fit above the fold, and the homelab button comes first.
// Needs `just build` first; run with `just smoke`.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import { pathExists, repositoryRoot } from '../../scripts/filesystem.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const screens = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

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

function measureFirstScreen() {
  const heading = document.querySelector('.hero h1');
  const lineHeight = parseFloat(getComputedStyle(heading).lineHeight);
  const buttons = [...document.querySelectorAll('.hero .button')];
  return {
    headlineLines: Math.round(
      heading.getBoundingClientRect().height / lineHeight,
    ),
    buttonLabels: buttons.map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
    buttonTops: buttons.map((b) => Math.round(b.getBoundingClientRect().top)),
    buttonBottom: Math.max(
      ...buttons.map((b) => b.getBoundingClientRect().bottom),
    ),
    statusBottom: document
      .querySelector('.hero [data-status]')
      .getBoundingClientRect().bottom,
  };
}

for (const { width, height } of screens) {
  test(`home first screen at ${width}x${height}`, async () => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    try {
      await page.goto(`${server.origin}/`);
      const m = await page.evaluate(measureFirstScreen);
      assert.equal(m.headlineLines, 2, 'the headline takes two lines');
      assert.deepEqual(m.buttonLabels, [
        'Run it in your homelab',
        'Browse the code on GitHub',
      ]);
      assert.equal(new Set(m.buttonTops).size, 1, 'the buttons share a row');
      assert.ok(m.buttonBottom <= height, 'both buttons are above the fold');
      assert.ok(m.statusBottom <= height, 'the Today note is above the fold');
    } finally {
      await context.close();
    }
  });
}
