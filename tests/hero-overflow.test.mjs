import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

import {
  computedFor,
  readSiteStylesheet,
  repositoryRoot,
  rootFontSizePx,
} from './helpers/stylesheet.mjs';

const rules = await readSiteStylesheet();
const homePage = await readFile(
  path.join(repositoryRoot, 'src', 'pages', 'index.astro'),
  'utf8',
);

// Portrait and landscape phones, tablets and desktops, including both sides of
// the 780px single-column breakpoint.
const viewportWidths = [
  320, 360, 375, 390, 414, 430, 480, 600, 780, 781, 844, 900, 1024, 1180, 1280,
  1440, 1920,
];

const rem = (value) => value * rootFontSizePx;
const clamp = (min, preferred, max) => Math.min(Math.max(min, preferred), max);

// The hero art box in viewport pixels, mirroring the layout rules that the
// "layout model matches the stylesheet" test pins.
function heroArtBox(viewportWidth) {
  if (viewportWidth <= 780) {
    // One column; the art is centred in the centred shell.
    const width = Math.min(rem(25), 0.92 * viewportWidth);
    return { left: (viewportWidth - width) / 2, width };
  }
  const shell = Math.min(1120, viewportWidth - rem(2.5));
  const gap = clamp(rem(2), 0.06 * viewportWidth, rem(6));
  const free = shell - gap;
  // minmax(0, 1.16fr) minmax(19rem, 0.84fr): the art column takes its share
  // of the free space, or 19rem when its share is smaller.
  const width = Math.max(rem(19), (free * 0.84) / (1.16 + 0.84));
  const shellLeft = (viewportWidth - shell) / 2;
  return { left: shellLeft + shell - width, width, shellLeft, shell };
}

function insetPercentages(value) {
  const parts = value.split(' ').map((part) => {
    const match = /^(-?[\d.]+)%$/u.exec(part);
    assert.ok(match, `orbit inset must be in percentages: ${value}`);
    return Number(match[1]) / 100;
  });
  const [top, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}

function rotationRadians(value) {
  const match = /^rotate\((-?[\d.]+)deg\)$/u.exec(value);
  assert.ok(match, `orbit transform must be a single rotate(): ${value}`);
  return (Number(match[1]) * Math.PI) / 180;
}

// The horizontal extent, in viewport pixels, of an orbit's rotated border box:
// the box scrollable overflow is computed from.
function orbitExtent(orbitClass, viewportWidth) {
  const declarations = new Map([
    ...computedFor(rules, '.orbit', viewportWidth),
    ...computedFor(rules, `.${orbitClass}`, viewportWidth),
  ]);
  const inset = insetPercentages(declarations.get('inset'));
  const angle = rotationRadians(declarations.get('transform'));
  const art = heroArtBox(viewportWidth);
  const width = (1 - inset.left - inset.right) * art.width;
  const height = (1 - inset.top - inset.bottom) * art.width;
  const centre =
    art.left + (inset.left + (1 - inset.left - inset.right) / 2) * art.width;
  const half =
    (width * Math.abs(Math.cos(angle)) + height * Math.abs(Math.sin(angle))) /
    2;
  return { left: centre - half, right: centre + half };
}

function decorationExtent(viewportWidth) {
  const extents = ['orbit-one', 'orbit-two'].map((orbit) =>
    orbitExtent(orbit, viewportWidth),
  );
  return {
    left: Math.min(...extents.map((extent) => extent.left)),
    right: Math.max(...extents.map((extent) => extent.right)),
  };
}

const passesScreenEdge = (width) => {
  const extent = decorationExtent(width);
  return extent.left < 0 || extent.right > width;
};

// The element that directly wraps the hero section on the home page.
function heroWrapperClasses() {
  const match =
    /<(\w+)\s+class="([^"]*)"[^>]*>\s*<section\s+class="hero shell"/u.exec(
      homePage,
    );
  assert.ok(
    match,
    'the hero section must sit directly inside a classed wrapper',
  );
  return match[2].split(/\s+/u);
}

