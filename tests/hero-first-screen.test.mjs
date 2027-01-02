import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

import { loadFontAdvances, wrappedLineCount } from './helpers/font-metrics.mjs';
import { heroLayout } from './helpers/hero-layout.mjs';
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
// The headline is set in Jura 500 (h1 rule, font-weight 500).
const juraAdvance = await loadFontAdvances('jura-latin-500-normal.woff');

// Portrait and landscape phones, tablets and desktops, including both sides of
// the 780px single-column breakpoint.
const viewportWidths = [
  320, 360, 375, 390, 414, 430, 480, 568, 600, 667, 780, 781, 844, 900, 1024,
  1180, 1280, 1366, 1440, 1920, 2560,
];
const oneColumnWidths = viewportWidths.filter((width) => width <= 780);

const textOf = (html) =>
  html
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

// The hero headline and the element directly above it.
function heroHeading() {
  const match =
    /<(\w+)[^>]*>([\s\S]*?)<\/\1>\s*<h1 id="hero-heading">([\s\S]*?)<\/h1>/u.exec(
      homePage,
    );
  assert.ok(match, 'the hero headline must have a line directly above it');
  return { above: textOf(match[2]), headline: textOf(match[3]) };
}

// Resolves a length in px, rem, vw, or a clamp() / calc-style sum of them.
function resolveLength(value, viewportWidth) {
  const term = (part) => {
    const match = /^(-?[\d.]+)(px|rem|vw)$/u.exec(part.trim());
    assert.ok(match, `unsupported length: ${part}`);
    const number = Number(match[1]);
    if (match[2] === 'rem') return number * rootFontSizePx;
    if (match[2] === 'vw') return (number * viewportWidth) / 100;
    return number;
  };
  const sum = (expression) =>
    expression.split('+').reduce((total, part) => total + term(part), 0);
  const clamped = /^clamp\((.+),(.+),(.+)\)$/u.exec(value.trim());
  if (!clamped) return sum(value);
  const [min, preferred, max] = clamped.slice(1).map(sum);
  return Math.min(Math.max(min, preferred), max);
}

// The headline's declarations: the h1 rule, then the hero's own rule.
function headlineStyle(viewportWidth) {
  return new Map([
    ...computedFor(rules, 'h1', viewportWidth),
    ...computedFor(rules, '.hero h1', viewportWidth),
  ]);
}

// Lines the headline wraps to at a viewport width, from Jura's advance widths.
function headlineLines(viewportWidth, headline = heroHeading().headline) {
  const style = headlineStyle(viewportWidth);
  const fontSize = resolveLength(style.get('font-size'), viewportWidth);
  const letterSpacing = /^([\d.]+)em$/u.exec(style.get('letter-spacing'));
  assert.ok(letterSpacing, 'the headline letter-spacing must be in em');
  let width = heroLayout(viewportWidth).copyWidth;
  const maxWidth = style.get('max-width');
  if (maxWidth && maxWidth !== 'none') {
    const ch = /^([\d.]+)ch$/u.exec(maxWidth);
    assert.ok(ch, `the headline max-width must be in ch: ${maxWidth}`);
    width = Math.min(width, Number(ch[1]) * juraAdvance('0') * fontSize);
  }
  return wrappedLineCount(
    headline,
    juraAdvance,
    fontSize,
    Number(letterSpacing[1]),
    width,
  );
}

test('the line above the headline says GrooveMap is a music knowledge graph', () => {
  const { above, headline } = heroHeading();
  assert.match(
    `${above} ${headline}`,
    /\bmusic knowledge graph\b/iu,
    `the first screen must name the product type; it reads "${above}" / "${headline}"`,
  );
});

test('phones show the copy first and the art after it', () => {
  const copy = homePage.indexOf('class="hero-copy"');
  const art = homePage.indexOf('class="hero-art"');
  assert.ok(copy !== -1 && art !== -1);
  assert.ok(copy < art, 'the hero copy must come before the art in the page');
  for (const width of oneColumnWidths) {
    const artOrder = Number(
      computedFor(rules, '.hero-art', width).get('order') ?? 0,
    );
    const copyOrder = Number(
      computedFor(rules, '.hero-copy', width).get('order') ?? 0,
    );
    assert.ok(
      artOrder >= copyOrder,
      `the hero art must not move above the copy at ${width}px`,
    );
  }
});

