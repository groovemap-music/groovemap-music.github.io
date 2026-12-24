// Opens every built page in headless Chrome at 320, 390 and 1440 px in both
// themes: the footer must show the credit line with its three links, and
// nothing in the footer may reach past the screen edge. Needs `just build`
// first; run with `just smoke`.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import { pathExists, repositoryRoot } from '../../scripts/filesystem.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';
import { creditLine } from '../../src/content/credits.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const colorSchemes = ['light', 'dark'];
const pages = ['/', '/about/', '/self-host/', '/404.html'];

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

// Runs in the page, so it closes over nothing.
function measureFooter() {
  const clientWidth = document.documentElement.clientWidth;
  const footer = document.querySelector('.site-footer');
  const credits = footer?.querySelector('[data-credits]');
  const rect = (element) => element.getBoundingClientRect();
  const outside = [...(footer?.querySelectorAll('*') ?? [])]
    .filter((element) => {
      const box = rect(element);
      return box.width > 0 && (box.left < -1 || box.right > clientWidth + 1);
    })
    .map((element) => element.outerHTML.slice(0, 60));
  return {
    clientWidth,
    footerScroll: footer ? footer.scrollWidth - footer.clientWidth : null,
    text: credits?.textContent.replace(/\s+/gu, ' ').trim() ?? null,
    visible: credits
      ? rect(credits).height > 0 && rect(credits).width > 0
      : false,
    links: [...(credits?.querySelectorAll('a') ?? [])].map(
      (a) => a.textContent,
    ),
    outside,
  };
}

for (const viewport of viewports) {
  for (const colorScheme of colorSchemes) {
    test(`footer credits fit at ${viewport.width}px, ${colorScheme}`, async () => {
      const context = await browser.newContext({
        colorScheme,
        deviceScaleFactor: 1,
        hasTouch: viewport.width < 768,
        isMobile: viewport.width < 768,
        viewport,
      });
      try {
        const page = await context.newPage();
        for (const pathname of pages) {
          await page.goto(`${server.origin}${pathname}`, { waitUntil: 'load' });
          await page.evaluate(() => document.fonts.ready);
          const footer = await page.evaluate(measureFooter);
          assert.equal(footer.text, creditLine, `${pathname} credit line`);
          assert.ok(footer.visible, `${pathname} shows the credit line`);
          assert.deepEqual(
            footer.links,
            ['Discogs', 'MusicBrainz', 'MIT License'],
            `${pathname} credit links`,
          );
          assert.equal(footer.footerScroll, 0, `${pathname} footer scrolls`);
          assert.deepEqual(footer.outside, [], `${pathname} footer overflows`);
        }
      } finally {
        await context.close();
      }
    });
  }
}
