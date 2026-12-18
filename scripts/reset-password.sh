#!/usr/bin/env bash
set -euo pipefail
email=${1:?usage: reset-password.sh EMAIL}
read -rs -p 'New password (12+ characters): ' pass
printf '\n'
read -rs -p 'Repeat password: ' again
printf '\n'
[[ "$pass" == "$again" ]] || { echo "Passwords differ" >&2; exit 1; }
printf '%s\n' "$pass" | docker compose exec -T api /server reset-password "$email"
echo 'Password changed and active sessions revoked.'
