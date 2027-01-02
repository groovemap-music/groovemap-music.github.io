# GrooveMap organization site

This is the static Astro source for [groovemap.music](https://groovemap.music), the
organization website for `groovemap-music`. It introduces GrooveMap's music knowledge
graph and links visitors to the project's public work.

This README is for contributors who want to run, change, or deploy the site. Visitors
can just open the site. The site is plain static pages: no server, no accounts, no
secrets.

## Quick start

You need [mise](https://mise.jdx.dev) to install the pinned Node, npm, and `just`
versions (`.mise.toml`).

```sh
mise trust   # once per clone: mise refuses to read an untrusted .mise.toml
mise install
just setup   # npm ci: install exactly what package-lock.json lists
just dev     # start the local dev server; open the URL it prints
just check   # run every check before you open a pull request
```

`mise trust` is a separate step because mise will not run the tools a config file names
until you have said you trust that file. Without mise, `npm ci && npm run dev` also works
when the Node on your `PATH` is exactly the version pinned in `.mise.toml`; the `just`
recipes fall back to it and stop with a message if the version differs. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the rest of the setup.

The package lock is authoritative. `just setup` uses `npm ci`; do not replace it with an
unlocked install in CI.

## Architecture boundary

Astro prerenders every route to static HTML. There is no server adapter, client-side
application runtime, secret, authentication flow, analytics collector, or environment-
dependent content. The canonical URL is `https://groovemap.music`; this organization
site is served from `/`, so `astro.config.mjs` intentionally has no `base` property.

Canonical editable design tokens and templates live in the public
[`groovemap-music/design`](https://github.com/groovemap-music/design) repository. Files
under `public/brand` are byte-identical deterministic render outputs promoted from the
full design commit recorded in [`public/brand/provenance.json`](public/brand/provenance.json).
That file also records each source path and SHA-256 digest. Set
`GROOVEMAP_DESIGN_REPO` to a clean checkout at
`41be7cbe738f40df0c75ad7065475e91d6cc2aa4` before running `just promote-brand`; the
promotion command refuses any other revision. Use of the GrooveMap name and logos is
governed separately by the design repository's
[trademark-use policy](https://github.com/groovemap-music/design/blob/main/TRADEMARKS.md).

## Validation and build

```sh
just check
just test
just build
just preview
```

`just check` runs formatting, Astro-aware lint and type checks, unit and automation
contract tests, one production build, generated HTML/accessibility/link/asset/metadata validation,
a browser smoke test, locked-dependency license policy, and repository/history secret scans.
`just install-check` validates an existing build without rebuilding it. `just audit` is
separate because it intentionally contacts an advisory service.

The browser smoke test (`just smoke`, part of `just install-check`) opens every built page
in headless Google Chrome at 320, 390 and 1440 px, in light and dark, and fails when a page
scrolls sideways (`scrollWidth > clientWidth`) or header items overlap or leave the screen.
It drives the Chrome installed on the machine through the pinned `playwright-core` package,
which downloads no browsers; do not run `playwright install`. GitHub's Ubuntu runners include
Chrome. Elsewhere, install Chrome or set `CHROME_PATH` to a Chrome or Chromium binary. A
missing browser fails the check; it never skips.

External links are checked by `just link-check` after a build. It contacts every linked
site, so it is not part of `just check`; the [Links workflow](.github/workflows/links.yml)
runs it every Monday and on demand, and fails on any link that does not answer 2xx.
Discogs turns scripts away with a 403 while people can open it, so a 403 from a host in
`refusesScripts` is settled by opening the page in Chrome. If Chrome is refused too, the
link is listed apart as not proven, not as broken.

The self-host page's sizing and architecture requirements are pinned by
`tests/self-host-requirements.test.mjs` to the figures in the deployment repository's
homelab guide, which `just deploy` enforces. To check those figures against the guide
itself, set `GROOVEMAP_DEPLOYMENT_REPO` to a checkout of
[`groovemap-music/deployment`](https://github.com/groovemap-music/deployment) and run
`just test`; without it that comparison is skipped and the gate stays offline. The weekly
Links workflow does this itself: it checks out the deployment repository and runs
`npm test` against it.

The generated site is written to ignored `dist/`. Local preview is a static-file check;
it does not emulate GitHub Pages configuration or DNS.

## Deployment

The official [Astro/Pages workflow](.github/workflows/pages.yml) deploys validated `main`
builds through GitHub Actions: the job that builds `dist/` runs `npm run validate:site` on it, on
the same pinned runner image as the validation gate, and uploads exactly that directory for deploy. CI and the Pages validation gate both pin the public
[`groovemap-music/automation`](https://github.com/groovemap-music/automation) reusable workflow
by a full reviewed commit.
Ordinary and Dependabot-authored pull requests use the same required CI job graph with no
actor-specific skips. The caller-owned `Automation pin` job in CI runs
`scripts/verify-automation-tag.mjs` on every automation pin, outside the reusable workflow
(whose pinned code would otherwise decide whether the check runs). It must be a required
check in the repository ruleset; that setting is changed by the operator, not by this
repository. `just hygiene --fetch` runs the same check before fetching automation code.
Pages uses only fully pinned Actions, the `github-pages`
environment, deployment concurrency, and job-scoped minimum permissions (`contents:
read` for validation/build; `pages: write` and `id-token: write` for deployment).

`public/CNAME` documents the custom domain and follows Astro's deployment guidance. Pages
and DNS are managed in private infrastructure repos; changing `public/CNAME` alone changes
neither. The site is live at <https://groovemap.music>.

## Versioning, release, and license

This website is an unversioned deployment unit. It does not publish a package or other
meaningful versioned artifact, so Commitizen bump and release recipes are intentionally
absent. A Pages deployment is not a product release.

The first-party source is licensed under the [MIT License](LICENSE). Promoted brand SVGs are text-free (the wordmark is outlined) and embed no font software;
their bytes and source provenance are verified against the pinned public design revision
during `just check`. The site UI sets the lowercase `groovemap` wordmark in Jura (SIL OFL
1.1), self-hosted from the pinned `@fontsource/jura` package; the font license is recorded in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

`public/brand/og-image.png` and `public/brand/apple-touch-icon.png` are derived from the
promoted SVGs by `just render-previews` (pinned `sharp`), because several social platforms do
not render SVG images. `public/brand/previews.json` records each source digest and the tool
versions; `just check` fails if a source SVG changes without regenerating the previews.

See the [documentation index](docs/README.md) for the GitHub Pages runbook.
