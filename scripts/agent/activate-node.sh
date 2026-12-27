#!/usr/bin/env bash
# Put the Node.js 24 toolchain this project requires (package.json "engines") first on PATH.
# Source this file; do not execute it. Works with nvm, or with a host that already has Node 24.
# PATH is prepended instead of `nvm use` because Cursor's Cloud Agent image ships an older Node
# on PATH (via /exec-daemon) that would otherwise shadow nvm's.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  # --no-use: with no Node installed yet, loading nvm would otherwise fail under `set -e`.
  . "$NVM_DIR/nvm.sh" --no-use
  # Let the lookup below report a failed install even when the caller uses `set -e`.
  nvm which 24 >/dev/null 2>&1 || nvm install 24 >/dev/null || :
  node_bin="$(nvm which 24 2>/dev/null)" || node_bin=""
  if [ -z "$node_bin" ]; then
    echo "Node.js 24 is required and nvm could not provide it (tried \`nvm install 24\`)." >&2
    return 1 2>/dev/null || exit 1
  fi
  export PATH="$(dirname "$node_bin"):$PATH"
elif node --version 2>/dev/null | grep -q '^v24\.'; then
  :
else
  echo "Node.js 24 is required. Install nvm (https://github.com/nvm-sh/nvm) or Node 24." >&2
  return 1 2>/dev/null || exit 1
fi
