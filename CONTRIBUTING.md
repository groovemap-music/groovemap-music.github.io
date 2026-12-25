# Contributing

Thank you for improving the GrooveMap organization site. Contributions should be reviewable in public and limited to material that can safely remain in a public repository.

## Set up

1. Install [mise](https://mise.jdx.dev), then run `mise trust` once in your clone (mise will not read an untrusted `.mise.toml`) and `mise install` for the pinned Node, npm, and `just`.
2. Run `just setup` to install exactly what `package-lock.json` lists.
3. Run `just dev` and open the URL it prints.

Without mise, `npm ci && npm run dev` works when the Node on your `PATH` is exactly the version pinned in `.mise.toml`. `scripts/npm.sh`, which every `just` recipe uses, falls back to plain npm in that case and otherwise stops and names the version you need.

## Propose and verify a change

1. Open an issue before a material change to the page content, layout, or brand usage.
2. Work in a focused branch or fork and keep commits small enough to review.
3. Run `just check` before opening a pull request.
4. Describe the intent, visual impact, and validation in the pull request.

Files under `public/brand` are promoted from the [`groovemap-music/design`](https://github.com/groovemap-music/design) repository; change them there, not here (see the README).

## Browser tests

Layout checks drive headless Google Chrome through `playwright-core`. They use the Chrome installed on your machine. If it is somewhere else, or you want Chromium, set `CHROME_PATH` to that binary:

```sh
CHROME_PATH=/path/to/chrome just check
```

## Deployments

The site deploys only from validated `main` through the repository's Pages workflow. Forks and pull requests never deploy, and nothing here needs secrets. Do not add credentials, private paths, or personal identifiers to an issue, commit, test fixture, or pull request.

## Contribution rights

Unless separately agreed in writing, contributions are submitted under the repository's license and copyright remains with the contributor. Follow the design repository's trademark-use policy for GrooveMap names and logos.
