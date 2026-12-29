# CreditDiff

**Every deposit. The right customer.**

A read-only deposit attribution audit for Stellar. CreditDiff catches miscredited deposits that ordinary balance reconciliation can miss, using on-chain evidence, historical address ownership and the operator's credit journal.

Built for **Stellar Hacks: Full Orbit** · v2.4 · Stellar Testnet prototype

[Live interactive demo](https://creditdiff.hackathon-62b.workers.dev/) · [77-second animated demo (YouTube)](https://youtu.be/W7oQy0kzkxo) · [Testnet evidence](docs/TESTNET_EVIDENCE.md) · [Benchmark](docs/BENCHMARK.md)

![CreditDiff landing page with interactive orbit, wrong-owner alert and sample audit button](docs/neon-landing.jpg)

## Interactive Audit Lab (v2.4)

[Open the lab](https://creditdiff.hackathon-62b.workers.dev/#judge).

- Select an equal-amount swap, duplicate, missing credit, incorrect amount, incorrect asset, stale owner or clean journal. The real audit engine processes a deterministic synthetic journal against five recorded Stellar Testnet deposits.
- Inspect the underlying event, compare expected and credited owner, replay the corrected sample, and export integrity-only evidence. No real ledger or funds are changed.
- Independently verify the recorded Testnet window and expand verification hashes when needed. Expired or incomplete RPC coverage is never called verified.
- Advanced tools keep certificate verification and up to 20 independent vault/asset scopes available, without summing unlike assets.
- [Audit gate](docs/AUDIT_GATE.md): runnable CI example allows only CLEAN, blocks an equal-amount swap even when all balances agree.
- [Stress tests](docs/STRESS.md): 50,000 synthetic deposits, 250/250 anomalies, zero false positives across two seeded runs; [exchange integration](docs/INTEGRATION.md), [market evidence](docs/MARKET.md).

## Try CreditDiff

| Option | Instructions |
| --- | --- |
| **Live demo (recommended)** | [Open CreditDiff](https://creditdiff.hackathon-62b.workers.dev/) — run a sample audit, inspect evidence, and watch the embedded demo. No login or wallet required. |
| **Watch the final demo film** | [CreditDiff Demo on YouTube](https://youtu.be/W7oQy0kzkxo) - 77 seconds, animated story and English captions (4K UHD, 60 fps source). On the hosted page, **Watch demo** opens an in-page player with fullscreen controls; the video loads only on click. |
| **Offline demo (fallback)** | Download the raw [CreditDiff_Neon_Studio.html](dist/CreditDiff_Neon_Studio.html) and open it in a modern browser. The audit works without a wallet or connection. A companion MP4 is optional; use the visible **Open on YouTube** link if no local video is available. |
| **Run from source** | Node.js 20+; run `npm ci` and `npm run demo`, then open [localhost:8000](http://localhost:8000). |

1. Click **Run sample audit**. The lab runs the equal-amount swap and shows two wrong-customer findings despite balanced totals.
2. Expand either finding to inspect the historical owner, credited customer, journal row and Stellar transaction.
3. Click **Replay corrected journal**. The same recorded snapshot is audited against the corrected synthetic journal: expect CLEAN, 5/5 matches.
4. Pick another fault, or independently click **Verify on Stellar Testnet**. Advanced tools contain portfolio audit and certificate verification.

## The problem: correct balances, wrong customers

Exchanges, custodial wallets and payment platforms often pool deposits at a shared address. An on-chain memo or muxed ID identifies the intended customer, but an import or attribution error can credit a different customer's journal.

Consider two equal deposits in our Testnet vault example:

| Entry | Amount | Registry owner | Swapped journal | Corrected journal |
| --- | ---: | --- | --- | --- |
| J004 | 200 CRED | Delta | Echo — wrong | Delta — match |
| J005 | 200 CRED | Echo | Delta — wrong | Echo — match |

The full example contains five deposits totaling **1,300 CRED**. Both the on-chain and booked totals match; every customer's aggregate balance also matches. Nevertheless, two entries affecting **400 CRED** belong to the wrong owners. This is an attribution discrepancy, not a claim that 400 CRED was lost.

| Swapped journal | Corrected journal |
| --- | --- |
| 2 wrong-customer findings, 3 matches | 5 matches, 0 findings |
| ![Animated film showing J004 and J005 crossed between Delta and Echo](docs/neon-demo.jpg) | ![Interactive corrected journal showing both deposits routed to their registered owners](docs/neon-corrected.jpg) |

CreditDiff identifies the individual errors and lets the operator verify a corrected journal. It never edits the journal or moves funds.

## Why Stellar?

- **Classic payments:** supports numeric memo IDs and muxed M… addresses on a shared G… hot wallet.
- **Soroban vaults:** supports muxed W… deposit addresses on vault contracts ([CAP-0084](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)).
- **One event model:** the Stellar Asset Contract `transfer` event ([CAP-0067](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0067.md)) provides the deposit and customer ID used by the reader.
- **Historical attribution:** resolve ownership at the ledger in which the deposit landed, not simply the current ID assignment.

Read [real Testnet transaction references and captures](docs/TESTNET_EVIDENCE.md), including five CRED vault deposits and five XLM hot-wallet payments. Registries and journals used for the demo are synthetic.

### Deployed Testnet contract IDs

| Contract | ID (StellarExpert explorer) |
| --- | --- |
| Soroban vault | [`CCPX2IDAULKB3FL63NFNP4A3HHTBEX72OAYQSNSRHOTGK7NTBEYG7UIP`](https://stellar.expert/explorer/testnet/contract/CCPX2IDAULKB3FL63NFNP4A3HHTBEX72OAYQSNSRHOTGK7NTBEYG7UIP) |
| CRED Stellar Asset Contract | [`CDFDXULDZDUNRFBANUKKBDJG6TKU6XAY6VUWVXEXCWIFNTSGYM4DMRN2`](https://stellar.expert/explorer/testnet/contract/CDFDXULDZDUNRFBANUKKBDJG6TKU6XAY6VUWVXEXCWIFNTSGYM4DMRN2) |
| Native XLM asset contract (classic hot-wallet example) | [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) |

**Live verification availability:** the recorded vault deposits were made on 25 December 2026. The public RPC retains roughly seven days of events ([Stellar RPC documentation](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents)). Expect the fixed ledger window to fall outside retention around **1 January 2027 at 17:00 WIB (10:00 UTC)**, depending on ledger cadence and RPC configuration. If **Verify on Stellar Testnet** returns INCOMPLETE, the audit still works against the recorded snapshot, with original transaction references in [Testnet evidence](docs/TESTNET_EVIDENCE.md) and on the [vault explorer](https://stellar.expert/explorer/testnet/contract/CCPX2IDAULKB3FL63NFNP4A3HHTBEX72OAYQSNSRHOTGK7NTBEYG7UIP). Recorded replay is not live proof.

## How CreditDiff works

```text
Stellar RPC          → chain deposits        ┐
Owner registry CSV   → historical ownership  ├─→ Audit engine → Findings + evidence
Credit journal CSV   → posted credits        ┘                           │
                                                                         ↓
                                                        Corrected journal → Re-audit
                                                           (same chain snapshot)
```

- **Read-only:** no private keys, wallet connection, transaction signing or automatic credits. Live reads use Stellar RPC.
- **Independent evidence:** the registry must come from the system that issues deposit IDs, not from the journal being audited.
- **Local-first:** the browser parses the registry and journal locally; those files are not uploaded to a server.
- **Reproducible:** one primary finding per deposit/reference, deterministic audit IDs, frozen chain snapshots and comparison against a prior audit.
- **Actionable:** review the relevant event and journal row, then export a pseudonymized JSON report or CSV findings. Review exported identifiers before sharing.

## Measured results

| Reproducible test | Result |
| --- | ---: |
| Synthetic deposits (seed 42) | 10,000 |
| Planted faults, correctly classified | **225 / 225** |
| False positives on this benchmark | **0** |
| Equal-amount swap entries missed by customer-balance comparison | 48 / 50 |
| Local Node.js unit/rule tests | **59 / 59 passed** |

The [benchmark methodology and complete results](docs/BENCHMARK.md) explain each fault and the baseline comparisons. Every swap passes the totals check; per-customer comparison can miss same-amount swaps. These results measure performance on known synthetic faults, not production loss rates or an operator pilot.

To reproduce:

```bash
npm ci
npm run check
npm run benchmark
npm run build
```

## Demo scenarios

| Case | What the audit finds |
| --- | --- |
| Exchange hot wallet · XLM by memo ID | Two `WRONG_CUSTOMER` entries; one deposit without a memo needs manual attribution |
| Swapped customers, different amounts | Two `WRONG_CUSTOMER` findings; 700 CRED affected; totals balance |
| Equal-amount swap | Two `WRONG_CUSTOMER` findings; 400 CRED affected; every balance agrees |
| Owner changed at a ledger boundary | One `WRONG_CUSTOMER` finding against the previous owner |
| Mixed faults | `MISSING`, `WRONG_AMOUNT`, `WRONG_ASSET`, `ORPHAN_CREDIT` |
| Duplicate posting | `DUPLICATE` |
| Registry conflict | `CONFLICT` |
| Simulated RPC outage | `INCOMPLETE` — no sign-off on the unread ledger range |
| Correct journal | `CLEAN` |

## How to run

Prerequisites: Node.js 20 or newer. The recorded demo does not require a wallet, credentials or an RPC connection.

```bash
git clone https://github.com/hanifhiros/creditdiff.git
cd creditdiff
npm ci
npm run demo
```

| Command | Purpose |
| --- | --- |
| `npm run check` | ESLint, TypeScript checkJs and unit/rule tests |
| `npm run benchmark` | Deterministic synthetic benchmark |
| `npm run gate -- clean` / `npm run gate -- swap` | Demonstrate CI pass and block behavior |
| `npm run build` | Build `dist/index.html` and the lightweight standalone `dist/CreditDiff_Neon_Studio.html` |
| `npm run verify:testnet` | Re-read the recorded Testnet window via live RPC (subject to retention) |
| `npm run fixtures` | Regenerate demo cases from the raw captures |
| `npm run seed:testnet` | Create fresh Testnet evidence (requires Stellar CLI and Rust) |
| `npm run deploy` | Build and deploy to the configured Cloudflare Workers account; requires authorized Cloudflare credentials |

### Audit your own data

Select **Audit your files**, provide a scope, import the owner registry and credit journal CSVs, then select **Run audit**. The current data limits and schema are documented below. For the equivalent command-line workflow:

```bash
node src/cli/audit.mjs --scope fixtures/scope_testnet.json \
  --registry fixtures/assignments.csv --journal fixtures/credits_swapped.csv

node src/cli/audit.mjs --replay creditdiff-report.json \
  --registry fixtures/assignments.csv --journal fixtures/credits_correct.csv
```

The first command writes the JSON and CSV report; the second re-audits the frozen snapshot and lists changes. `--rpc URL` (or `RPC_URL`) overrides the public endpoint. Exit codes: `0` CLEAN, `1` ISSUES, `2` INCOMPLETE or invalid input, `3` WAITING.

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
web/          Neon Studio UI (HTML, CSS, Canvas motion and audit controls)
  flow.js       interactive orbit, journal routing and benchmark animation
  app.js        audit setup, scenarios, report interaction and exports
dist/         hosted build and standalone offline demo
contracts/    the test vault (Soroban, Rust): receives W… deposits, only its operator can withdraw
scripts/      build, seed-testnet.mjs (creates the testnet evidence), benchmark.mjs
fixtures/     testnet capture and ids, demo scopes, synthetic registries and journals (make_fixtures.mjs)
test/         node:test suites, including the spec's CD01–CD10 cases
docs/         testnet evidence, benchmark, market notes and interview kit
```

The reader freezes the window `[ledger_start, ledger_end]` once: it checks the RPC's network
passphrase and retention (`getHealth`), reads 500-ledger chunks with an exclusive `endLedger`, follows
the response cursor, retries each page three times, and records every unreadable range rather than
shifting the window. An event id that comes back with different content is a conflict. A credit
event that cannot be decoded makes the read incomplete.

## Product opportunity and limitations

Potential users are deposit operations, reconciliation and integration teams at exchanges, custodial wallets and Stellar payment platforms. [Market notes](docs/MARKET.md), [interview kit](docs/interviews/README.md) and [pilot plan](docs/pilot/README.md) distinguish measured results from business hypotheses.

Built during Stellar Hacks: Full Orbit (December 2026). Current limitations:

- **Synthetic books.** Registries and journals are fabricated test data; no operator data has been
  audited yet, and user interviews and the pilot have not happened. The plan and
  interview kit are in [docs/MARKET.md](docs/MARKET.md).
- **One deposit address and one asset per scope.** A portfolio can audit up to 20 independent scopes; partner-specific adapters are not implemented, and journals must use the documented columns.
- **Numeric ids only.** Memo IDs, M… and W… ids are supported; deposits identified by a text or hash memo
  are reported as needing manual attribution.
- **Main-thread engine.** The browser audit runs on the main thread; large files may temporarily block the interface. Live reads can be cancelled.
- **RPC retention.** Testnet RPC keeps about seven days; older windows need the recorded snapshot, an
  archive RPC (`--rpc`), or fresh evidence from `npm run seed:testnet`.
- **Mainnet** is supported by the reader (default RPC `https://mainnet.sorobanrpc.com`) but has only
  been exercised on testnet.

## Project evidence

- [Source repository](https://github.com/hanifhiros/creditdiff)
- [Testnet evidence and captured events](docs/TESTNET_EVIDENCE.md)
- [Benchmark code and results](docs/BENCHMARK.md)
- [Market research and validation plan](docs/MARKET.md)

The Testnet events are real; the demo registry, journal and benchmark are synthetic. CreditDiff is a Testnet prototype, not a production deployment or market-validated product.

## License

[MIT](LICENSE)
