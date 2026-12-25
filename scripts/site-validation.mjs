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

const securityMaxAgeMs = 366 * 24 * 60 * 60 * 1000;

// RFC 9116 checks for security.txt: Contact is a URI that is not a mailbox
// (the site names no mailbox; reports go through GitHub's private advisory
// form), Expires is a future date under a year out, and Canonical points at
// the file's own deployed URL.
export function securityTxtErrors(text, now = Date.now()) {
  const fields = new Map();
  for (const line of text.split('\n')) {
    const match = /^([A-Za-z-]+): (.+)$/u.exec(line.trim());
    if (match) {
      const values = fields.get(match[1]) ?? [];
      values.push(match[2]);
      fields.set(match[1], values);
    }
  }
  const errors = [];

  const contacts = fields.get('Contact') ?? [];
  if (contacts.length === 0) errors.push('has no Contact field');
  for (const contact of contacts) {
    let uri;
    try {
      uri = new URL(contact);
    } catch {
      errors.push(`Contact "${contact}" is not a URI`);
      continue;
    }
    if (uri.protocol === 'mailto:') {
      errors.push(
        `Contact "${contact}" is a mailbox; use the GitHub advisory form`,
      );
    } else if (uri.protocol !== 'https:') {
      errors.push(`Contact "${contact}" must be an https: URI`);
    }
  }

  const expires = fields.get('Expires') ?? [];
  if (expires.length !== 1) {
    errors.push('needs exactly one Expires field');
  } else {
    const time = Date.parse(expires[0]);
    if (
      !/^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/u.test(expires[0]) ||
      Number.isNaN(time)
    ) {
      errors.push(`Expires "${expires[0]}" is not an ISO 8601 date-time`);
    } else if (time <= now) {
      errors.push('Expires must be in the future');
    } else if (time - now > securityMaxAgeMs) {
      errors.push('Expires must be less than a year away');
    }
  }

  if (!(fields.get('Preferred-Languages') ?? []).includes('en')) {
    errors.push('Preferred-Languages must include en');
  }
  if (
    !(fields.get('Canonical') ?? []).includes(
      `${canonicalOrigin}/.well-known/security.txt`,
    )
  ) {
    errors.push('Canonical must be the deployed security.txt URL');
  }
  return errors;
}
