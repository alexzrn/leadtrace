# Access and deployment

## First run and upgrades

Use Docker Compose v2. Start on a trusted computer with `docker compose up -d --build`. Keep the default loopback binding. [Open LeadTrace](http://127.0.0.1:3100/), choose RU or EN and enter an organization, project name, email and password (12 characters minimum). There is no default owner or emailed confirmation. The first successful setup claims the installation. Complete it before granting access to the host.

For an upgrade from v0.4, preserve existing PostgreSQL and ClickHouse volumes. Existing reports and events stay in the first project (`legacy`). Old project names in CSV files remain report labels, not access boundaries. Legacy automation and webhooks resume after initial setup. Before upgrading, back up both databases. Preserve the new keys volume separately on subsequent backups. Never run `down -v` on a real installation.

## Workspace menu

Use the project name above the sidebar navigation. The owner can create organizations and projects, change active project, generate a single-use invite, revoke members and sign out. Each invitation gives read-only access to the current project for one account. Share the code privately. The recipient selects **Join with an invite** on the sign-in page and enters the code within 24 hours. Use an existing account password to add a project to that account. No mail is sent.

| Capability | Owner | Invited reader | Demo |
| --- | --- | --- | --- |
| View dashboards and export discrepancies | Own organization | Invited projects | Synthetic data |
| History | Yes | Yes | No |
| Imports, deletion and integrations | Yes | No | No |
| Create projects and manage access | Yes | No | No |

Sessions expire after 12 hours. Active project selection applies to the browser session. Other tabs refresh on a stale project response. Email is an account identifier. [Password changes and operator recovery](RECOVERY.md) revoke all sessions. No email reset, MFA, ownership transfer or invitation delivery service is included.

## Credentials

Open **Integrations → Configure** and save all required connection fields together. Reopen the card to enable ingestion or set the schedule. Use the SDK credentials panel below the catalog for the webhook key. Replacing credentials replaces the full group. Removal clears the stored group. In-flight requests can finish with old credentials. Revoke old tokens at the provider as well.

For an upgrade, existing environment variables supply initial defaults for the legacy project. Saving settings snapshots all current connector keys for that project in the encrypted vault. Subsequently use the UI to update keys. New projects start without credentials. Use different credentials per project. For the server-to-server API copy the URL including `?project=...`. Without that parameter the API addresses the legacy project only.

## Read-only demo

[Local sample](http://127.0.0.1:3100/?demo=1) uses a dedicated sample schema. A separate demo-only installation additionally disables all writes through the HTTP API, incoming webhooks and account setup. Run with Docker Compose 2.24.4 or later in a separate project using empty volumes.

```sh
LEADTRACE_PORT=3108 docker compose -p leadtrace-demo -f compose.yaml -f compose.demo.yaml up --build -d
```

Open [the separate demo](http://127.0.0.1:3108/). To stop it use the same project and Compose files with `down`. Avoid running multiple ClickHouse instances on memory-constrained hosts.

## Pre-release checklist

- Confirm the repository name, AGPL-3.0-only license and public commit identities.
- Enable private vulnerability reports, protected main and required checks in the target repository.
- Run CI from a fresh checkout and review the full Git history for credentials and personal data.
- Before external use, configure TLS, SECURE_COOKIE=1, explicit allowed hosts, edge rate limits, private database networking and separate database credentials. Test restoration of both databases and the matching master key.
- Review retention, removal and account recovery requirements before processing live data.
