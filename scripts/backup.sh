#!/usr/bin/env bash
# Snapshot both databases while writers are stopped. Never log or publish the vault key.
set -euo pipefail
umask 077
output=${1:?usage: backup.sh OUTPUT.age AGE_RECIPIENT}
recipient=${2:?missing age public recipient}
[[ "$output" == *.age && ! -e "$output" ]] || { echo "Choose a new .age file" >&2; exit 1; }
command -v age >/dev/null
age -r "$recipient" </dev/null >/dev/null
docker compose ps --services --status running | grep -qx api
tmp=$(mktemp -d)
restart=no
cleanup(){
  rm -rf -- "$tmp"
  if [[ "$restart" == yes ]]; then docker compose start api; fi
}
trap cleanup EXIT
restart=yes
docker compose stop api
docker compose exec -T pg pg_dump -U postgres -Fc --no-owner --no-acl --exclude-table-data=public.lt_sessions --exclude-table-data=public.lt_invites postgres >"$tmp/database.dump"
click(){ docker compose exec -T ch clickhouse-client --password localdemo --query "$1"; }
click 'SHOW CREATE TABLE leads FORMAT TabSeparatedRaw' >"$tmp/leads.sql"
click 'SELECT * FROM leads FORMAT Native' >"$tmp/leads.native"
docker compose cp api:/keys/master "$tmp/master"
[[ $(wc -c <"$tmp/master") -eq 32 ]]
docker compose start api
restart=no
printf 'leadtrace-v1\n' >"$tmp/version"
tar -cf - -C "$tmp" version master leads.sql leads.native database.dump | age -r "$recipient" -o "$tmp/backup.age"
cp -n "$tmp/backup.age" "$output"
echo "Encrypted backup saved"
