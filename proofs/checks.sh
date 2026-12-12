#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
for file in *.mjs; do node --check "$file"; done
uvx --from ruff==0.14.8 ruff check test_decisions.py routing.py
python3 -m unittest -v test_decisions.py
npm audit --registry=https://registry.npmjs.org --audit-level=high
# Include tracked and new source files, excluding ignored downloads and disposable volumes.
repo=$(git rev-parse --show-toplevel)
scan=$(mktemp -d)
trap 'rm -rf -- "$scan"' EXIT
git -C "$repo" ls-files --cached --others --exclude-standard -z | tar -C "$repo" --null -T - -cf - | tar -C "$scan" -xf -
gitleaks dir --redact --no-banner "$scan"
