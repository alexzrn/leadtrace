# LeadTrace

Local, open-source reconciliation of website leads against CRM exports. Inspect unmatched IDs by channel and download exceptions. Russian UI. Single-user prototype with synthetic data.

![LeadTrace channel report](docs/preview.png)

## Run locally

Docker Desktop or Docker Engine with Compose v2.

```sh
docker compose up -d --build
```

Open [localhost:3100](http://127.0.0.1:3100). The first visit loads 320 synthetic submissions, 291 matches and 29 unmatched IDs. Use **Импорт CSV** with [site.csv](examples/site.csv) and [crm.csv](examples/crm.csv). Click a channel to inspect its unmatched IDs. **Скачать расхождения** exports the filtered list.

Both inputs use UTF-8 and comma delimiters. Header names and order are exact. Limit each file to 10,000 records and the combined request to 4 MiB.

| Input | Header | Contract |
| --- | --- | --- |
| Site | id,channel | Unique submission ID and one source label |
| CRM | id,revenue | Subset of site IDs, one row per lead, whole RUB from 0 to 10 billion |

IDs are case-sensitive after trimming whitespace. Zero revenue counts as a match. The unmatched rate divides unmatched site IDs by all site IDs in the selected channel. Revenue sums CRM amounts. Paid leads count positive amounts. Missing IDs may reflect export scope or delayed synchronization. No lost revenue is inferred.

**Local demo only.** No accounts or tenant isolation. Use synthetic or pseudonymous IDs. All visitors see the latest import. Returning to demo creates a new batch. Earlier records persist. See [security](SECURITY.md).

Stop with `docker compose down`. Removing volumes with `docker compose down -v` permanently erases both local databases.

[Development](CONTRIBUTING.md) · [Roadmap and adapter contracts](docs/PLAN.md) · [AGPL-3.0-only](LICENSE)
