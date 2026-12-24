set shell := ["bash", "-euo", "pipefail", "-c"]
npm := "scripts/npm.sh"

default:
    @just --list

# Install exactly the dependencies in package-lock.json.
setup:
    just hygiene --fetch
    {{npm}} ci

# Deterministic, credential-free pre-merge gate. Audit remains separate because
# it intentionally contacts the npm advisory service.
check: ci-check build license-check secret-scan install-check (hygiene "--base" "origin/main")

# Source and application checks used by the shared CI workflow before its
# dedicated coverage, policy, package, and built-artifact steps.
ci-check: format-check lint typecheck test automation-check

format-check:
    {{npm}} run format:check

lint:
    {{npm}} run lint

typecheck:
    {{npm}} run typecheck

test:
    {{npm}} test

coverage:
    mkdir -p coverage
    {{npm}} exec -- node --test --experimental-test-coverage --test-reporter=lcov --test-reporter-destination=coverage/lcov.info tests/*.test.mjs

build:
    {{npm}} run build

validate-site:
    {{npm}} run validate:site

# CI's required publication-hygiene step, at the revision this repository pins reusable-ci.yml to.
hygiene *args:
    #!/usr/bin/env bash
    set -euo pipefail
    set -- {{args}}
    pin="$(cat .github/workflows/*.yml | sed -nE 's#^[[:space:]]*(-[[:space:]]+)?uses:[[:space:]]*groovemap-music/automation/\.github/workflows/reusable-ci\.yml@([^[:space:]]+).*#\2#p' | sort -u)"
    if [[ ! "$pin" =~ ^[0-9a-f]{40}$ ]]; then
      echo "ERROR .github/workflows/*.yml must pin reusable-ci.yml to exactly one full commit SHA" >&2
      exit 2
    fi
    cache="$(git rev-parse --git-common-dir)/publication-hygiene"
    script="$cache/$pin.py"
    if [[ "${1:-}" == --fetch ]]; then
      # Bind the pin to the release tag its comment names before fetching anything.
      scripts/npm.sh exec -- node scripts/verify-automation-tag.mjs "$pin"
      if [[ ! -s "$script" ]]; then
        mkdir -p "$cache"
        work="$(mktemp -d "$cache/fetch.XXXXXX")"
        trap 'rm -rf "$work"' EXIT
        git init --quiet --bare "$work/source"
        git --git-dir="$work/source" fetch --quiet --depth=1 --no-tags https://github.com/groovemap-music/automation.git "$pin"
        git --git-dir="$work/source" show "$pin:scripts/publication-hygiene.py" > "$work/script.py"
        mv "$work/script.py" "$script"
      fi
      exit 0
    fi
    if [[ ! -s "$script" ]]; then
      echo "ERROR publication hygiene for $pin is not fetched; run: just hygiene --fetch" >&2
      exit 2
    fi
    exec python3 -I -B "$script" "$@"

# Open every built page in the installed headless Chrome at 320, 390 and
# 1440 px; fails on sideways scroll or an overlapping header. Needs build.
smoke:
    {{npm}} run test:smoke

automation-check:
    actionlint .github/workflows/*.yml
    {{npm}} exec -- node scripts/check-automation.mjs

license-check: build
    {{npm}} run licenses:check

secret-scan:
    gitleaks git --redact --no-banner
    gitleaks dir . --redact --no-banner

# Network access is intentional and separate from check. audit-ci runs from
# package-lock.json (devDependencies), never fetched ad hoc.
audit:
    #!/usr/bin/env bash
    set -euo pipefail
    report="$(mktemp)"
    trap 'rm -f "$report"' EXIT
    # npm audit exits non-zero when it finds advisories; audit-ci below decides pass/fail.
    {{npm}} audit --json > "$report" || true
    {{npm}} exec -- node scripts/check-audit-allowlist.mjs "$report"
    {{npm}} exec -- node scripts/run-audit-ci.mjs

# Fetch every external link in the built site. Network access is intentional
# and separate from check; the weekly Links workflow runs it. Needs build.
link-check:
    {{npm}} run links:check

# The site has no installable package. Validate the artifact produced by the
# preceding build/package capability without rebuilding it.
install-check: validate-site smoke

promote-brand:
    {{npm}} exec -- node scripts/promote-brand.mjs

# Regenerate the PNG social/touch previews from the promoted SVGs. Run after
# promote-brand; the manifest records source digests and tool versions.
render-previews:
    {{npm}} exec -- node scripts/render-previews.mjs

dev:
    {{npm}} run dev

preview:
    {{npm}} run preview
