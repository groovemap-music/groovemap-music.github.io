import assert from 'node:assert/strict';
import test from 'node:test';

import { layoutProblems, overlapArea } from '../scripts/layout-checks.mjs';

const box = (name, left, right, top = 0, bottom = 40) => ({
  name,
  left,
  right,
  top,
  bottom,
});

const fitting = {
  clientWidth: 320,
  scrollWidth: 320,
  headerBoxes: [
    box('brand', 12, 200),
    box('theme button', 270, 308),
    box('"Home" link', 12, 60, 48, 80),
    box('"About" link', 64, 120, 48, 80),
  ],
};

test('a page that fits with separate header items has no problems', () => {
  assert.deepEqual(layoutProblems(fitting), []);
});

test('sideways scroll is a problem and names what sticks out', () => {
  assert.deepEqual(
    layoutProblems({
      ...fitting,
      scrollWidth: 378,
      overflowing: ['div.orbit.orbit-one'],
    }),
    [
      'page scrolls sideways: scrollWidth 378 > clientWidth 320 (past the edge: div.orbit.orbit-one)',
    ],
  );
});

test('overlapping header items are a problem; touching ones are not', () => {
  assert.equal(overlapArea(box('a', 0, 100), box('b', 100, 200)), 0);
  assert.equal(overlapArea(box('a', 0, 100.5), box('b', 100, 200)), 0);
  assert.equal(overlapArea(box('a', 0, 110), box('b', 100, 200)), 400);

  assert.deepEqual(
    layoutProblems({
      ...fitting,
      headerBoxes: [box('brand', 12, 200), box('"Home" link', 150, 210)],
    }),
    ['header items brand and "Home" link overlap by 2000 px²'],
  );
});

test('header items past the screen edge or with no box are problems', () => {
  assert.deepEqual(
    layoutProblems({
      ...fitting,
      headerBoxes: [
        box('"GitHub" link', 286, 332),
        box('theme button', -20, 10, 100, 140),
        box('brand', 0, 0),
      ],
    }),
    [
      'header item "GitHub" link spans 286-332 px, outside the 320 px screen',
      'header item theme button spans -20-10 px, outside the 320 px screen',
      'header item brand has no visible box',
    ],
  );
});
