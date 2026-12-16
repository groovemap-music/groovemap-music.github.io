// Layout rules the browser smoke test enforces on every page at every width.
// Pure functions of measurements taken in a real browser, so the rules can be
// unit-tested without one.

// Sub-pixel rounding in a browser can report touching boxes as overlapping by
// a fraction of a pixel; anything larger is a real overlap.
const tolerancePx = 1;

export function overlapArea(a, b) {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > tolerancePx && height > tolerancePx ? width * height : 0;
}

// measurement: { scrollWidth, clientWidth, headerBoxes: [{ name, left, right,
// top, bottom }], overflowing: [description] } as taken by measureLayout.
export function layoutProblems(measurement) {
  const problems = [];
  const {
    clientWidth,
    headerBoxes,
    overflowing = [],
    scrollWidth,
  } = measurement;

  if (scrollWidth > clientWidth) {
    const culprits =
      overflowing.length > 0
        ? ` (past the edge: ${overflowing.join(', ')})`
        : '';
    problems.push(
      `page scrolls sideways: scrollWidth ${scrollWidth} > clientWidth ${clientWidth}${culprits}`,
    );
  }

  for (const box of headerBoxes) {
    if (box.right - box.left <= 0 || box.bottom - box.top <= 0) {
      problems.push(`header item ${box.name} has no visible box`);
    } else if (
      box.left < -tolerancePx ||
      box.right > clientWidth + tolerancePx
    ) {
      problems.push(
        `header item ${box.name} spans ${Math.round(box.left)}-${Math.round(box.right)} px, outside the ${clientWidth} px screen`,
      );
    }
  }

  for (let i = 0; i < headerBoxes.length; i += 1) {
    for (let j = i + 1; j < headerBoxes.length; j += 1) {
      const area = overlapArea(headerBoxes[i], headerBoxes[j]);
      if (area > 0) {
        problems.push(
          `header items ${headerBoxes[i].name} and ${headerBoxes[j].name} overlap by ${Math.round(area)} px²`,
        );
      }
    }
  }

  return problems;
}

// Runs inside the page (serialised by the browser driver), so it must not
// close over anything from this module.
export function measureLayout() {
  const root = document.documentElement;
  const clientWidth = root.clientWidth;
  const label = (element) => {
    const id = element.id ? `#${element.id}` : '';
    const classes = [...element.classList].map((name) => `.${name}`).join('');
    return `${element.localName}${id}${classes}`;
  };
  // A bare tag says little, so prefix the nearest ancestor with an id or class.
  const describe = (element) => {
    if (element.id || element.classList.length > 0) return label(element);
    const named = element.parentElement?.closest('[id], [class]');
    return named ? `${label(named)} ${element.localName}` : element.localName;
  };
  const box = (name, element) => {
    const rect = element.getBoundingClientRect();
    return {
      name,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
    };
  };

  const headerBoxes = [];
  const brand = document.querySelector('.site-header .brand-link');
  if (brand) headerBoxes.push(box('brand', brand));
  for (const link of document.querySelectorAll('.site-header .nav ul a')) {
    headerBoxes.push(box(`"${link.textContent.trim()}" link`, link));
  }
  const toggle = document.querySelector('.site-header .theme-toggle');
  if (toggle && !toggle.hidden) headerBoxes.push(box('theme button', toggle));

  // Leaf-most elements whose box ends past the screen edge, to name the cause.
  const overflowing = [];
  for (const element of document.body.querySelectorAll('*')) {
    // Shapes inside an icon are reported as the icon itself.
    if (element.ownerSVGElement) continue;
    const rect = element.getBoundingClientRect();
    if (rect.right <= clientWidth + 1 || rect.width === 0) continue;
    const hasOverflowingChild =
      element.localName !== 'svg' &&
      [...element.children].some(
        (child) => child.getBoundingClientRect().right > clientWidth + 1,
      );
    if (!hasOverflowingChild) overflowing.push(describe(element));
    if (overflowing.length >= 5) break;
  }

  return {
    clientWidth,
    headerBoxes,
    overflowing,
    scrollWidth: root.scrollWidth,
  };
}
