# Local recovery

Run commands from the repository root on a trusted host. The Compose operator has full access to stored data.

## Account access

Open the workspace menu and select **Change password**. Enter the current password and a different password of at least 12 characters. All sessions of this user end on success. Update the password manager separately.

For a forgotten password, the operator can run the following while the API is running. The script prompts twice without echoing. It changes an existing account only and revokes its sessions.

```sh
bash scripts/reset-password.sh owner@example.invalid
```

## Encrypted snapshot

Install age and age-keygen (tested with v1.2.1). Use an encrypted local filesystem for temporary files. Generate an identity once and keep a protected offline copy separate from the archives. Loss of the identity makes recovery impossible.

```sh
umask 077
mkdir -p "$HOME/.config/leadtrace" backups
identity="$HOME/.config/leadtrace/backup.agekey"
age-keygen -o "$identity"
recipient=$(age-keygen -y "$identity")
bash scripts/backup.sh backups/audit.age "$recipient"
```

Choose a new filename each time. Stop external writers first. The script pauses the API while dumping PostgreSQL, the ClickHouse leads table and the vault key. Inbound delivery can fail during this interval. Verify API availability afterwards, especially after interruption. Temporary plaintext files are removed on normal exit. Archives contain credentials and personal data. Sessions, outstanding invitations and environment files are excluded. Store environment configuration separately.

## Restore drill

Use only trusted archives from the same release. Restoration executes SQL. Use a new Compose project name and an unused port. The original installation stays in place.

```sh
bash scripts/restore.sh backups/audit.age "$HOME/.config/leadtrace/backup.agekey" lt-recovered
```

Only the databases run after restore. Review environment overrides and isolate outbound network access before starting a test copy. Stored credentials and scheduled jobs can contact external services on startup. Never run two active copies of the same integration.

```sh
LEADTRACE_PORT=3120 docker compose -p lt-recovered -f compose.yaml up -d --build
```

Sign in on port 3120. Check the project list, latest report totals, history and credential status. Stop the copy with `docker compose -p lt-recovered -f compose.yaml down`. A failed restore can leave partial volumes. Investigate them separately and retry with another new name.

Run `bash scripts/test_recovery.sh` for an isolated synthetic drill. It needs Docker Compose, age, Python 3, OpenSSL, curl and jq. It removes its own temporary projects and volumes.
