import path from 'node:path';

import { creditLine, credits, dataSources } from '../src/content/credits.mjs';

export const canonicalOrigin = 'https://groovemap.music';

export function normalizeInternalReference(
  reference,
  documentUrl = `${canonicalOrigin}/`,
) {
  if (
    !reference ||
    reference.startsWith('mailto:') ||
    reference.startsWith('tel:') ||
    reference.startsWith('data:')
  ) {
    return null;
  }

  if (reference.startsWith('#')) {
    const url = new URL(documentUrl);
    url.hash = reference;
    return url;
  }

  const url = new URL(reference, documentUrl);
  if (url.origin !== canonicalOrigin) {
    return null;
  }

  return url;
}

// The counterpart of normalizeInternalReference: an http(s) link that leaves
// the site, which only a network check can verify.
export function externalReference(
  reference,
  documentUrl = `${canonicalOrigin}/`,
) {
  if (!reference) return null;
  let url;
  try {
    url = new URL(reference, documentUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.origin === canonicalOrigin) return null;
  url.hash = '';
  return url;
}

export function outputPathForUrl(outputRoot, url) {
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith('/')) {
    return path.join(outputRoot, pathname, 'index.html');
  }

  return path.join(outputRoot, pathname);
}

export function referencesFromHtml(html) {
  const references = [];
  const attributePattern = /\b(?:href|src)=(?:"([^"]+)"|'([^']+)')/gu;
  for (const match of html.matchAll(attributePattern)) {
    references.push(match[1] ?? match[2]);
  }
  return references;
}

// A letter must not touch an inline <code> element on either side: Astro drops
// the whitespace at a source line break, so `the<code>` renders as "thecode".
// Punctuation next to the element is fine ("</code>, then"), so only letters
// count. No allowlist: every such adjacency in the built site is a defect.
const letterTouchingCode = /\p{L}(?=<code(?:\s[^>]*)?>)|(?<=<\/code>)\p{L}/gu;

export function letterTouchingCodeErrors(html) {
  const errors = [];
  for (const match of html.matchAll(letterTouchingCode)) {
    const line = html.slice(0, match.index).split('\n').length;
    const start = Math.max(0, match.index - 20);
    const context = html.slice(start, match.index + 40).split('\n')[0];
    errors.push({ line, context: context.trim() });
  }
  return errors;
}

export function idsFromHtml(html) {
  const ids = new Set();
  const idPattern = /\bid=(?:"([^"]+)"|'([^']+)')/gu;
  for (const match of html.matchAll(idPattern)) {
    ids.add(match[1] ?? match[2]);
  }
  return ids;
}

export const promotedAssetRoot = 'public';

// The Pages artifact is the build output, so every promoted brand file has a
// second copy that actually ships. Map a contract destination onto it.
export function deployedAssetPath(outputRoot, destination) {
  return path.join(outputRoot, path.relative(promotedAssetRoot, destination));
}

// Every page's footer must credit the data sources by name and link, say that
// GrooveMap is not affiliated with them, and link the site's licence. Checks the
// footer only, so the same words elsewhere on a page cannot satisfy it.
export function footerCreditErrors(html) {
  const footer = /<footer\b[^>]*>([\s\S]*?)<\/footer>/u.exec(html)?.[1];
  if (footer === undefined) return ['has no <footer>'];
  const text = footer
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .replace(/ ([.,])/gu, '$1');
  const links = new Map();
  for (const match of footer.matchAll(
    /<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu,
  )) {
    links.set(match[1], match[2].replace(/<[^>]+>/gu, '').trim());
  }
  const errors = [];
  if (!text.includes(creditLine)) {
    errors.push(`footer does not read "${creditLine}"`);
  }
  for (const { name, href } of [
    ...dataSources,
    { name: credits.licenceName, href: credits.licenceHref },
  ]) {
    if (links.get(href) !== name) {
      errors.push(`footer has no "${name}" link to ${href}`);
    }
  }
  return errors;
}
