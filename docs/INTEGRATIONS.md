# Website and amoCRM

**v0.5** Configure credentials per project in the [workspace UI](ACCESS.md). Environment variables below apply to the legacy project only. For every new project include the project query parameter shown in the catalog when sending webhooks and events.


Use a sandbox account and synthetic submissions on a trusted local machine. Each project supports one account per connector. Create a separate project when changing accounts. Keep the web UI on loopback.

## Configuration

Create a local `.env` based on [.env.example](../.env.example). Use a random WEBHOOK_KEY of at least 32 characters, for example the output of `openssl rand -hex 32`. For amoCRM set the account prefix only in AMO_SUBDOMAIN, a private integration's long-lived bearer token in AMO_TOKEN, and the numeric ID of a single-value deal text field in AMO_FIELD_ID. Store the same case-sensitive submission ID in that field and the webhook payload. The token needs read access to the target deals. Rotation is manual. See [amoCRM authentication](https://www.amocrm.ru/developers/content/oauth/step-by-step) and [deals](https://www.amocrm.ru/developers/content/crm_platform/leads-api).

Apply the environment with `docker compose up -d --build`. Credentials remain in the API container environment. The browser receives configuration flags only.

## Submit from a trusted backend

Send the key as a bearer token from the server handling the form. Never put the key in a client-side script. The following command assumes WEBHOOK_KEY is available in the shell.

```sh
curl -i http://127.0.0.1:3100/api/webhook \
  -H "Authorization: Bearer $WEBHOOK_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"id":"sample-001","channel":"Search","created_at":"2026-01-04T12:00:00Z"}'
```

Maximum request size is 8 KiB. Provide Content-Length, a nonempty ID and channel up to 100 bytes each and an RFC3339 timestamp. A new ID returns 201. Replays return 200 and preserve the first event. Invalid credentials return 401. The endpoint only stores submissions. It never creates deals in amoCRM.

## Reconciliation

Open **Интеграции** for manual runs, recent jobs and errors. The scheduler starts a full scan when eligible submissions exist and no job has started in the configured interval (15 minutes by default). Automatic runs exclude submissions received in the last minute. Manual runs bypass the grace period. Page size is 250. A PostgreSQL job stores the next page and staged mappings in the same transaction. Temporary failures retry the same page after 15, 30, 60 and 120 seconds, respecting a longer Retry-After. Authentication errors stop the job. A later scheduled run starts from page one.

Only submitted IDs are in scope. A second deal with the same submission ID is a duplicate. A match over 60 minutes after submission is late. No payments or revenue are inferred. Incomplete scans, missing field mappings, more than 40 pages or more than 10,000 submissions stop publication. No external notifications are sent.

Reports are snapshots. Open a completed job or use **История** to see a new report. Deleting a report does not erase source submissions. Jobs, submissions and reports have no automatic expiration. API pagination is not a transactional snapshot of a changing CRM. A crash between ClickHouse and PostgreSQL commits can leave orphaned rows.

See [Connector catalog](CONNECTORS.md) for Bitrix24 and additional inbound adapters.

## Local verification

Start Compose, run `bash scripts/smoke.sh`, then `cd api && TEST_STACK=1 go test -race ./...`. The integration test uses a temporary PostgreSQL schema, test HTTP responses and an isolated ClickHouse batch. No external credentials are needed.
