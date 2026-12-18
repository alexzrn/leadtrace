# Security policy

Only the current main branch is maintained. This is a local single-user prototype. Never expose it to a network or import sensitive data. Published database ports bind to loopback with public demo passwords. Local processes and other users on the machine can read the data. The dashboard, report API and sync controls have no authentication. Only the incoming webhook checks a bearer key. Use sandbox-only credentials and never share .env, container inspection output or rendered Compose configuration. Use a trusted computer and trusted files.

Report vulnerabilities privately through the repository Security tab if available. Otherwise request a private contact from the maintainer without posting technical details or customer files in public issues.
