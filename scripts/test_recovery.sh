#!/usr/bin/env bash
# A fresh pair of temporary projects. No production volumes or .env credentials.
set -euo pipefail
umask 077
unset COMPOSE_FILE
export LEADTRACE_PORT=${LEADTRACE_PORT:-3119}
tmp=$(mktemp -d)
prefix="lt-test-$(openssl rand -hex 8)"
export COMPOSE_PROJECT_NAME="$prefix"
cleanup(){
  docker compose -p "$prefix" down -v >/dev/null 2>&1 || true
  docker compose -p "$prefix-copy" down -v >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
export AMO_TOKEN='' AMO_FIELD_ID='' AMO_SUBDOMAIN='' WEBHOOK_KEY='' DIRECT_TOKEN='' METRIKA_TOKEN='' METRIKA_COUNTER='' VK_ADS_TOKEN='' BITRIX_WEBHOOK='' TELEGRAM_KEY='' REST_KEY='' TILDA_KEY='' SECURE_COOKIE=0
age-keygen -o "$tmp/identity" 2>/dev/null
base="http://127.0.0.1:$LEADTRACE_PORT/api"
wait_for_api(){ curl --retry 12 --retry-delay 1 --retry-all-errors -fsS "$base/account" >/dev/null; }
docker compose up -d --wait --build
wait_for_api
python3 scripts/test_access.py
before=$(docker compose exec -T ch clickhouse-client --password localdemo --query 'SELECT count() FROM leads')
[[ "$before" -gt 0 ]]
bash scripts/backup.sh "$tmp/data.age" "$(age-keygen -y "$tmp/identity")"
docker compose down -v
bash scripts/restore.sh "$tmp/data.age" "$tmp/identity" "$prefix-copy"
export COMPOSE_PROJECT_NAME="$prefix-copy"
docker compose up -d --wait --build
wait_for_api
[[ "$(docker compose exec -T ch clickhouse-client --password localdemo --query 'SELECT count() FROM leads')" = "$before" ]]
[[ "$(docker compose exec -T pg psql -U postgres -Atc 'select count(*) from lt_sessions')" == 0 ]]
pass=$(openssl rand -hex 24)
printf '%s\n' "$pass" | docker compose exec -T api /server reset-password owner@example.invalid
printf '{"action":"login","email":"owner@example.invalid","password":"%s"}' "$pass" | curl -fsS -c "$tmp/cookies" -H 'X-Leadtrace: 1' -H 'Content-Type: application/json' -d @- "$base/account" >/dev/null
curl -fsS -b "$tmp/cookies" "$base/account" | jq -e '.user.Owner and (.projects|length)==2'
curl -fsS -b "$tmp/cookies" -H 'X-Project: legacy' "$base/report" | jq -e '(.report.data|map(.Total)|add)==320'
echo "Restore and operator recovery passed"
