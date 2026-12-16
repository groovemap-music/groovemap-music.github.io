set shell := ["bash", "-euo", "pipefail", "-c"]
npm := "scripts/npm.sh"

default:
    @just --list

# Install exactly the dependencies in package-lock.json.
setup:
    {{npm}} ci

# Deterministic, credential-free pre-merge gate. Audit remains separate because
# it intentionally contacts the npm advisory service.
check: ci-check build license-check secret-scan install-check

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

# Network access is intentional and separate from check.
audit:
    # npm exec exports allowScripts as a CLI-only setting that npm audit rejects.
    # Clear it only for the audit child; package installation keeps its policy.
    {{npm}} exec --yes --package=audit-ci@7.1.0 -- env -u npm_config_allow_scripts audit-ci --config audit-ci.json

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
