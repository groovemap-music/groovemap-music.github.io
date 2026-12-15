import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

// Browser default; the site's media queries in rem/em resolve against it.
const rootFontSizePx = 16;

// Splits a flat stylesheet into rules, keeping each rule's enclosing @media
// condition. The site stylesheet nests at most one @media level.
function parseRules(css, media = null) {
  const rules = [];
  const source = css.replace(/\/\*[\s\S]*?\*\//gu, '');
  let index = 0;
  while (index < source.length) {
    const open = source.indexOf('{', index);
    if (open === -1) break;
    let prelude = source.slice(index, open).trim();
    // Drop statements such as @import that precede the block.
    prelude = prelude.slice(prelude.lastIndexOf(';') + 1).trim();
    let depth = 1;
    let close = open + 1;
    while (depth > 0 && close < source.length) {
      if (source[close] === '{') depth += 1;
      if (source[close] === '}') depth -= 1;
      close += 1;
    }
    const body = source.slice(open + 1, close - 1);
    if (prelude.startsWith('@media')) {
      rules.push(...parseRules(body, prelude.slice('@media'.length).trim()));
    } else if (!prelude.startsWith('@')) {
      const declarations = new Map();
      for (const declaration of body.split(';')) {
        const colon = declaration.indexOf(':');
        if (colon === -1) continue;
        declarations.set(
          declaration.slice(0, colon).trim(),
          declaration
            .slice(colon + 1)
            .trim()
            .replace(/\s+/gu, ' '),
        );
      }
      rules.push({
        media,
        selectors: prelude
          .split(',')
          .map((s) => s.trim().replace(/\s+/gu, ' ')),
        declarations,
      });
    }
    index = close;
  }
  return rules;
}

function lengthPx(value) {
  const match = /^([\d.]+)(px|rem|em)$/u.exec(value.trim());
  assert.ok(match, `unsupported media query length: ${value}`);
  return Number(match[1]) * (match[2] === 'px' ? 1 : rootFontSizePx);
}

// Evaluates width-only media conditions; any other feature (colour scheme,
// motion) is treated as not matching so it cannot affect layout assertions.
function mediaMatches(media, viewportWidth) {
  if (media === null) return true;
  return media.split(/\s+and\s+/u).every((condition) => {
    const match = /^\((min|max)-width:\s*([^)]+)\)$/u.exec(condition.trim());
    if (!match) return false;
    const limit = lengthPx(match[2]);
    return match[1] === 'max' ? viewportWidth <= limit : viewportWidth >= limit;
  });
}

// Declarations that apply to an exact selector at a viewport width, in
// source order (later rules win, as for equal specificity).
function computedFor(rules, selector, viewportWidth) {
  const computed = new Map();
  for (const rule of rules) {
    if (
      rule.selectors.includes(selector) &&
      mediaMatches(rule.media, viewportWidth)
    ) {
      for (const [property, value] of rule.declarations) {
        computed.set(property, value);
      }
    }
  }
  return computed;
}

const stylesheet = await readFile(
  path.join(repositoryRoot, 'src', 'styles', 'global.css'),
  'utf8',
);
const rules = parseRules(stylesheet);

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
