# Stellar Hacks: Full Orbit — release checklist

## Judge-facing message

CreditDiff is a read-only deposit attribution audit for Stellar. It catches the hidden failure where the amount and customer balances agree but the events are booked to the wrong people. It compares SAC transfer events, an independent historical owner registry, and posted journal entries. It supports memo-ID hot wallets and muxed accounts (M) as well as muxed vault addresses (W). A corrected journal can be re-audited against the exact same snapshot, with linked finding changes and downloadable evidence.

## Reproduce

1. Download the standalone [Neon Studio demo](../dist/CreditDiff_Neon_Studio.html) and open it in a browser, or clone the repository containing v2.2.0 with authorized access.
2. Node.js 20+: npm ci, then npm run check and npm run build.
3. npm run demo. Open http://localhost:8000 and select **Run demo audit**. The landing page also links to a 60-second animated [demo film](https://youtu.be/559BXl7lllo) and the Swapped/Corrected interactive visualization.
4. Expect 5 deposits, 1,300 CRED on-chain and booked, two WRONG_CUSTOMER findings, 400 CRED affected and every customer balance equal.
5. Open a finding to see the registry line, posted row, event reference and StellarExpert link. Re-audit corrected demo: 5 matches, 2 resolved, 0 findings.
6. Re-read from testnet while the window remains in public RPC retention. To verify the live CLI: npm run verify:testnet.
7. Explore the XLM hot-wallet scenario and the ownership handover at the ledger boundary. The simulated RPC outage must remain INCOMPLETE.
8. npm run benchmark: 10,000 synthetic deposits; exact labels and false positives are reported.

Real Testnet IDs and transactions are recorded in [TESTNET_EVIDENCE.md](TESTNET_EVIDENCE.md). The registry and journal in the demo are synthetic. Benchmark data and RPC outage are simulated. No claimed mainnet pilot or customer interviews.

## Before the deadline

- Verify the actual repository URL works while signed out. The configured source repository is https://github.com/hanifhiros/creditdiff. Verify its visibility before submission. The Neon Studio source and offline build have been committed to the repository. Confirm that judges can access it before submitting.
- Deploy this exact revision to the hosted demo with npm run deploy using the owner's configured Cloudflare account. Verify the home shows the Neon Studio landing page, animated orbit, Swapped/Corrected trace and a working YouTube demo link. Do not claim deployment until verified.
- Check there are no private keys, tokens or customer records in the public repository.
- Use the [60-second animated demo](https://youtu.be/559BXl7lllo) via YouTube (verify that the link is accessible to signed-out judges), and include the documented contract/transaction evidence.
- Log any actual operator pilot results in docs/interviews/LOG.md. Do not fabricate results.
- Submit the project before the official DoraHacks deadline. See https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules.

## Limitations

An audit can only establish correctness within its selected scope and input data. Saved snapshots are not signed or authenticated independently. Live reading confirms chain evidence, subject to RPC retention and availability. Registry independence is an operational prerequisite. No custody or automatic balance changes are performed. Pseudonymized customer references do not remove identifiers embedded in arbitrary row IDs, filenames or free text; inspect exports before sharing.


### v2.3 judge-facing enhancements
Judge mode walks through swapped attribution, transaction evidence, corrected replay and a locally verified SHA-256 evidence certificate. Independent live RPC verification compares canonical deposits and reports unavailable/incomplete coverage honestly. Portfolio mode checks separate CRED and XLM scopes without combining asset values. An exchange adapter and repeatable stress tests extend the existing proof. No completed operator interviews or commercial adoption are claimed.