test('phones shrink the hero art', () => {
  for (const width of oneColumnWidths) {
    const declared = computedFor(rules, '.hero-art', width).get('width');
    assert.ok(declared, `the hero art needs a width at ${width}px`);
    const minimum = /^min\((.+),(.+)\)$/u.exec(declared);
    const art = minimum
      ? Math.min(
          resolveLength(minimum[1], width),
          resolveLength(minimum[2], width),
        )
      : resolveLength(declared, width);
    assert.ok(
      art <= 16 * rootFontSizePx && art <= 0.66 * width,
      `the hero art is ${art}px wide at ${width}px; keep it to two thirds of a phone screen`,
    );
    assert.ok(
      Math.abs(art - heroLayout(width).art.width) < 0.5,
      `the layout model's art width must match the stylesheet at ${width}px`,
    );
  }
});

test('the headline runs two or three lines at every width', () => {
  for (const width of viewportWidths) {
    const lines = headlineLines(width);
    assert.ok(
      lines >= 2 && lines <= 3,
      `the headline wraps to ${lines} lines at ${width}px`,
    );
  }
});

test('the headline model reproduces the lines Chrome measured', () => {
  // Headless Chrome 159, 2026-12-16, Jura loaded: the headline's font size,
  // the width it wrapped in, and its line count.
  const headline = 'Find the stories between the releases.';
  const measured = [
    // Before this change: 13ch at clamp(3.25rem, 8vw, 6.7rem).
    { fontSize: 107.2, width: 599, lines: 5 }, // 1440x900
    { fontSize: 102.4, width: 605, lines: 5 }, // 1280x720
    { fontSize: 81.92, width: 535, lines: 4 }, // 1024x768
    { fontSize: 67.52, width: 437, lines: 4 }, // 844x390
    { fontSize: 52, width: 429, lines: 3 }, // 568x320, 13ch
    { fontSize: 52, width: 366, lines: 4 }, // 390x844
    { fontSize: 52, width: 336, lines: 4 }, // 360x640
    // After it.
    { fontSize: 72, width: 599, lines: 3 }, // 1440x900
    { fontSize: 67.2, width: 605, lines: 3 }, // 1280x720
    { fontSize: 49.76, width: 437, lines: 3 }, // 844x390
    { fontSize: 47.2, width: 640, lines: 2 }, // 780x1024, 18ch
    { fontSize: 38.72, width: 544, lines: 2 }, // 568x320, 18ch
    { fontSize: 36, width: 366, lines: 3 }, // 390x844
    { fontSize: 36, width: 296, lines: 3 }, // 320x568
  ];
  for (const { fontSize, width, lines } of measured) {
    const wrapWidth = Math.min(width, 18 * juraAdvance('0') * fontSize);
    assert.equal(
      wrappedLineCount(headline, juraAdvance, fontSize, 0.01, wrapWidth),
      lines,
      `${fontSize}px in ${width}px`,
    );
  }
  for (const [width, fontSize, copyWidth] of [
    [1440, 52, 599],
    [844, 34.92, 437],
    [390, 30.4, 366],
  ]) {
    assert.ok(
      Math.abs(
        resolveLength(headlineStyle(width).get('font-size'), width) - fontSize,
      ) < 0.01,
      `font size at ${width}px`,
    );
    assert.ok(
      Math.abs(heroLayout(width).copyWidth - copyWidth) < 1,
      `copy column at ${width}px`,
    );
  }
});

test('layout model matches the stylesheet', () => {
  assert.equal(
    computedFor(rules, '.hero-art', 780).get('width'),
    'min(16rem, 64vw)',
  );
  assert.equal(
    computedFor(rules, '.hero', 781).get('gap'),
    'clamp(2rem, 6vw, 6rem)',
  );
  assert.equal(
    computedFor(rules, '.hero', 781).get('grid-template-columns'),
    'minmax(0, 1.16fr) minmax(19rem, 0.84fr)',
  );
});
