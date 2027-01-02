import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  checkExternalLinks,
  checkLink,
  collectExternalLinks,
  describeFailure,
  refusesScripts,
} from '../scripts/check-external-links.mjs';
import {
  canonicalOrigin,
  externalReference,
  normalizeInternalReference,
} from '../scripts/site-validation.mjs';

// A stand-in for the outside web on a loopback port, so the checker is
// tested without touching the network.
async function fixtureWeb() {
  const hits = new Map();
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const hit = (hits.get(pathname) ?? 0) + 1;
    hits.set(pathname, hit);
    const reply = (status, headers = {}) => {
      response.writeHead(status, headers);
      response.end(request.method === 'HEAD' ? undefined : 'body');
    };
    switch (pathname) {
      case '/ok':
        return reply(200);
      case '/gone':
        return reply(404);
      case '/no-head':
        return reply(request.method === 'HEAD' ? 405 : 200);
      case '/moved':
        return reply(301, { Location: '/ok' });
      case '/flaky':
        return reply(hit === 1 ? 503 : 200);
      case '/down':
        return reply(503);
      case '/hang':
        return undefined; // never answers
      default:
        return reply(404);
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    hits,
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}

const fast = { retryDelayMs: 10, timeoutMs: 500 };

test('treats off-site http(s) links as external, which the internal check skips', () => {
  const github = 'https://github.com/groovemap-music/deployment#readme';
  // The internal validator ignores this link; before the external check
  // nothing verified it at all.
  assert.equal(normalizeInternalReference(github), null);
  assert.equal(
    externalReference(github)?.href,
    'https://github.com/groovemap-music/deployment',
  );
  assert.equal(
    externalReference('http://example.com/x')?.origin,
    'http://example.com',
  );

  for (const notExternal of [
    '/about/',
    '#main-content',
    `${canonicalOrigin}/brand/og-image.png`,
    'mailto:security@example.com',
    'tel:+15555550100',
    'data:image/png;base64,AAAA',
    '',
  ]) {
    assert.equal(externalReference(notExternal), null, notExternal);
  }
});

test('collects each external link once with every page that uses it', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'links-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  await mkdir(path.join(root, 'about'));
  await writeFile(
    path.join(root, 'index.html'),
    '<a href="https://github.com/groovemap-music">a</a><a href="/about/">b</a>',
  );
  await writeFile(
    path.join(root, 'about', 'index.html'),
    `<a href="https://github.com/groovemap-music">a</a>
     <img src="https://example.com/logo.svg" alt="">
     <link rel="canonical" href="${canonicalOrigin}/about/">`,
  );

  const links = await collectExternalLinks(root);
  assert.deepEqual(
    [...links].map(([url, pages]) => [url, [...pages]]),
    [
      ['https://github.com/groovemap-music', ['/about/', '/']],
      ['https://example.com/logo.svg', ['/about/']],
    ],
  );
});

test('accepts working links, following redirects and falling back from HEAD to GET', async (t) => {
  const web = await fixtureWeb();
  t.after(() => web.close());

  for (const route of ['/ok', '/moved', '/no-head']) {
    const result = await checkLink(`${web.origin}${route}`, fast);
    assert.equal(result.ok, true, `${route}: ${JSON.stringify(result)}`);
    assert.equal(result.status, 200);
  }
});

test('retries a temporary server error once before judging the link', async (t) => {
  const web = await fixtureWeb();
  t.after(() => web.close());

  assert.equal((await checkLink(`${web.origin}/flaky`, fast)).ok, true);
  const down = await checkLink(`${web.origin}/down`, fast);
  assert.deepEqual(
    { ok: down.ok, status: down.status },
    { ok: false, status: 503 },
  );
  // HEAD then GET on each of the two attempts.
  assert.equal(web.hits.get('/down'), 4);
});

test('reports broken and unreachable links with the pages that link them', async (t) => {
  const web = await fixtureWeb();
  const root = await mkdtemp(path.join(tmpdir(), 'links-'));
  t.after(async () => {
    await web.close();
    await rm(root, { force: true, recursive: true });
  });
  await writeFile(
    path.join(root, 'index.html'),
    ['/ok', '/gone', '/no-head', '/hang']
      .map((route) => `<a href="${web.origin}${route}">x</a>`)
      .join(''),
  );

  const { checked, failures } = await checkExternalLinks(root, fast);
  assert.equal(checked, 4);
  assert.deepEqual(
    failures.map((failure) => [failure.url, failure.status ?? 'error']),
    [
      [`${web.origin}/gone`, 404],
      [`${web.origin}/hang`, 'error'],
    ],
  );
  assert.equal(
    describeFailure(failures[0]),
    `${web.origin}/gone -> 404 (linked from /)`,
  );
});

test('settles a script-refusing host in a browser and keeps other 403s as failures', async (t) => {
  const web = await fixtureWeb();
  t.after(() => web.close());
  const root = await mkdtemp(path.join(tmpdir(), 'links-'));
  t.after(() => rm(root, { force: true, recursive: true }));
  const host = 'www.discogs.com';
  assert.ok(refusesScripts.has(host));
  // Stand-in for fetch: the listed host answers 403, as Discogs does.
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) =>
    new URL(url).hostname === host
      ? new Response('no', { status: 403 })
      : realFetch(url, init);
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  await writeFile(
    path.join(root, 'index.html'),
    `<a href="https://${host}/">x</a><a href="${web.origin}/gone">y</a>`,
  );

  const opened = [];
  const viaBrowser = await checkExternalLinks(root, {
    ...fast,
    openInBrowser: async (url) => (opened.push(url), 200),
  });
  assert.deepEqual(opened, [`https://${host}/`]);
  assert.deepEqual(
    viaBrowser.failures.map((failure) => failure.url),
    [`${web.origin}/gone`],
  );
  assert.equal(viaBrowser.unverified.length, 0);

  const refused = await checkExternalLinks(root, {
    ...fast,
    openInBrowser: async () => 403,
  });
  assert.deepEqual(
    refused.unverified.map((link) => link.url),
    [`https://${host}/`],
  );
  assert.equal(refused.failures.length, 1);

  // Chrome answering anything but 2xx or 403, or not at all, is a dead link.
  for (const answer of [404, 500, 0]) {
    const dead = await checkExternalLinks(root, {
      ...fast,
      openInBrowser: async () => answer,
    });
    assert.equal(dead.unverified.length, 0, `chrome ${answer}`);
    const failure = dead.failures.find((f) => f.url === `https://${host}/`);
    assert.ok(failure, `chrome ${answer} is a failure`);
    assert.equal(failure.browserStatus, answer);
    assert.match(
      describeFailure(failure),
      new RegExp(`in Chrome \\(${answer || 'no answer'}\\)`, 'u'),
    );
  }
});
