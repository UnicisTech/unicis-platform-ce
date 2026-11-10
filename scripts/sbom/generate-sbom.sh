#!/usr/bin/env bash
#
# Generates the project SBOMs with Syft and keeps them at the repository root:
#   sbom-cyclonedx.xml   (CycloneDX XML)
#   sbom-spdx.json       (SPDX JSON)
#
# Syft writes a new serial number, timestamp and SPDX namespace on every run,
# so the committed files are only replaced when the package content changed.
# This keeps the files stable and avoids an endless "update SBOM" commit loop.
#
# Usage:
#   scripts/sbom/generate-sbom.sh          # update the files if packages changed
#   scripts/sbom/generate-sbom.sh --check  # exit 1 if they are out of date
#
# Requires: syft (https://github.com/anchore/syft) and python3.
# Packages are read from the lock files, not from node_modules, so the result
# is the same on a developer machine and in CI.

set -euo pipefail

MODE="write"
[[ "${1:-}" == "--check" ]] && MODE="check"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

for tool in syft python3; do
  command -v "$tool" >/dev/null 2>&1 || {
    echo "Error: $tool is not installed." >&2
    exit 2
  }
done

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

syft dir:. \
  --exclude './node_modules/**' \
  --exclude '**/node_modules/**' \
  --exclude './.next/**' \
  --exclude './.git/**' \
  --exclude './scripts/demo-recording/recordings/**' \
  -o "cyclonedx-xml=$TMP/sbom-cyclonedx.xml" \
  -o "spdx-json=$TMP/sbom-spdx.json" \
  -q

# Print a file without the values that change on every run.
normalise() {
  python3 - "$1" <<'PY'
import json, re, sys
path = sys.argv[1]
raw = open(path, encoding="utf-8").read()
if path.endswith(".json"):
    doc = json.loads(raw)
    doc.get("creationInfo", {}).pop("created", None)
    doc.pop("documentNamespace", None)
    print(json.dumps(doc, sort_keys=True))
else:
    raw = re.sub(r' serialNumber="[^"]*"', "", raw)
    raw = re.sub(r"<timestamp>[^<]*</timestamp>", "", raw)
    print(raw)
PY
}

changed=0
for file in sbom-cyclonedx.xml sbom-spdx.json; do
  if [[ -f "$file" ]] && [[ "$(normalise "$file")" == "$(normalise "$TMP/$file")" ]]; then
    echo "$file is up to date."
    continue
  fi
  changed=1
  if [[ "$MODE" == "check" ]]; then
    echo "$file is out of date. Run scripts/sbom/generate-sbom.sh and commit the result." >&2
  else
    cp "$TMP/$file" "$file"
    echo "$file updated."
  fi
done

[[ "$MODE" == "check" && "$changed" -eq 1 ]] && exit 1
exit 0
