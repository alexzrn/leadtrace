#!/usr/bin/env bash
set -euo pipefail
version=$(git show HEAD:web/package.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ -z "${GITHUB_REF_NAME:-}" || "$GITHUB_REF_NAME" == "v$version" || "${GITHUB_REF_TYPE:-}" != tag ]]
name="leadtrace-$version"
mkdir -p dist
git archive --format=tar --prefix="$name/" HEAD | gzip -n >"dist/$name.tar.gz"
cd dist
shasum -a 256 "$name.tar.gz" > SHA256SUMS
shasum -a 256 -c SHA256SUMS
