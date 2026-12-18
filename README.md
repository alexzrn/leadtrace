# LeadTrace

[Live demo](https://alexzrn.github.io/leadtrace/demo.html) · [Explore missing leads](https://alexzrn.github.io/leadtrace/demo.html#issues) · [Project site](https://alexzrn.github.io/leadtrace/)

Local, open-source reconciliation of website leads against CRM exports or deals from amoCRM and Bitrix24. Inspect unmatched IDs by channel and download exceptions. Russian and English interface, isolated projects, read-only invitations and sample data.

[Changes](CHANGELOG.md) · [Account and backup recovery](docs/RECOVERY.md) · [Security policy](SECURITY.md)

![LeadTrace channel report](docs/preview.png)

## Run locally

Docker Desktop or Docker Engine with Compose v2. From the release checkout, start the prebuilt Linux images for amd64 or arm64.

```sh
bash scripts/start.sh
```

For a development build from local sources run the following.

```sh
docker compose up -d --build
```

Open [localhost:3100](http://127.0.0.1:3100) on a trusted computer. Create the first owner before sharing access. Existing v0.4 data belongs to the first project. See [setup, credentials and deployment](docs/ACCESS.md).

![First run](docs/setup.png)

[Explore the read-only demo](http://127.0.0.1:3100/?demo=1). The sample contains 320 synthetic submissions, 291 matches and 29 unmatched IDs. Use **Импорт CSV** with [site.csv](examples/site.csv) and [crm.csv](examples/crm.csv). Click a channel to inspect its unmatched IDs. **Экспорт CSV** exports the filtered list.

[Inspect discrepancies](http://127.0.0.1:3100/?demo=1#issues). Search by ID or channel and open a row to compare source counts and timestamps. The count and percentage controls rank channels by volume or missing rate.

![Sample discrepancy](docs/discrepancies.png)

## Integrations

[Open the catalog](http://127.0.0.1:3100/#integrations) · [Configure eight connectors](docs/CONNECTORS.md)

![Connector catalog](docs/connectors.png)

## Website webhook and amoCRM

[Configuration and verification](docs/INTEGRATIONS.md) · Automatic and manual reconciliation, PostgreSQL job queue, retry log. Use the settings panel to save project credentials.

## Import and reconciliation

Choose two UTF-8 files. Comma, semicolon and tab are supported. The preview shows the first three records. Map the ID and channel for the site, ID and whole RUB amount (0–10 billion) for the CRM. Optionally map creation times. Header names must be unique. Limit each file to 128 columns and 10,000 records and the combined request to 4 MiB.

Try [site-mapped.csv](examples/site-mapped.csv) and [crm-mapped.csv](examples/crm-mapped.csv). Map Код as the ID, Источник as channel, Сумма as revenue and Дата as both timestamps. With a 60-minute threshold expect four site IDs, two unambiguous matches, ₽1,000 revenue and four exceptions, one of each kind.

| Status | Rule | Revenue |
| --- | --- | --- |
| Дубликат | ID repeated on either side, takes precedence | Excluded |
| Нет в CRM | One site row, no CRM row | Excluded |
| Только в CRM | One CRM row, no site row | Excluded |
| Задержка | Unique match with CRM creation strictly later than the threshold after site creation | Included |
| Normal match | Other unique matches, including zero revenue | Included |

IDs are case-sensitive after trimming whitespace. Repeated IDs use the earliest dated row or first row if undated for grouping. The denominator is unique site IDs. Paid leads count positive amounts on unique matches. Missing records may reflect export scope or delayed synchronization. No lost revenue is inferred.

Use RFC3339, YYYY-MM-DD HH:MM or DD.MM.YYYY HH:MM with optional seconds. The project time zone controls timestamps without an offset and inclusive calendar boundaries. The site date determines inclusion for paired records, even when the CRM record arrives after the period. CRM-only records use their own date when available and remain visible without it. Delays require both timestamps. Exported timestamps are UTC.

Select an earlier report using the history menu. Reimporting produces a new snapshot with the same metrics. Deletion removes the selected batch from ClickHouse and its PostgreSQL metadata. An empty history automatically loads the demo.

**Local preview.** Use synthetic data. Only organization owners and invited project readers can view stored reports. Loading the demo from **История** creates a new batch. Earlier records persist. See [security](SECURITY.md).

Stop with `docker compose down`. Removing volumes with `docker compose down -v` permanently erases both local databases.

[Development](CONTRIBUTING.md) · [Roadmap and adapter contracts](docs/PLAN.md) · [AGPL-3.0-only](LICENSE)

## Marketing analytics

[Open the demo](http://127.0.0.1:3100/?demo=1#analytics) · [SDK, events, Yandex and metric definitions](docs/ANALYTICS.md)

![Marketing analytics](docs/analytics.png)
