# Attribution and marketing analytics

**v0.5** Configure credentials per project in the [workspace UI](ACCESS.md). Environment variables below apply to the legacy project only. For every new project include the project query parameter shown in the catalog when sending webhooks and events.


[Open Analytics](http://127.0.0.1:3100/#analytics). Select **Мои данные** for stored events. Demo mode uses transaction-local tables and does not mix synthetic and live events. CSV reconciliation is separate because its files lack session and payment IDs.

## Website integration

Use a trusted sandbox. Configure WEBHOOK_KEY as in [Integrations](INTEGRATIONS.md). Copy [leadtrace.js](../web/public/leadtrace.js) to your website. On HTTPS or localhost call the SDK after consent on each page view and SPA navigation.

```js
const visit = window.LeadTrace.track()
await fetch('/your-backend/visit', {
  method: 'POST',
  headers: {'Content-Type':'application/json'},
  body: JSON.stringify(visit)
})
// Include visit.visitor when submitting the lead to your backend.
```

The path above is an example route in your own app. Validate and rate-limit incoming visits there. Accept only visit events on that route. Forward them server-side to POST /api/events with Authorization: Bearer WEBHOOK_KEY. Never allow browsers to submit payments with this key. The SDK uses localStorage and crypto.randomUUID. It returns the same visit for 30 minutes of inactivity unless campaign parameters change. Repeat sends of the same visit ID are safe. Call LeadTrace.clear() to remove browser identifiers. The SDK does not collect URLs, page content or form fields. Avoid putting personal information in UTM values.

JSON payloads use UTC or offset RFC3339 timestamps. The combined body limit is 8 KiB per request. IDs are case-sensitive. First write wins. New events return 201 and replays return 200. Use distinct transaction IDs for payments and refunds.

| Path | Example body |
| --- | --- |
| /api/events | `{"type":"visit","id":"v1","visitor":"u1","created_at":"2026-12-01T10:00:00Z","tags":{"utm_source":"yandex","utm_campaign":"7301","yclid":"click1"}}` |
| /api/webhook | `{"id":"l1","visitor":"u1","channel":"Search","created_at":"2026-12-01T10:10:00Z"}` |
| /api/events | `{"type":"payment","id":"p1","submission":"l1","kopecks":250000,"created_at":"2026-12-02T10:00:00Z"}` |
| /api/events | `{"type":"refund","id":"r1","submission":"l1","kopecks":50000,"created_at":"2026-12-03T10:00:00Z"}` |

Visitor joins visits to submissions. Submission joins payments and refunds to the original lead. Payment events must come from a verified billing source. The application does not enforce refund caps or verify provider signatures.

## Yandex

Use one RUB advertiser and one counter aligned to Europe/Moscow. Add DIRECT_TOKEN, optional DIRECT_LOGIN for agency access, METRIKA_TOKEN and METRIKA_COUNTER to the local .env. Run `docker compose up -d --build`. Use **Аналитика → Мои данные** and load each service separately for the selected dates. A successful import replaces that provider's selected period in a transaction. If Direct returns 201 or 202 the UI reports when to repeat the request. Optional scheduled imports for both providers and VK Ads are described in the [catalog](CONNECTORS.md).

- [Direct campaign report](https://yandex.ru/dev/direct/doc/ru/example) and [headers](https://yandex.ru/dev/direct/doc/ru/headers). Match CampaignId with utm_campaign, using the numeric ID and utm_source=yandex. Costs exclude VAT. yclid selects Yandex, gclid selects Google. fbclid without an explicit source selects Meta.
- [Metrika reporting API](https://yandex.ru/dev/metrika/ru/stat/openapi/data_1). Daily visits are a whole-site comparison, never added to SDK sessions. Sampled or incomplete responses are rejected.

## Definitions

Calendar boundaries use Moscow time, inclusive, up to 92 days. Attribution searches 720 hours back from submission, even before the report period. First touch uses the earliest visit. Last non-direct uses the latest tagged visit and falls back to the latest direct visit. Untagged sessions are direct. No link means unknown. Earlier or later imports can change historical attribution.

Each event is counted on its own date. Revenue sums payment amounts less refunds including unlinked events. Paid actions count successful payment events, including those later refunded. These are not distinct customers. For campaigns with positive Direct or VK spend in the period, CPL = spend / leads, CPA = spend / payments, ROAS = net revenue / spend. Missing denominators and absent spend display a dash. The report is cash-based, not a cohort or profit analysis.

PostgreSQL stores events, attribution, campaign costs and Metrika totals. ClickHouse continues to serve reconciliation snapshots. Events are isolated by project. There is no automatic retention policy. Only use synthetic data.
