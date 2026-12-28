# Market: who needs CreditDiff, and what is still unproven

**Status:** hypotheses backed by public sources and a synthetic benchmark. No operator has been interviewed yet;
[interviews/](interviews/) holds the script and the log to fill in. Claims below are labelled as *sourced*,
*measured* (in this repo) or *hypothesis*.

## The problem, in the operator's words

Every Stellar platform that holds many customers' funds in one place has to turn "money arrived at our address"
into "credit customer X". Two models exist, and CreditDiff audits both:

| Model | How the customer is identified | Who uses it |
| --- | --- | --- |
| **Hot wallet + memo ID** (or its M… address) | memo ID on a classic payment to one shared G… account | most exchanges and custodial wallets today. *Sourced:* Kraken: “all Kraken accounts share the same XLM deposit address… the memo determines which account”; missing it “will lead to significant delays… and can be irretrievable in certain cases” ([Kraken support](https://support.kraken.com/articles/360000184543-memo-for-stellar-lumens-xlm-deposits)). Kraken has accepted M… addresses since December 2022 (same page). |
| **Vault contract + W… addresses** | muxed contract address (CAP-0084, Protocol 30) | new Soroban-native platforms: one contract, one id per user |

Since [CAP-0067](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0067.md), both arrive as the same
Stellar Asset Contract `transfer` event with the customer id in `to_muxed_id`, so one reader covers both — shown on
testnet in [TESTNET_EVIDENCE.md](TESTNET_EVIDENCE.md).

What goes wrong between that event and the ledger of customer balances:

- **The id is lost or never sent.** Deposits without a memo are the best-known Stellar support ticket. *Sourced:*
  [Kraken](https://support.kraken.com/articles/360000184543-memo-for-stellar-lumens-xlm-deposits),
  [Ledger support](https://support.ledger.com/article/115003797194-zd). [SEP-29](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0029.md)
  exists because senders keep omitting memos, and it is only a client-side check.
- **The id is attributed to the wrong customer.** An import job, an indexer change or a recycled id credits
  someone else. *Hypothesis:* this happens and goes unnoticed because the totals still balance.
- **Amounts, assets and duplicates.** Fees taken at booking, look-alike assets (same code, other issuer), retried
  imports. *Hypothesis.*

Why existing checks miss the second kind: a totals check passes every swap, and a per-customer balance check passes
every equal-amount swap. *Measured* on 10,000 synthetic deposits with 225 planted faults: totals pass all 100 swaps,
balances miss 48 of 50 equal-amount swaps, CreditDiff names all 225 with zero false positives on the reproducible synthetic benchmark ([BENCHMARK.md](BENCHMARK.md)).

## Who buys it

| Role | Job | What they get |
| --- | --- | --- |
| Deposit operations lead at an exchange, custodial wallet or payment app | close the day's deposits; work the "my deposit is missing" queue | one list of deposits needing action, each with the on-chain evidence, the registry owner and the journal rows |
| Finance / reconciliation | sign off that the books match the chain | a deterministic report with input hashes that can be re-run after a correction |
| Integration engineer | change the indexer or importer without breaking attribution | the same audit as a CLI in CI, with exit codes |

*Hypothesis:* the first buyers are small and mid-size Stellar exchanges and wallets without an in-house
reconciliation team, and new Soroban vault platforms that want an independent check before mainnet.

## Alternatives today

| Alternative | Limitation CreditDiff addresses |
| --- | --- |
| Spreadsheet: export payments from an explorer, VLOOKUP against the journal | manual, by total or by customer; equal swaps and recycled ids slip through; no record of what was compared |
| The operator's own indexer | it is the component that made the booking: checking it against itself is circular (spec A5) |
| Block explorers (StellarExpert, etc.) | one transaction at a time; no notion of the operator's registry or journal |
| MuxPort and similar projects (see the [design spec](design/spec.md), section 04) | recompute the operator's journal from events; CreditDiff instead checks an *independent* registry, with history, against whatever journal the operator already has, and works without installing anything in the vault |

## Why the timing works

- Protocol 30 brings W… addresses (CAP-0084) and with them a new generation of pooled-deposit contracts.
- CAP-0067 put classic payments and contract transfers into one event stream, so a single, read-only reader now
  covers memo-ID hot wallets as well — no Horizon payment-history scraping.
- The audit needs no keys, no hosting and no data sharing: it runs in the operator's browser. That removes the
  usual procurement objections to a new finance tool.

## Business model (hypothesis)

1. **Free and open source:** the browser app and CLI, as here.
2. **Paid:** scheduled audits with alerting, journal adapters for specific back-office exports, multi-address and
   multi-asset runs, and an attestation report (signed digest of the inputs and findings) for auditors.

## Pilot plan (from the spec, A12)

| Step | Activity | Signal to continue |
| --- | --- | --- |
| Find users | contact 3–5 exchanges, wallets or payment apps on Stellar; ask about their last deposit investigation | they can describe a real mis-credit or missing-memo case and who handled it |
| Compatibility | ask for an anonymized journal header and how they keep the memo-ID table | two independent sources exist (registry and journal); if only a hash, prioritise a column adapter |
| Paired test | give the same batch with hidden faults to their team (manual) and to CreditDiff; record time and errors | every planted case found, no false accusations on clean rows |
| Buying signal | offer a free local audit of a real batch; ask about recurring audits and integrations | commitment to re-run on the next batch beats praise |

Run the interviews with [interviews/README.md](interviews/README.md) and log them in
[interviews/LOG.md](interviews/LOG.md). Use the ready-to-run [pilot kit](pilot/README.md) for a short paired evaluation. No interviews or pilots have been claimed as completed.


## Public-source validation update (28 December 2026)

| Source | Confirmed observation | Implication (not customer validation) |
|---|---|---|
| [Stellar developer guide](https://developers.stellar.org/docs/build/guides/transactions/pooled-accounts-muxed-accounts-memos) | Custodial operators commonly pool addresses and map deposits to internal users with memos or muxed accounts. | Independent attribution reconciliation is a relevant control. |
| [Kraken XLM memo guide](https://support.kraken.com/articles/360000184543-memo-for-stellar-lumens-xlm-deposits) | Shared XLM address, numeric memos, delayed credit when missing; M-address support also exists. | Both classic and muxed flows merit testing. |
| [Coinbase tag/memo guide](https://help.coinbase.com/en/coinbase/trading-and-funding/sending-or-receiving-cryptocurrency/destination-tag-memo-faq) | Distinct customer routing is required for shared addresses; invalid tags can delay or prevent credit. | On-chain finality is separate from correct internal booking. |
| [Kraken recovery guide](https://support.kraken.com/in/articles/crypto-assets-deposit-recovery) | Deposit recovery includes wrong or missing tags and manually handled hot-wallet deposits. | A structured audit trail may reduce investigation effort. |

These sources establish routing and recovery risk; they do **not** establish incidence of equal-amount swaps, market size, willingness to pay or actual product adoption. CreditDiff's planted swap scenario demonstrates a plausible detection gap, not a documented incident at these companies.

Hypothetical operational model: if a team spends 20 minutes per investigation and performs 30 investigations per month, that is 10 staff-hours/month. If an audit reduced each to 5 minutes, the modeled savings would be 7.5 hours/month. Inputs are illustrative only; measure actual resolution time in a pilot. No revenue, customer or adoption claim.
