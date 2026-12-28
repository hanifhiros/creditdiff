# Audit-as-a-CI-gate

CreditDiff can be used as an independent regression gate for an exchange's deposit importer. It does not modify journals or transactions.

Run the bundled Testnet snapshot against synthetic books:

```sh
npm ci
npm run gate -- clean    # PASS, exit 0
npm run gate -- swap     # BLOCK, exit 1 even though balances reconcile
```

Both examples invoke the actual audit CLI and inspect its report. CI executes both and checks exact exit behavior. The temporary example reports are removed; no user data is uploaded.

For an operator's own environment, invoke the CLI with private local scope, owner registry and journal exports. The gate is the CLI exit status: only 0 is CLEAN; 1 ISSUES, 2 INCOMPLETE or invalid input, and 3 WAITING must block automatic approval. Use independently exported ownership records and trusted RPC access; do not rely on a stale snapshot for production sign-off. The example is a regression test, not a live exchange integration.

```sh
node src/cli/audit.mjs --scope scope.json --registry registry.csv --journal journal.csv --out private-report.json
```

Keep reports private, especially transaction references and linkable metadata. Use ephemeral test fixtures in CI, not customer journals.
