import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computedFor,
  mediaMatches,
  readSiteStylesheet,
} from './helpers/stylesheet.mjs';

const rules = await readSiteStylesheet();

const phoneWidths = [320, 360, 375, 390, 414, 430, 479];
const wideWidths = [481, 600, 780, 1024, 1440];

test('header items wrap instead of overlapping at every width', () => {
  for (const width of [...phoneWidths, ...wideWidths]) {
    assert.equal(
      computedFor(rules, '.nav', width).get('flex-wrap'),
      'wrap',
      `.nav must wrap at ${width}px so the theme button stays on screen`,
    );
    assert.equal(
      computedFor(rules, '.brand-link', width).get('flex'),
      'none',
      `the brand must not shrink under the menu at ${width}px`,
    );
    assert.equal(
      computedFor(rules, '.nav ul a', width).get('white-space'),
      'nowrap',
      `menu labels such as "Self-host" must stay on one line at ${width}px`,
    );
    assert.equal(
      computedFor(rules, '.nav ul', width).get('flex-wrap'),
      'wrap',
      `menu links must wrap rather than run off screen at ${width}px`,
    );
  }
});

test('phone header puts the menu on its own row below the brand and theme button', () => {
  for (const width of phoneWidths) {
    const menu = computedFor(rules, '.nav ul', width);
    const toggle = computedFor(rules, '.theme-toggle', width);
    assert.equal(
      menu.get('flex-basis'),
      '100%',
      `the menu must take a full row at ${width}px`,
    );
    assert.ok(
      Number(menu.get('order') ?? 0) > Number(toggle.get('order') ?? 0),
      `the theme button must stay on the brand row above the menu at ${width}px`,
    );
    assert.equal(
      menu.get('margin-left'),
      '0',
      `the menu row must start at the left edge at ${width}px`,
    );
  }
});

test('wider screens keep the single-row header', () => {
  for (const width of wideWidths) {
    const menu = computedFor(rules, '.nav ul', width);
    assert.notEqual(
      menu.get('flex-basis'),
      '100%',
      `the menu must share the brand row at ${width}px`,
    );
    assert.equal(menu.get('margin-left'), 'auto');
    assert.equal(
      computedFor(rules, '.theme-toggle', width).get('order'),
      undefined,
    );
  }
});

test('media query evaluation follows width limits', () => {
  assert.equal(mediaMatches('(max-width: 30rem)', 480), true);
  assert.equal(mediaMatches('(max-width: 30rem)', 481), false);
  assert.equal(mediaMatches('(max-width: 780px)', 780), true);
  assert.equal(
    mediaMatches('(min-width: 40em) and (max-width: 60em)', 800),
    true,
  );
  assert.equal(mediaMatches('(prefers-reduced-motion: reduce)', 320), false);
});
