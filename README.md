# CreditDiff

**Every deposit. The right customer.**

CreditDiff 2.2 presents the same verified 2.1 audit engine in a streamlined, responsive UI. The guided demo exposes the equal-amount swap with a single click, details first and a corrected-journal re-audit immediately after the findings.

Exchanges, wallets and payment apps pool their customers' funds at one address and tell each customer an
id: a **memo ID** (or the equivalent M… address) on a hot-wallet account, or — new in Protocol 30 — a **W…
address** on a vault contract (CAP-0084). The chain records *which id* received money; the operator's journal
records *whom it credited*. If an import job swaps two customers, the day's totals still balance and nobody
notices; if a deposit arrives without its memo, someone has to work it out by hand.

CreditDiff re-derives each deposit from the chain, looks up who owned its id **at the ledger it landed** in an
independent owner registry, and checks the operator's credit journal row by row. Every deposit gets one finding
code, the evidence behind it and a next step. Both deposit models arrive as the same Stellar Asset Contract
`transfer` event (CAP-0067), so one read-only reader covers XLM and any issued asset.

- **Who it is for:** deposit operations and finance teams at exchanges, custodial wallets and payment
  platforms that pool deposits and can export a credit journal ([market notes](docs/MARKET.md)).
- **What it catches that balance checks don't:** on 10,000 synthetic deposits with 225 planted faults, a
  totals check passes every swap and per-customer balances miss 48 of 50 equal-amount swaps; CreditDiff
  names all 225 with zero false positives ([benchmark](docs/BENCHMARK.md)).
- **Read-only:** no keys, no transactions, no journal edits. The only network call is Stellar RPC
  `getNetwork` / `getHealth` / `getEvents`.
- **Local:** the web app runs in the browser tab; registry and journal files never leave it.
- **Reproducible:** reports are deterministic. The audit id is a digest of the inputs, and a report embeds
  its chain snapshot, so it can be re-run offline after the journal is corrected.

```
Stellar RPC ──getEvents──▶ reader  ──▶ deposits (event id, ledger, mux id, amount)
owner registry CSV ─────▶ adapter ──▶ owner of each mux id over time          ──▶ engine ──▶ one finding per deposit
credit journal CSV ─────▶ adapter ──▶ posted / held / rejected rows                       totals, per-customer balance,
                                                                                         anonymized JSON + CSV report
```

Source repository: https://github.com/hanifhiros/creditdiff

## How to run

