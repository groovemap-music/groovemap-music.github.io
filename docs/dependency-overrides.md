# Dependency overrides

`package.json` pins transitive packages with npm `overrides`. Each entry needs a reason and a
removal condition here.

## `css-select` 7.0.0 (added for gm-site-edh)

- **Why:** `astro > svgo@4.1.0 > css-select@6 > domutils@3.2.2`. domutils <= 4.0.2 has two
  high advisories (GHSA-42h4-gpjh-8xhf, GHSA-67qx-9g9r-35qr), fixed in 4.1.0, and CI's
  `just audit` fails on them. svgo 4.1.0 still asks for `css-select ^6`, which needs domutils
  `^3`, so only an override reaches a patched domutils. css-select 7 depends on `domutils ^4.0.2`
  (locked at 4.1.2).
- **Effect:** css-select 7 also moves its own subtree (domhandler 6, dom-serializer 3,
  domelementtype 3, entities 9, nth-check 3, boolbase 2). All are build-time only (svgo).
- **Verified:** the built `dist/` is byte-identical to a build from the pre-override tree, and
  svgo output (default preset, multipass) for the six repo SVGs plus a stylesheet/selector test
  SVG is byte-identical between the two trees.
- **Drop when:** svgo depends on `css-select >=7` (check `npm ls css-select` after upgrading
  astro/svgo). Then remove the override and the `css-select` entry above.

## `css-what` 8.1.0

Pins a patched css-what (commit acdc9cb). Drop when every dependent requires a patched range.
