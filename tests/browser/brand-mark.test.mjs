// The light header mark ships as a full-bleed beige tile around a round record.
// The site clips it to the record's circle, so no square shows behind it. This
// samples pixels just outside the circle's corners in light theme and requires
// them to equal the header background. Needs `just build` first (`just smoke`).
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { launchChrome } from '../../scripts/browser.mjs';
import { pathExists, repositoryRoot } from '../../scripts/filesystem.mjs';
import { serveDirectory } from '../../scripts/static-server.mjs';

const outputRoot = path.join(repositoryRoot, 'dist');
const viewports = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const themes = ['light', 'dark'];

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

for (const viewport of viewports) {
  for (const theme of themes) {
    test(`no square behind the ${theme} header mark at ${viewport.width}px`, async () => {
      const context = await browser.newContext({
        deviceScaleFactor: 1,
        viewport,
      });
      try {
        await context.addInitScript(
          (value) => localStorage.setItem('theme', value),
          theme,
        );
        const page = await context.newPage();
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(`${server.origin}/`, { waitUntil: 'load' });
        await page.evaluate((value) => {
          document.documentElement.dataset.theme = value;
        }, theme);
        await page.evaluate(() => document.fonts.ready);
        const mark = page.locator(`.brand-link .mark-${theme}`);
        const box = await mark.boundingBox();
        assert.ok(box && box.width > 0, `the ${theme} mark is not visible`);
        // The disc is 46 * .8 + .6 * .8 = 37.28% of the tile; its corners are 100% - that.
        const side = box.width;
        const inset = 0.04 * side; // well outside the disc edge along the diagonal
        const points = [
          [box.x + inset, box.y + inset],
          [box.x + side - inset, box.y + inset],
          [box.x + inset, box.y + side - inset],
          [box.x + side - inset, box.y + side - inset],
        ];
        // Reference: header background just left of the mark, same row band.
        const reference = [box.x - 4, box.y + side / 2];
        const shot = await page.screenshot({ type: 'png' });
        const sample = await page.evaluate(
          async ({ data, pts, ref }) => {
            const image = new Image();
            image.src = `data:image/png;base64,${data}`;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);
            const read = ([x, y]) => [
              ...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data,
            ];
            return { corners: pts.map(read), header: read(ref) };
          },
          { data: shot.toString('base64'), pts: points, ref: reference },
        );
        // The header is translucent over a faint gradient, so allow rounding drift;
        // the old beige tile was 8 or more levels off in light theme.
        for (const corner of sample.corners) {
          const drift = Math.max(
            ...corner.map((value, index) =>
              Math.abs(value - sample.header[index]),
            ),
          );
          assert.ok(
            drift <= 2,
            `corner pixel ${corner} differs from header ${sample.header}`,
          );
        }
      } finally {
        await context.close();
      }
    });
  }
}
