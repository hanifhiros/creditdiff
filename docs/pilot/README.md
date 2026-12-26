# CreditDiff operator pilot — 15 minutes

Status: ready to run. No participants or results have been claimed yet.

## Goal

Validate whether a deposit operations or reconciliation engineer can use CreditDiff and its evidence to identify a mis-credit that a balance check misses. The pilot uses real recorded Testnet transfers and a synthetic journal. No production customer data or credentials are required.

## Before the session

- Ask the participant for consent to record only anonymous role, workflow and timing. No names or account IDs.
- Ask whether registry and journal exports are independent, and whether they use memo IDs, M addresses or W addresses.
- Share the sample ledger window and CSVs from this repository. Do not reveal the answer key.
- Ask them to use their current workflow first (totals, per-customer balances, or row matching). Set a three-minute limit.
- Record the exact method, time and deposit references they identify; do not coach them. Then let them run CreditDiff in their browser with the same inputs.

## Inputs

Use `fixtures/demo_scope.json`, `fixtures/assignments.csv` and `fixtures/credits_equal_swap.csv`. Load scope JSON, select registry and journal CSV, then Run audit. A second participant can instead use the exchange case with `fixtures/exchange_scope.json`, `fixtures/exchange_registry.csv`, and `fixtures/exchange_journal.csv`. Run on a laptop or mobile device. Explain that the scope's embedded snapshot is a recorded RPC read; offer a live re-read if the ledger is still in RPC retention.

## Measure

- Exact correct references found and incorrect references flagged by each method.
- Time from receiving files to identifying the correct owner and exporting an actionable finding.
- Whether the operator can explain why all customer balances can agree while events are misattributed.
- Whether a real independent registry and journal can be exported. What fields are missing?
- Ease of use from 1 (difficult) to 5 (easy); ask one concrete improvement.
- Ask whether they would run this on their next batch, and why. A statement of interest is not a pilot commitment.

Use [result-template.csv](result-template.csv) and [interview log](../interviews/LOG.md). Report only the actual measured results. Leave unknown values empty.

The study is exploratory and the synthetic case does not establish frequency of real incidents, market demand, or production accuracy.

## Facilitator answer key (keep separate during manual stage)

Vault equal swap: ledger 6434106 / mux 1004 should be acct_delta but is posted to acct_echo; ledger 6434107 / mux 1005 should be acct_echo but is posted to acct_delta. Each is 200 CRED. All balances match; two defects. Corrected file: fixtures/credits_correct.csv.

Exchange: two 40 XLM transfers are posted to the wrong owners; one 10 XLM transfer has no memo and requires manual attribution. Corrected journal: fixtures/exchange_journal_fixed.csv. The no-memo case remains open.
