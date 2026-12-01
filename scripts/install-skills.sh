#!/bin/sh
# Install the isodia-diagram and isodia-walkthrough agent skills into a skills directory.
# Usage: sh scripts/install-skills.sh [target]   (default: ~/.agents/skills). Idempotent.
set -eu

REPO_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
TARGET_DIR="${1:-$HOME/.agents/skills}"

mkdir -p "$TARGET_DIR"
for skill in isodia-diagram isodia-walkthrough; do
  rm -rf "${TARGET_DIR:?}/$skill"
  cp -R "$REPO_DIR/skills/$skill" "$TARGET_DIR/$skill"
  echo "Installed $TARGET_DIR/$skill"
done

if ! [ -d "$REPO_DIR/node_modules" ]; then
  echo "The skills run Isodia from this checkout. Install its dependencies with:"
  echo "  (cd \"$REPO_DIR\" && bun install --frozen-lockfile)"
fi