test('layout model matches the stylesheet', () => {
  assert.equal(
    computedFor(rules, ':root', 1024).get('--shell'),
    'min(1120px, calc(100vw - 2.5rem))',
  );
  assert.equal(
    computedFor(rules, ':root', 780).get('--shell'),
    'min(100% - 1.5rem, 40rem)',
  );
  assert.equal(
    computedFor(rules, '.hero', 781).get('grid-template-columns'),
    'minmax(0, 1.16fr) minmax(19rem, 0.84fr)',
  );
  assert.equal(
    computedFor(rules, '.hero', 781).get('gap'),
    'clamp(2rem, 6vw, 6rem)',
  );
  assert.equal(
    computedFor(rules, '.hero', 780).get('grid-template-columns'),
    '1fr',
  );
  assert.equal(
    computedFor(rules, '.hero-art', 780).get('width'),
    'min(25rem, 92vw)',
  );
  assert.equal(computedFor(rules, '.hero-art', 781).get('width'), undefined);
});

test('the model reproduces the orbit boxes Chrome measured', () => {
  // Headless Chrome, 2026-12-15: div.orbit-two spans x -30 to 420 in a 390px
  // viewport and reaches 864 at 844x390, 1053 at 1024x768 and 1206 at 1180.
  const at390 = orbitExtent('orbit-two', 390);
  assert.ok(Math.abs(at390.left + 30) < 1, `left edge ${at390.left}`);
  assert.ok(Math.abs(at390.right - 420) < 1, `right edge ${at390.right}`);
  for (const [width, right] of [
    [844, 864],
    [1024, 1053],
    [1180, 1206],
  ]) {
    const measured = orbitExtent('orbit-two', width).right;
    assert.ok(
      Math.abs(measured - right) < 1,
      `${width}px: right edge ${measured}`,
    );
  }
  assert.equal(passesScreenEdge(1280), false);
  assert.equal(passesScreenEdge(1440), false);
});

test('a full-width band around the hero clips the art at the screen edge', () => {
  const overflowingWidths = viewportWidths.filter(passesScreenEdge);
  assert.ok(
    overflowingWidths.length > 0,
    'the orbits reach past the screen edge at some widths, so they need a clip',
  );
  const wrapper = heroWrapperClasses();
  assert.ok(
    !wrapper.includes('shell'),
    'the clipping band must span the page, not the content column',
  );
  for (const width of overflowingWidths) {
    const clipped = wrapper.some(
      (name) =>
        computedFor(rules, `.${name}`, width).get('overflow-x') === 'clip',
    );
    assert.ok(
      clipped,
      `the hero orbits reach past the screen edge at ${width}px, so the page would scroll sideways`,
    );
    for (const name of wrapper) {
      const band = computedFor(rules, `.${name}`, width);
      for (const property of [
        'width',
        'max-width',
        'margin',
        'margin-inline',
        'padding',
        'padding-inline',
        'overflow',
        'overflow-y',
      ]) {
        assert.equal(
          band.get(property),
          undefined,
          `.${name} must stay full width and keep the orbits' vertical bleed (${property}) at ${width}px`,
        );
      }
    }
  }
});

test('wide screens keep the orbits that bleed past the hero into the margin', () => {
  const extent = decorationExtent(1440);
  const art = heroArtBox(1440);
  assert.ok(
    extent.right > art.shellLeft + art.shell,
    'at 1440px the orbits extend past the hero box',
  );
  assert.ok(extent.right <= 1440, 'and stay on screen');
  // So clipping at the hero or the art would cut visible decoration.
  for (const width of viewportWidths) {
    for (const selector of [
      '.hero',
      '.hero-art',
      '.shell',
      '.orbit',
      '.orbit-two',
    ]) {
      const declarations = computedFor(rules, selector, width);
      for (const property of ['overflow', 'overflow-x']) {
        assert.ok(
          !['clip', 'hidden', 'auto', 'scroll'].includes(
            declarations.get(property),
          ),
          `${selector} must not clip the orbits at ${width}px`,
        );
      }
    }
  }
});
