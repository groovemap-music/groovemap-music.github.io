// Opens every built page in headless Chrome at phone and desktop widths and
// fails when the page scrolls sideways or header items overlap or leave the
// screen. Needs `just build` first; run with `just smoke`.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import {
  filesUnder,
  pathExists,
  repositoryRoot,
} from '../../scripts/filesystem.mjs';
import { layoutProblems, measureLayout } from '../../scripts/layout-checks.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const viewports = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const colorSchemes = ['light', 'dark'];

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

async function pagePaths() {
  return (await filesUnder(outputRoot))
    .filter((file) => file.endsWith('.html'))
    .map((file) => {
      const relative = path
        .relative(outputRoot, file)
        .split(path.sep)
        .join('/');
      if (relative === 'index.html') return '/';
      return relative.endsWith('/index.html')
        ? `/${relative.slice(0, -'index.html'.length)}`
        : `/${relative}`;
    })
    .sort();
}

async function measure(viewport, colorScheme, load) {
  const context = await browser.newContext({
    colorScheme,
    deviceScaleFactor: 1,
    hasTouch: viewport.width < 768,
    isMobile: viewport.width < 768,
    viewport,
  });
  try {
    const page = await context.newPage();
    await load(page);
    await page.evaluate(() => document.fonts.ready);
    return await page.evaluate(measureLayout);
  } finally {
    await context.close();
  }
}

test('every built page fits the screen with a non-overlapping header', async (t) => {
  const paths = await pagePaths();
  assert.ok(paths.length >= 4, `expected the built pages, found ${paths}`);

  for (const viewport of viewports) {
    for (const colorScheme of colorSchemes) {
      for (const pathname of paths) {
        await t.test(
          `${pathname} at ${viewport.width}px, ${colorScheme}`,
          async () => {
            const measurement = await measure(
              viewport,
              colorScheme,
              async (page) => {
                const response = await page.goto(
                  `${server.origin}${pathname}`,
                  { waitUntil: 'load' },
                );
                assert.equal(
                  response.status(),
                  200,
                  `${pathname} must be served`,
                );
              },
            );
            assert.equal(measurement.clientWidth, viewport.width);
            assert.ok(
              measurement.headerBoxes.length >= 6,
              `the header must show the brand, four links and the theme button, found ${measurement.headerBoxes.map((box) => box.name)}`,
            );
            assert.deepEqual(layoutProblems(measurement), []);
          },
        );
      }
    }
  }
});

// Guards the guard: a page that is broken in both ways must be caught, so the
// smoke test cannot pass because the measurement silently found nothing.
test('the smoke test catches sideways scroll and header overlap in Chrome', async () => {
  const measurement = await measure(
    { width: 320, height: 568 },
    'light',
    (page) =>
      page.setContent(`<!doctype html>
        <meta name="viewport" content="width=device-width">
        <style>
          body { margin: 0; }
          .nav { display: flex; width: 320px; }
          .nav ul { display: flex; margin: 0 0 0 -60px; padding: 0; list-style: none; }
          .nav a { white-space: nowrap; padding: 0 8px; }
          .wide { width: 500px; height: 10px; }
        </style>
        <header class="site-header"><nav class="nav">
          <a class="brand-link" href="/">groovemap brand</a>
          <ul><li><a href="/a/">About</a></li><li><a href="/s/">Self-host</a></li></ul>
          <button class="theme-toggle" type="button">theme</button>
        </nav></header>
        <main><div class="wide"></div></main>`),
  );
  const problems = layoutProblems(measurement);
  assert.ok(
    problems.some((problem) => problem.startsWith('page scrolls sideways')),
    `sideways scroll not detected: ${problems}`,
  );
  assert.ok(
    problems.some((problem) => /overlap/u.test(problem)),
    `header overlap not detected: ${problems}`,
  );
  assert.ok(
    measurement.overflowing.includes('div.wide'),
    `the overflowing element must be named: ${measurement.overflowing}`,
  );
});
