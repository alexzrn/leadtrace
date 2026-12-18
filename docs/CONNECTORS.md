# Connector catalog

**v0.5** Configure credentials per project in the [workspace UI](ACCESS.md). Environment variables below apply to the legacy project only. For every new project include the project query parameter shown in the catalog when sending webhooks and events.


Open [Integrations](http://127.0.0.1:3100/#integrations). Each project represents one business. CRM sources reconcile the same set of incoming submissions independently. Use globally unique submission IDs across sources. Secrets belong in the API environment, never in browser JavaScript. Start with [.env.example](../.env.example). After editing .env run `docker compose up -d --build`. A key indicator confirms local configuration only. Check actual records against a sandbox account before relying on results.

## Receiving submissions

Generate a different secret for each endpoint, for example with `openssl rand -hex 32`. Configure the corresponding variable, then enable intake in **Настроить**. The HTTP body limit is 64 KiB. Send Content-Length. Requests require the exact header below. A repeated ID preserves its first values and returns HTTP 200. Paused endpoints reject requests. Never expose the entire UI or API. External webhook senders need an independently managed HTTPS route forwarding only the specific endpoint.

| Source | POST path | Configuration |
| --- | --- | --- |
| Tilda | /api/inbound/tilda | In [form webhook settings](https://help-ru.tilda.cc/forms/webhook), select header authentication, name X-Tilda-Key and value TILDA_KEY. Send URL-encoded forms. Default fields are tranid and utm_source. Missing channel falls back to Tilda. test=test verifies the receiver without storing a lead. For paid forms use a stable unique lead field. |
| Telegram | /api/inbound/telegram | Set TELEGRAM_KEY as [setWebhook](https://core.telegram.org/bots/api#setwebhook) secret_token on a dedicated sandbox bot. Telegram sends X-Telegram-Bot-Api-Secret-Token. Only private /start messages create submissions. ID is tg- followed by update_id. An optional opaque 16–64 character start parameter becomes the visitor ID. No outbound messages or chat transcript storage. |
| REST | /api/inbound/rest | Authorization header with Bearer followed by REST_KEY. Use flat JSON, by default `{"id":"order-100","channel":"Email"}`. Optional visitor and RFC3339 created_at. |

For Tilda and REST, change field names in the catalog. Names are literal, case-sensitive keys. A missing timestamp defaults to server receipt time. For payment and visit events use the separate [analytics endpoint](ANALYTICS.md).

## CRM

- [amoCRM](INTEGRATIONS.md) uses the existing long-lived token configuration. Automatic reconciliation remains enabled by default when credentials exist.
- For cloud Bitrix24 provide BITRIX_WEBHOOK as a CRM webhook base such as https://example.bitrix24.ru/rest/1/SECRET/ and BITRIX_FIELD as the original text field code, e.g. UF_CRM_123. Use a dedicated user with deal read access. Do not include the method in the URL. The adapter calls [crm.item.list](https://apidocs.bitrix24.ru/api-reference/crm/universal/crm-item-list.html) with entityTypeId 2, ordered by ID. Supported host suffixes are bitrix24.ru, .com, .by and .kz. Enable in the catalog. No CRM writes.

Each configured CRM can be paused or run manually. Periodic jobs exclude the last minute of submissions. Maximum 10,000 deals. Incomplete batches do not publish reports. Turning off a connector does not revoke its credentials or erase stored data.

## Advertising

Set a sandbox account in RUB with Moscow calendar dates. Direct and Metrika credentials are documented in [Analytics](ANALYTICS.md). VK_ADS_TOKEN is the bearer access token for VK Ads statistics. VK_CAMPAIGN_IDS is a comma-separated list of up to 50 numeric ad plan IDs without spaces. Use utm_source=vk and utm_campaign equal to the plan ID. The experimental VK adapter expects /api/v2/statistics/ad_plans/day.json with daily rows and base.spent. Missing requested campaigns reject the import. The configured list replaces VK data for the selected dates, so use a consistent set of IDs.

Automatic imports are off initially. Enable per source and select a 15-minute to 24-hour interval. The scheduler checks every 30 seconds and reloads today and the two preceding Moscow calendar dates. A pending Direct report or failed request leaves previous data intact. The next scheduled run retries the period. For a different period or an earlier retry, use **Аналитика → Мои данные**. Pausing scheduled loads leaves manual import available. Verify provider totals, VAT treatment, currency and day boundaries before comparing spend.

## Outbound Telegram alerts

In **Integrations → Telegram alerts**, save a dedicated bot token and a numeric chat ID. Start a chat with the bot or give it posting rights in the target group first. Saving enables alerts for the current project. Delete the credentials to disable them. The inbound Telegram webhook uses a separate key. The server never imports a general-purpose bot token from the host.

After a CRM job commits, LeadTrace sends the missing count or a terminal failure notice. Scheduled Direct, Metrika and VK Ads import failures also trigger a notice. Messages contain the provider and aggregate status only. CSV reports and intermediate retries do not send messages.

The same provider, destination and aggregate result are suppressed for 24 hours until the result changes or a clean run resets it. Equal counts can represent different IDs. Delivery is best effort. An unsuccessful delivery leaves the next run eligible to send. Check API logs for delivery failures. Verify the chat with a synthetic project before enabling alerts on live data.
