// Fetches every external link in the built site and fails on any that is
// broken. Network access is the point, so this runs weekly (and on demand)
// in the Links workflow, never in the credential-free `just check`.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { filesUnder, repositoryRoot } from './filesystem.mjs';
import {
  canonicalOrigin,
  externalReference,
  referencesFromHtml,
} from './site-validation.mjs';

const userAgent =
  'groovemap-link-check (+https://github.com/groovemap-music/groovemap-music.github.io)';

function documentUrlFor(outputRoot, htmlPath) {
  const relative = path
    .relative(outputRoot, htmlPath)
    .split(path.sep)
    .join('/');
  const pathname =
    relative === 'index.html'
      ? '/'
      : `/${relative.replace(/index\.html$/u, '')}`;
  return { page: pathname, url: new URL(pathname, canonicalOrigin).href };
}

// External URL -> the built pages that link to it, in a stable order.
export async function collectExternalLinks(outputRoot) {
  const links = new Map();
  const htmlFiles = (await filesUnder(outputRoot))
    .filter((file) => file.endsWith('.html'))
    .sort();
  for (const htmlPath of htmlFiles) {
    const { page, url } = documentUrlFor(outputRoot, htmlPath);
    for (const reference of referencesFromHtml(
      await readFile(htmlPath, 'utf8'),
    )) {
      const external = externalReference(reference, url);
      if (!external) continue;
      const pages = links.get(external.href) ?? new Set();
      pages.add(page);
      links.set(external.href, pages);
    }
  }
  return links;
}

const retryable = (status) => status === 429 || status >= 500;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url, method, timeoutMs) {
  const response = await fetch(url, {
    headers: { 'User-Agent': userAgent },
    method,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Only the status matters; release the connection.
  await response.body?.cancel();
  return response.status;
}

// HEAD first; many hosts refuse or mishandle HEAD, so any non-2xx answer is
// confirmed with GET before it counts. Rate limits, server errors and network
// failures get one more try after a pause.
export async function checkLink(
  url,
  { attempts = 2, retryDelayMs = 2000, timeoutMs = 15000 } = {},
) {
  let result;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      let status = await request(url, 'HEAD', timeoutMs);
      if (status < 200 || status >= 300) {
        status = await request(url, 'GET', timeoutMs);
      }
      result = { ok: status >= 200 && status < 300, status, url };
      if (result.ok || !retryable(status)) return result;
    } catch (error) {
      result = { error: error.cause?.message ?? error.message, ok: false, url };
    }
    if (attempt < attempts) await pause(retryDelayMs);
  }
  return result;
}

export async function checkExternalLinks(
  outputRoot,
  { concurrency = 4, ...options } = {},
) {
  const links = await collectExternalLinks(outputRoot);
  const queue = [...links.keys()];
  const results = [];
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length > 0) {
        const url = queue.shift();
        results.push({
          ...(await checkLink(url, options)),
          pages: [...links.get(url)],
        });
      }
    }),
  );
  results.sort((a, b) => a.url.localeCompare(b.url));
  return {
    checked: results.length,
    failures: results.filter((result) => !result.ok),
  };
}

export function describeFailure({ error, pages, status, url }) {
  return `${url} -> ${status ?? error} (linked from ${pages.join(', ')})`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { checked, failures } = await checkExternalLinks(
    path.join(repositoryRoot, 'dist'),
  );
  if (checked === 0) {
    console.error('No external links found: run `just build` first.');
    process.exit(1);
  }
  if (failures.length > 0) {
    console.error(
      `${failures.length} of ${checked} external links are broken:\n- ${failures
        .map(describeFailure)
        .join('\n- ')}`,
    );
    process.exit(1);
  }
  console.log(`All ${checked} external links answered with 2xx.`);
}
