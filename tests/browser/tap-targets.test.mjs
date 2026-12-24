// Measures the phone menu links, the theme button and the footer links in
// headless Chrome at 320 and 390 px: every one must be at least 44x44 CSS px
// and its text at least 12 px. Needs `just build` first; run with `just smoke`.
//
// Links inside running text are exempt, as WCAG 2.5.8's "Inline" exception
// allows: a link is exempt only inside a [data-inline-links] element, and that
// element must read as a sentence (text of its own, not just links).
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
const inlineLinks = '[data-inline-links]';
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
function measureTargets({ groups, inlineLinks }) {
  return Object.entries(groups).flatMap(([group, selector]) =>
    [...document.querySelectorAll(selector)]
      .filter((element) => !element.hidden && !element.closest(inlineLinks))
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
        const targets = await page.evaluate(measureTargets, {
          groups: selectors,
          inlineLinks,
        });
        assert.ok(
          targets.length >= 8,
          `expected the menu, theme and footer targets, found ${targets.map((t) => t.name)}`,
        );
        assert.equal(
          targets.filter((t) => t.name.startsWith('footer link')).length,
          3,
          'the three footer navigation links keep their tap targets',
        );
        const exempt = await page.evaluate(
          (selector) =>
            [...document.querySelectorAll(selector)].map((element) => {
              const own = [...element.childNodes]
                .filter((node) => node.nodeType === Node.TEXT_NODE)
                .map((node) => node.textContent)
                .join('')
                .replace(/[\s.,;:]+/gu, ' ')
                .trim();
              return { own, links: element.querySelectorAll('a').length };
            }),
          inlineLinks,
        );
        for (const { own, links } of exempt) {
          assert.ok(
            own.split(' ').length > links * 2,
            `${inlineLinks} must wrap running text, not a list of links: "${own}"`,
          );
        }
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
