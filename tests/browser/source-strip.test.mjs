// Checks the home page source strip in headless Chrome at 320, 390, 1440 and
// 2560 px in both themes: "Discogs + MusicBrainz" never splits across lines,
// nothing overflows sideways, and the stages keep their reading order.
// Needs `just build` first; run with `just smoke`.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import { pathExists, repositoryRoot } from '../../scripts/filesystem.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const widths = [320, 390, 1440, 2560];
const schemes = ['light', 'dark'];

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

function measureStrip() {
  const tops = (selector) =>
    [...document.querySelectorAll(selector)].map((e) =>
      Math.round(e.getBoundingClientRect().top),
    );
  return {
    sourceTops: tops('.signal-sources > span'),
    sourcesHeight: document
      .querySelector('.signal-sources')
      .getBoundingClientRect().height,
    lineHeights: [...document.querySelectorAll('.signal-line > span')].map(
      (e) => e.getBoundingClientRect().height,
    ),
    order: [...document.querySelectorAll('.signal-line > span')].map((e) =>
      e.textContent.replace(/\s+/g, ' ').trim(),
    ),
    pageWidth: document.documentElement.scrollWidth,
    screenWidth: document.documentElement.clientWidth,
  };
}

for (const width of widths) {
  for (const colorScheme of schemes) {
    test(`source strip holds together at ${width}px, ${colorScheme}`, async () => {
      const context = await browser.newContext({
        colorScheme,
        viewport: { width, height: 900 },
      });
      try {
        const page = await context.newPage();
        await page.goto(`${server.origin}/`, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const strip = await page.evaluate(measureStrip);
        assert.equal(
          new Set(strip.sourceTops).size,
          1,
          `Discogs, + and MusicBrainz share a line: ${JSON.stringify(strip.sourceTops)}`,
        );
        assert.deepEqual(strip.order, [
          'Discogs+MusicBrainz',
          '→',
          'Knowledge graph',
          '→',
          'Discovery',
        ]);
        assert.ok(
          strip.pageWidth <= strip.screenWidth,
          `page overflows sideways: ${JSON.stringify(strip)}`,
        );
      } finally {
        await context.close();
      }
    });
  }
}
