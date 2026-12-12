#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm audit --registry=https://registry.npmjs.org --audit-level=high
if ! command -v gitleaks >/dev/null; then echo "Install gitleaks to finish secret scanning" >&2; exit 2; fi
for path in apps packages scripts infra tests docs .github; do
  gitleaks dir --redact --no-banner "$path"
done
