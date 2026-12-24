import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

import { repositoryRoot } from './helpers/stylesheet.mjs';

const css = (
  await readFile(path.join(repositoryRoot, 'src/styles/global.css'), 'utf8')
).replace(/\/\*[\s\S]*?\*\//gu, '');

// A custom property is never invalid at parse time, so a browser without
// light-dark() would keep an unusable value and the color would vanish. Each
// pair therefore needs an earlier plain declaration, and must sit in @supports.
test('every light-dark() custom property has an earlier plain fallback', () => {
  const pairs = [...css.matchAll(/(--[\w-]+)\s*:\s*light-dark\(/gu)];
  assert.ok(pairs.length > 0, 'expected light-dark() custom properties');
  for (const match of pairs) {
    const before = css.slice(0, match.index);
    const plain = new RegExp(
      `(?:^|[;{\\s])${match[1]}\\s*:\\s*(?!light-dark\\()[^;]+;`,
      'u',
    );
    assert.match(
      before,
      plain,
      `${match[1]} needs a plain value declared before its light-dark() pair`,
    );
    const supports = before.lastIndexOf('@supports');
    assert.ok(
      supports !== -1 &&
        before.slice(supports).split('{').length >
          before.slice(supports).split('}').length,
      `${match[1]} light-dark() must be inside an @supports (color: light-dark(...)) block`,
    );
  }
});
