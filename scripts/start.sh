#!/usr/bin/env bash
# Run from a release checkout. Never source scripts from a network response.
set -euo pipefail
cd "$(dirname "$0")/.."
export LEADTRACE_VERSION=v0.7.0
dc(){ docker compose -f compose.yaml -f compose.images.yaml "$@"; }
dc up -d --no-build --pull missing
