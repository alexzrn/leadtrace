# Contributing

Use synthetic fixtures only. Discuss schema changes in an issue first. Keep changes focused and include a regression test, sample input and expected output. Contributions are under AGPL-3.0-only. Treat contributors respectfully. No harassment or publication of personal data.

Run the database services with `docker compose -f compose.yaml -f compose.dev.yaml up -d --wait pg ch`. Stop the Compose web and api services before running local servers. Use Go 1.27.4 and Node 22. In separate terminals run:

```sh
cd api && go run .
```

```sh
cd web && npm ci && npm run dev -- -H 127.0.0.1 -p 3100
```

Before a pull request run `go test ./...` and `go vet ./...` in api, then `npm run build` in web. Check the demo counts in README and export one filtered CSV. Document migration and privacy impacts.


Test account setup only on a fresh disposable stack. See the [CI workflow](.github/workflows/ci.yml) for separate smoke and access checks. Both TEST_FRESH_STACK=1 and scripts/test_access.py create test owners. Do not run these on an installation with valuable data. The default bash scripts/smoke.sh checks the read-only sample only.
