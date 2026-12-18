# Changelog

## 0.7.0

- Explore the public static demo without an account. Select a channel to open its missing leads and inspect the two attribution models on synthetic data.
- Start prebuilt web and API containers on amd64 or arm64 with Docker Compose.
- Configure Telegram alerts per project for missing leads, terminal CRM failures and scheduled advertising import errors. Repeated identical alerts are suppressed for 24 hours.
- Live provider accounts and external message delivery remain unverified.

## 0.6.0

- Rank channels by missing count or percentage. Search discrepancies by ID or channel, filter by status and inspect both sides of a match. CSV includes every matching page.
- Change a password from the workspace or recover access from the server console. Both operations revoke existing sessions.
- Encrypt database and vault snapshots and restore to a separate Compose project. See [recovery](docs/RECOVERY.md).
- Add a browser check, an isolated recovery drill and release packaging with SHA-256 checksums.

## Earlier local previews

- 0.5 added organizations, project access, encrypted credentials and bilingual onboarding.
- 0.4 added the integration catalog, Bitrix24 and inbound adapters.
- 0.3 added campaign analytics, attribution and payment events.
- 0.2 added website webhooks and amoCRM reconciliation.
- 0.1 added CSV mapping, classification and report history.
