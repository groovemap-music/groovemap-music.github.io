// Measures the phone menu links, the theme button and the footer links in
// headless Chrome at 320 and 390 px: every one must be at least 44x44 CSS px
// and its text at least 12 px. Needs `just build` first; run with `just smoke`.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import { pathExists, repositoryRoot } from '../../scripts/filesystem.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
];
const pages = ['/', '/about/', '/self-host/'];
const minTargetPx = 44;
const minFontPx = 12;
const selectors = {
  'menu link': '.site-header .nav ul a',
  'theme button': '.site-header .theme-toggle',
  'footer link': '.site-footer a',
};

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
function measureTargets(groups) {
  return Object.entries(groups).flatMap(([group, selector]) =>
    [...document.querySelectorAll(selector)]
      .filter((element) => !element.hidden)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          name: `${group} "${(element.textContent || element.getAttribute('aria-label') || '').trim()}"`,
          width: rect.width,
          height: rect.height,
          fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
        };
      }),
  );
}

for (const viewport of viewports) {
  for (const pathname of pages) {
    test(`tap targets and text on ${pathname} at ${viewport.width}px`, async () => {
      const context = await browser.newContext({
        deviceScaleFactor: 1,
        hasTouch: true,
        isMobile: true,
        viewport,
      });
      try {
        const page = await context.newPage();
        await page.goto(`${server.origin}${pathname}`, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const targets = await page.evaluate(measureTargets, selectors);
        assert.ok(
          targets.length >= 8,
          `expected the menu, theme and footer targets, found ${targets.map((t) => t.name)}`,
        );
        const overflow = await page.evaluate(() => ({
          page: document.documentElement.scrollWidth,
          screen: document.documentElement.clientWidth,
          nav: document.querySelector('.site-header .nav').scrollWidth,
          navBox: document.querySelector('.site-header .nav').clientWidth,
        }));
        assert.ok(
          overflow.page <= overflow.screen && overflow.nav <= overflow.navBox,
          `page or nav overflows sideways: ${JSON.stringify(overflow)}`,
        );
        const problems = targets.flatMap((t) => [
          ...(t.width < minTargetPx - 0.5 || t.height < minTargetPx - 0.5
            ? [
                `${t.name} is ${t.width.toFixed(1)}x${t.height.toFixed(1)} px, under ${minTargetPx}x${minTargetPx}`,
              ]
            : []),
          ...(t.fontSize < minFontPx
            ? [`${t.name} text is ${t.fontSize} px, under ${minFontPx}`]
            : []),
        ]);
        assert.deepEqual(problems, []);
      } finally {
        await context.close();
      }
    });
  }
}