Prerequisites: Node.js 20 or newer. No accounts, keys or environment variables are needed to run the app.
Rebuilding the vault contract or seeding new testnet evidence also needs Rust (target `wasm32v1-none`) and the
[Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```bash
npm ci
npm run demo            # http://localhost:8000 (click Try the 30-second demo)
```

Hosted demo: **https://creditdiff.hackathon-62b.workers.dev**. Verify the deployed revision matches this source before submission. `npm run build` produces a self-contained `dist/index.html`, which also works opened straight from disk.

Other commands:

```bash
npm test                # unit and rule tests (node:test), no network
npm run check           # lint (ESLint) + type check (TypeScript checkJs) + tests
npm run benchmark       # planted-fault benchmark: totals check vs per-customer balances vs CreditDiff
npm run verify:testnet  # live testnet read of the demo window, audited against the correct journal
npm run build           # dist/index.html
npm run seed:testnet    # fresh testnet evidence: accounts, asset, vault, deposits (needs the Stellar CLI + Rust)
npm run deploy          # build and publish dist/ to Cloudflare Workers (needs CLOUDFLARE_API_TOKEN)
```

### The demo

The demo deposits are real testnet transactions created for this project
([docs/TESTNET_EVIDENCE.md](docs/TESTNET_EVIDENCE.md)): five XLM payments to an exchange hot wallet (memo IDs
2001–2004, one via its M… address, one with no memo at all), and five CRED transfers into the project's own
vault contract (500, 200, 200, 200 and 200 CRED to W… mux ids 1001–1005). Each demo case
audits them against a synthetic journal that breaks one rule:

| Case | What is wrong | Result |
| --- | --- | --- |
| Exchange hot wallet · XLM by memo ID | two equal 40 XLM deposits credited to each other's customer; one deposit sent without a memo | 2 × WRONG_CUSTOMER, 1 × no memo (manual attribution) |
| Swapped customers | Alpha's 500 and Bravo's 200 credited to each other | 2 × WRONG_CUSTOMER, 700 CRED affected, Alpha short 300 — totals balance |
| Equal-amount swap | two 200 deposits swapped | 2 × WRONG_CUSTOMER — every balance, total and per customer, still checks out |
| Owner changed at ledger boundary | stale journal credits prior owner at the R8 transition | 1 × WRONG_CUSTOMER, 500 CRED affected |
| Mixed faults | pending past the deadline, short amount, look-alike asset, credit with no deposit | MISSING, WRONG_AMOUNT, WRONG_ASSET, ORPHAN_CREDIT |
| Duplicate posting | one deposit booked twice | DUPLICATE |
| Registry conflict | mux 1002 handed to a second owner without closing the first interval | CONFLICT |
| RPC outage | ledgers 6434106–6434108 not read (simulated) | INCOMPLETE — no conclusions |
| Correct journal | nothing | CLEAN |

Start with **Try the 30-second demo**, inspect a finding, and use **Re-audit corrected demo**. Demo cases open from a recorded snapshot so they work offline; **Re-read from testnet** repeats the
audit on a live read. After a failing case, **Use the demo's corrected journal** re-audits the same
snapshot and lists what changed.

### Auditing your own data

In the web app, fill in the scope (or load a `scope.json`), add the two CSVs and press **Run audit**.
From the command line:

```bash
node src/cli/audit.mjs --scope fixtures/scope_testnet.json \
  --registry fixtures/assignments.csv --journal fixtures/credits_swapped.csv
# writes creditdiff-report.json and creditdiff-report.csv (customers pseudonymized; --no-redact keeps them)

node src/cli/audit.mjs --replay creditdiff-report.json \
  --registry fixtures/assignments.csv --journal fixtures/credits_correct.csv
# re-audits the report's frozen snapshot offline and prints which findings changed
```

`--rpc URL` (or the `RPC_URL` environment variable) overrides the public RPC endpoint. Exit codes:
`0` CLEAN, `1` ISSUES, `2` INCOMPLETE or invalid input, `3` WAITING.

## Inputs

**Scope** (JSON). Add `"snapshot": {…}` to audit a recorded read instead of the live chain, as
[`fixtures/demo_scope.json`](fixtures/demo_scope.json) does. Saved snapshots are structurally validated, including duplicate event IDs, ledger bounds, scalar types and coverage consistency. A replay checks the prior report's snapshot digest. These checks detect inconsistent input and accidental changes; they do not prove a saved snapshot's provenance or completeness. Use live RPC for independent chain verification.

| field | meaning |
| --- | --- |
| `network` | `testnet` or `mainnet`; the RPC's passphrase must match |
| `vault` | where deposits land: a vault contract (C…, hex, or any of its W… addresses) or a hot-wallet account (G…, or any of its M… addresses) |
| `sac` | Stellar Asset Contract of the audited asset (C… or hex) |
| `ledger_start`, `ledger_end` | inclusive audit window |
| `cutoff` | time the journal export closes, UTC ISO 8601 (optional) |
| `sla_seconds` | posting deadline after a deposit before it counts as MISSING (default 900) |
| `rpc_url` | optional RPC endpoint |

**Owner registry** CSV — `vault,mux_id,valid_from,valid_until,customer_ref,revision`. `mux_id` is the customer's
memo ID or the id inside their M…/W… address. Bounds are ledger
numbers or UTC timestamps; the interval is `[valid_from, valid_until)` and an empty `valid_until` is
open-ended. Export it from the system that issues deposit addresses, not from the ledger being audited —
otherwise a corrupted table can vouch for itself.

**Credit journal** CSV — `row_id,event_ref,customer_ref,asset_id,amount_raw,booked_at,status`.
`event_ref` is the RPC event id, or a transaction hash when that transaction holds exactly one deposit.
`asset_id` is the SAC address, the `CODE:ISSUER` asset string, or `XLM` for the native asset. Amounts are base units (7 decimals).
Only `posted` rows booked before the cutoff count; other statuses are held out and listed.

Files must be UTF-8 with a header row, at most 10 MB and 50,000 rows. Rows with the wrong column count,
control characters, bad numbers or duplicate `row_id`s are rejected with their line number, and any
rejected row keeps the run from being called CLEAN.

## Findings

Each deposit (or journal reference with no deposit) gets the first code that applies, in this order:

| Code | Meaning |
| --- | --- |
| UNVERIFIED | part of the ledger window was not read; nothing is concluded |
| OUT_OF_SCOPE | a deposit reached the vault without a mux id; attribute manually |
| AMBIGUOUS_REF | the journal names a transaction holding several deposits; those deposits are quarantined |
| UNMAPPED / CONFLICT | no registry owner, or several, at the deposit's ledger |
| DUPLICATE | several posted rows credit one deposit |
| PENDING / MISSING | no posted credit, inside / past the posting deadline |
| WRONG_CUSTOMER | credited to someone other than the registry owner |
| WRONG_ASSET / WRONG_AMOUNT | right customer, wrong asset or amount |
| MATCH | owner, asset and amount agree |
| ORPHAN_CREDIT | a posted credit with no deposit in a fully read window |

Run status: **INCOMPLETE** if any ledger, event or input row could not be read; otherwise **ISSUES** if
anything needs action, **WAITING** if only pending deposits remain, else **CLEAN**.

## Architecture

```
src/core/     pure, dependency-free audit logic shared by the CLI and the browser
  index.js      public API: parseScope, runAudit, audit, redact, reportToCsv, compareReports
  engine.js     the decision rules
  report.js     totals, per-customer balance, deterministic report, redaction, run comparison
  csv.js        strict CSV import, spreadsheet-safe export
  scope.js      scope validation;  values.js  ids, amounts, timestamps;  strkey.js  G/C/M/W addresses
  xdr.js        the SCVal subset SAC events use;  manifest.js  SHA-256 digests
src/reader/   Stellar RPC: chunked getEvents with retries and coverage tracking, SAC event decoding
src/cli/      command line
web/          browser app (vanilla JS + CSS, bundled by scripts/build.mjs into one HTML file)
contracts/    the test vault (Soroban, Rust): receives W… deposits, only its operator can withdraw
scripts/      build, seed-testnet.mjs (creates the testnet evidence), benchmark.mjs
fixtures/     testnet capture and ids, demo scopes, synthetic registries and journals (make_fixtures.mjs)
test/         node:test suites, including the spec's CD01–CD10 cases
docs/         testnet evidence, benchmark, market notes and interview kit, the original design spec
```

The reader freezes the window `[ledger_start, ledger_end]` once: it checks the RPC's network
passphrase and retention (`getHealth`), reads 500-ledger chunks with an exclusive `endLedger`, follows
the response cursor, retries each page three times, and records every unreadable range rather than
shifting the window. An event id that comes back with different content is a conflict. A credit
event that cannot be decoded makes the read incomplete.

## Status and limitations

Built during Stellar Hacks: Full Orbit (December 2026) from the design in
[docs/design/spec.md](docs/design/spec.md). Honest gaps:

- **Synthetic books.** Registries and journals are fabricated test data; no operator data has been
  audited yet, and the user interviews and pilot in the spec (A12) have not happened. The plan and
  interview kit are in [docs/MARKET.md](docs/MARKET.md).
- **One deposit address and one asset per run.** Multi-address audits and partner-specific column adapters
  are not implemented; journals must use the documented columns.
- **Numeric ids only.** Memo IDs, M… and W… ids are supported; deposits identified by a text or hash memo
  are reported as needing manual attribution.
- **Main-thread engine.** The spec suggests a Web Worker; a full audit at the 50,000-row cap takes about
  a second, so it stays on the main thread. Live reads can be cancelled.
- **RPC retention.** Testnet RPC keeps about seven days; older windows need the recorded snapshot, an
  archive RPC (`--rpc`), or fresh evidence from `npm run seed:testnet`.
- **Mainnet** is supported by the reader (default RPC `https://mainnet.sorobanrpc.com`) but has only
  been exercised on testnet.

## License

[MIT](LICENSE)
