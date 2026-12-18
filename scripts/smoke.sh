#!/usr/bin/env bash
set -euo pipefail
base="http://127.0.0.1:${LEADTRACE_PORT:-3100}/api"
url="$base/report"
curl --retry 15 --retry-delay 2 --retry-all-errors -fsS "$base/account" >/dev/null
if [[ "${TEST_FRESH_STACK:-}" != 1 ]]; then
  curl -fsS -H 'X-Demo: 1' "$url" | jq -e '.demo and (.report.data|map(.Total)|add)==320'
  exit 0
fi
# Only a fresh, disposable test stack may create an owner.
cookie=$(mktemp)
trap 'rm -f "$cookie"' EXIT
curl -fsS "$base/account" | jq -e '.setup'
jq -n --arg pass "$(openssl rand -hex 24)" '{action:"setup",email:"ci@example.invalid",password:$pass,org:"CI",name:"Smoke"}' |
  curl -fsS -c "$cookie" -H "X-LeadTrace: 1" -H "Content-Type: application/json" -d @- "$base/account"
function session_request() {
  curl -b "$cookie" -H 'X-Project: legacy' "$@"
}
session_request --retry 15 --retry-delay 2 --retry-all-errors -fsS "$url" >/dev/null
session_request -fsS -H 'X-LeadTrace: 1' -F site=@examples/site.csv -F crm=@examples/crm.csv "$url" |
  jq -e '.demo == false and (.report.data | (map(.Total)|add)==320 and (map(.Lost)|add)==29 and (map(.Income)|add)==2525800)'
session_request -fsS -H 'X-LeadTrace: 1' -d '' "$url?demo=1" | jq -e '.demo'
post() {
  session_request -fsS -H 'X-LeadTrace: 1' "$@"
}
post -F file=@examples/site-mapped.csv "$url?preview=1" |
  jq -e '.Separator==";" and (.Rows|length)==3'
result=$(post -F site=@examples/site-mapped.csv -F crm=@examples/crm-mapped.csv \
  -F siteID=Код -F crmID=Код -F siteValue=Источник -F crmValue=Сумма \
  -F siteTime=Дата -F crmTime=Дата -F zone=Asia/Bangkok -F project=CI "$url")
batch=$(jq -er '.current.Batch' <<<"$result")
session_request -fsS "$url?batch=$batch" | jq -e '
  .current.Options.Project=="CI" and (.report.data |
    (map(.Income)|add)==1000 and (map(.Total)|add)==4 and
    ([.[].Issues[][1]]|sort)==["duplicate","extra","late","missing"])'
post -d '' "$url?delete=1&batch=$batch" | jq -e --arg id "$batch" 'all(.history[];.Batch!=$id)'
test "$(session_request -s -o /dev/null -w '%{http_code}' "$url?batch=$batch")" = 404
analytics="$base/analytics?demo=1&from=2026-12-05&to=2026-12-18"
for model in first last; do
  session_request -fsS "$analytics&model=$model" | jq -e '
    .demo and .metrika==792 and
    (.rows | (map(.Income)|add)==12450000 and (map(.Cost)|add)==3159000 and (map(.Leads)|add)==247)'
done
test "$(session_request -s -o /dev/null -w '%{http_code}' -d '{}' "$base/events")" = 401
