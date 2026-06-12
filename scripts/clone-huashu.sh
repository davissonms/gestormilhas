#!/usr/bin/env bash
# Idempotent clone of the Huashu Design reference repo.
# Per D-21: cloned as a read-only reference (gitignored). Tokens are extracted
# into packages/ui/src/tokens.ts; we never import this directory at build time.
#
# Pinned commit (recorded during plan 01-02): see SUMMARY for SHA.
set -euo pipefail

REPO_URL="https://github.com/alchaincyf/huashu-design.git"
TARGET="packages/ui/huashu-source"

if [ -d "$TARGET/.git" ]; then
  echo "[clone-huashu] $TARGET already cloned — skipping."
  exit 0
fi

mkdir -p "$(dirname "$TARGET")"
git clone --depth 1 "$REPO_URL" "$TARGET"
echo "[clone-huashu] Cloned $REPO_URL -> $TARGET"
echo "[clone-huashu] Pinned commit: $(git -C "$TARGET" rev-parse HEAD)"
