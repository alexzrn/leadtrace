# Security policy

The current main branch is a local preview. Use trusted hosts and synthetic data. Report vulnerabilities privately through GitHub Security Advisories when available. Otherwise request a private contact without posting credentials, personal information or reproduction details publicly.

## Trust boundaries

- **First owner.** The first successful setup takes ownership of the legacy dataset. Keep the service on loopback and complete setup before exposure. The separate demo-only configuration rejects account creation.
- **Browser to API.** Next.js forwards session cookies and the selected project. Go resolves project membership on every protected request. The dashboard uses HttpOnly, SameSite=Strict cookies. The local HTTP default requires SECURE_COOKIE=1 when deployed behind HTTPS. Control-plane POST requests require a custom header. The login throttle is process-local. There is no distributed abuse protection.
- **Accounts.** Password digests use PBKDF2-HMAC-SHA256 with a random per-user salt and 600,000 iterations. Random invite and session tokens are stored as SHA-256 digests. Project readers cannot modify data. Invitations are transferable until used or expired.
- **Project data.** New projects use distinct PostgreSQL schemas and connection pools. ClickHouse batches are shared physically. The API checks the active project's PostgreSQL registry before reading or deleting a batch. Isolation is at application level. The default database credentials are for private local Docker networks only. Do not publish database ports. The development override enables loopback ports for tests.
- **Integrations.** Project credentials are encrypted with AES-256-GCM and bound to the project ID. The master key lives in the keys volume, outside PostgreSQL. Losing this key can prevent startup. Anyone controlling the API host can access both secrets and data. The vault does not encrypt event or report data. Keep environment files, backups, container inspection output and Docker sockets private.
- **Incoming events.** Callers require a separate project secret. Repeated IDs are idempotent. A leaked key allows forged events. Use trusted relays, rotate secrets and validate payment events before forwarding them.
- **Runtime limits.** One API process owns local worker lifecycles. Credential rotation restarts workers, and old in-flight requests may finish. The application has no automatic data expiry or production-grade disaster recovery.

Relevant implementation files include [platform.go](api/platform.go), [account.go](api/account.go), [proxy.ts](web/app/api/proxy.ts) and [access tests](scripts/test_access.py). Deployment notes are in [Access](docs/ACCESS.md).
