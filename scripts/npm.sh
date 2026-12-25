#!/usr/bin/env bash
# Run npm with the Node and npm versions pinned in .mise.toml.
#
# With mise installed, use the pinned toolchain. Without it, fall back to the
# npm already on PATH, but only when its Node is exactly the pinned version.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
config="${root}/.mise.toml"

pinned() {
  sed -n -E "s/^\"?$1\"?[[:space:]]*=[[:space:]]*\"([^\"]+)\".*/\\1/p" "${config}" | head -n 1
}

node_version="$(pinned node)"
npm_version="$(pinned 'npm:npm')"

if command -v mise >/dev/null 2>&1; then
  if ! mise_err="$(mise where "node@${node_version}" 2>&1 >/dev/null)"; then
    if [[ "${mise_err}" == *"not trusted"* ]]; then
      echo "scripts/npm.sh: mise does not trust .mise.toml yet. Run: mise trust" >&2
    else
      echo "scripts/npm.sh: ${mise_err}" >&2
      echo "scripts/npm.sh: if the tools are missing, run: mise install" >&2
    fi
    exit 1
  fi
  npm_tool_root="$(mise where "npm:npm@${npm_version}")"
  npm_cli="${npm_tool_root}/node_modules/.mise/npm@${npm_version}/node_modules/npm/bin/npm-cli.js"
  node_tool_root="$(mise where "node@${node_version}")"

  export PATH="${node_tool_root}/bin:${PATH}"

  exec node "${npm_cli}" "$@"
fi

# No mise: use plain Node and npm if Node matches the pin.
need="Node ${node_version} is required (pinned in .mise.toml). Either install mise (https://mise.jdx.dev) and run 'mise trust && mise install', or install Node ${node_version} yourself (for example from https://nodejs.org or with nvm) and put it on PATH."

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "scripts/npm.sh: mise, node or npm not found. ${need}" >&2
  exit 1
fi

have="$(node --version)"
if [[ "${have#v}" != "${node_version}" ]]; then
  echo "scripts/npm.sh: mise is not installed and Node ${have#v} is on PATH. ${need}" >&2
  exit 1
fi

exec npm "$@"
