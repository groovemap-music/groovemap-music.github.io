import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);

// Browser default; the site's media queries in rem/em resolve against it.
export const rootFontSizePx = 16;

// Splits a flat stylesheet into rules, keeping each rule's enclosing @media
// condition. The site stylesheet nests at most one @media level.
export function parseRules(css, media = null) {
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

export function lengthPx(value) {
  const match = /^([\d.]+)(px|rem|em)$/u.exec(value.trim());
  assert.ok(match, `unsupported media query length: ${value}`);
  return Number(match[1]) * (match[2] === 'px' ? 1 : rootFontSizePx);
}

// Evaluates width-only media conditions; any other feature (colour scheme,
// motion) is treated as not matching so it cannot affect layout assertions.
export function mediaMatches(media, viewportWidth) {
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
export function computedFor(rules, selector, viewportWidth) {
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

// The site stylesheet, parsed into rules.
export async function readSiteStylesheet() {
  return parseRules(
    await readFile(
      path.join(repositoryRoot, 'src', 'styles', 'global.css'),
      'utf8',
    ),
  );
}
