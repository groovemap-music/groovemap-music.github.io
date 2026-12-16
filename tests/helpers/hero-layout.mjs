import { rootFontSizePx } from './stylesheet.mjs';

const rem = (value) => value * rootFontSizePx;
const clamp = (min, preferred, max) => Math.min(Math.max(min, preferred), max);

// The home hero's columns in viewport pixels, mirroring the layout rules that
// the "layout model matches the stylesheet" tests pin.
export function heroLayout(viewportWidth) {
  if (viewportWidth <= 780) {
    // One column: the copy fills the centred shell and the art, centred, follows it.
    const shell = Math.min(viewportWidth - rem(1.5), rem(40));
    const width = Math.min(rem(16), 0.64 * viewportWidth);
    return {
      copyWidth: shell,
      art: { left: (viewportWidth - width) / 2, width },
    };
  }
  const shell = Math.min(1120, viewportWidth - rem(2.5));
  const gap = clamp(rem(2), 0.06 * viewportWidth, rem(6));
  const free = shell - gap;
  // minmax(0, 1.16fr) minmax(19rem, 0.84fr): the art column takes its share
  // of the free space, or 19rem when its share is smaller.
  const width = Math.max(rem(19), (free * 0.84) / (1.16 + 0.84));
  const shellLeft = (viewportWidth - shell) / 2;
  return {
    copyWidth: free - width,
    art: { left: shellLeft + shell - width, width, shellLeft, shell },
  };
}
