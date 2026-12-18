#!/usr/bin/env bash
set -euo pipefail
url=http://127.0.0.1:3100/api/report
curl --retry 15 --retry-delay 2 --retry-all-errors -fsS "$url" >/dev/null
curl -fsS -H 'X-LeadTrace: 1' -F site=@examples/site.csv -F crm=@examples/crm.csv "$url" |
  jq -e '.demo == false and (.report.data | (map(.Total)|add)==320 and (map(.Lost)|add)==29 and (map(.Income)|add)==2525800)'
curl -fsS -H 'X-LeadTrace: 1' -d '' "$url?demo=1" | jq -e '.demo'
