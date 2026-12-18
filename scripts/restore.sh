#!/usr/bin/env bash
# Restore only a trusted LeadTrace archive to a NEW isolated Compose project.
set -euo pipefail
umask 077
archive=${1:?usage: restore.sh FILE.age IDENTITY NEW_PROJECT}
identity=${2:?missing age identity file}
target=${3:?missing new Compose project name}
[[ "$target" =~ ^[a-z][a-z0-9_-]+$ && "$target" != leadtrace ]] || exit 1
dc(){ docker compose -p "$target" -f compose.yaml "$@"; }
[[ -z "$(docker ps -aq --filter label=com.docker.compose.project="$target")" && -z "$(docker volume ls -q --filter label=com.docker.compose.project="$target")" ]] || { echo "Destination already exists" >&2; exit 1; }
for suffix in pg ch keys; do
 if docker volume inspect "${target}_$suffix" >/dev/null 2>&1; then echo "Volume already exists" >&2; exit 1; fi
done
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
age -d -i "$identity" -o "$tmp/backup.tar" "$archive"
for entry in version database.dump leads.sql leads.native master; do tar -xOf "$tmp/backup.tar" "$entry" >"$tmp/$entry"; done
[[ $(cat "$tmp/version") == leadtrace-v1 && $(wc -c <"$tmp/master") -eq 32 ]]
dc build api
dc up -d --wait pg ch
dc run --rm -T --no-deps api restore-key <"$tmp/master"
dc exec -T pg pg_restore --exit-on-error --no-owner --no-acl -U postgres -d postgres <"$tmp/database.dump"
dc exec -T ch clickhouse-client --password localdemo --multiquery <"$tmp/leads.sql"
dc exec -T ch clickhouse-client --password localdemo --query 'INSERT INTO leads FORMAT Native' <"$tmp/leads.native"
# Leave application and outbound connectors stopped until the operator reviews the destination.
echo "Restored databases and key into $target. API and web remain stopped."
