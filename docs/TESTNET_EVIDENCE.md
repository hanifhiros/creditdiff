# Testnet evidence

Everything below was created for this project on **Stellar testnet** (Protocol 30) by
[`scripts/seed-testnet.mjs`](../scripts/seed-testnet.mjs). This file is generated from
[`fixtures/testnet.json`](../fixtures/testnet.json); the raw RPC captures are
[`fixtures/events_testnet.json`](../fixtures/events_testnet.json) and
[`fixtures/events_exchange.json`](../fixtures/events_exchange.json).

CreditDiff audits both ways Stellar platforms attribute pooled deposits today. Either way the SAC
`transfer` event names the pooled address as `to` and carries the customer id as `to_muxed_id`.

## 1. Vault contract with muxed (W…) deposit addresses

| | |
| --- | --- |
| Vault contract | [`CCPX2IDAULKB3FL63NFNP4A3HHTBEX72OAYQSNSRHOTGK7NTBEYG7UIP`](https://stellar.expert/explorer/testnet/contract/CCPX2IDAULKB3FL63NFNP4A3HHTBEX72OAYQSNSRHOTGK7NTBEYG7UIP), built from [`contracts/vault`](../contracts/vault/src/lib.rs), deployed in [`35fd7e40…a759db`](https://stellar.expert/explorer/testnet/tx/35fd7e4067abe8db2adba468987fcde3199839113df07d3dfadc83a1f4a759db) |
| Vault operator | [`GDOSDDAXMSPX6QP24TLUTRS34RERX5UNCUWGG2R4XYG34R7GJSUNOGQZ`](https://stellar.expert/explorer/testnet/account/GDOSDDAXMSPX6QP24TLUTRS34RERX5UNCUWGG2R4XYG34R7GJSUNOGQZ), the only account that can withdraw |
| Asset | `CRED:GCLKUIQT7LK5N4X4IFNHAUS6J3V67X3RRAVDAKS6B5PWHV4BKRTAXS4J` |
| Asset contract (SAC) | [`CDFDXULDZDUNRFBANUKKBDJG6TKU6XAY6VUWVXEXCWIFNTSGYM4DMRN2`](https://stellar.expert/explorer/testnet/contract/CDFDXULDZDUNRFBANUKKBDJG6TKU6XAY6VUWVXEXCWIFNTSGYM4DMRN2) |
| Depositor | [`GDBNBPM222NAZVNJ2ZB4ILBKLHKK2LH5RO2BOKQEP4P5A5JVW3WGUH5O`](https://stellar.expert/explorer/testnet/account/GDBNBPM222NAZVNJ2ZB4ILBKLHKK2LH5RO2BOKQEP4P5A5JVW3WGUH5O) |
| Audit window | ledgers 6434098–6434108 |

| mux id | Deposit address | Amount | Ledger | Transaction |
| --- | --- | --- | --- | --- |
| 1001 | `WCPX2IDAUL…D5E3IY` | 500 CRED | 6434103 | [`48442801…e0d052`](https://stellar.expert/explorer/testnet/tx/484428010beacabe3f482be389f5adc7423363748eaefc4bbac4d216f2e0d052) |
| 1002 | `WCPX2IDAUL…D5JK3Y` | 200 CRED | 6434104 | [`3905ea0e…d7827e`](https://stellar.expert/explorer/testnet/tx/3905ea0ebdc1bc17f4a2659e5a40919bbbad20bacfb2b9e2591debe5cdd7827e) |
| 1003 | `WCPX2IDAUL…D5N2KY` | 200 CRED | 6434105 | [`01e71af7…cdce59`](https://stellar.expert/explorer/testnet/tx/01e71af7e271c51a816f38309abac4e77cee84a299a957f6e683d58a3bcdce59) |
| 1004 | `WCPX2IDAUL…D5SJ5Y` | 200 CRED | 6434106 | [`1c147ba5…a044d1`](https://stellar.expert/explorer/testnet/tx/1c147ba5e51efb085ac14f3935322810c126bab475c1e69275171087a4a044d1) |
| 1005 | `WCPX2IDAUL…D5WZMY` | 200 CRED | 6434107 | [`98f771f8…9216bb`](https://stellar.expert/explorer/testnet/tx/98f771f84994dd298c714fcfa858cad7b41f091f9f45e83f131a90d5629216bb) |

The window also holds two CRED events that are not vault deposits: the issuer's mint to the depositor and
the operator's withdrawal of 1 CRED ([`46df165f…443a8d`](https://stellar.expert/explorer/testnet/tx/46df165f84e7832b81f111de5742d914ebe2ba16c2b1801550b55ada64443a8d)). The reader asks RPC only for transfers
*to* the vault, so neither reaches the audit.

**The vault's guard.** [`contracts/vault`](../contracts/vault/src/lib.rs) stores its operator at deployment and
`withdraw` calls `operator.require_auth()`. The seed script exercises both sides: the operator's withdrawal
above succeeds; the same call sourced by the depositor fails because it cannot carry the operator's
authorization. `cargo test` in `contracts/vault` checks both in the Soroban test environment.

## 2. Exchange hot wallet with memo IDs (classic payments, native XLM)

Most exchanges still take deposits on one account and tell each customer a memo ID. Since CAP-0067 the
native asset's SAC emits a `transfer` event for every classic payment, with the memo ID (or the M… address id)
as `to_muxed_id` — so the same audit applies without any contract.

| | |
| --- | --- |
| Hot wallet | [`GDNDGUWGDCS5UBOLOG6UGOWJUFY642EB2S3OVGW7347CGT5USTSM6GWA`](https://stellar.expert/explorer/testnet/account/GDNDGUWGDCS5UBOLOG6UGOWJUFY642EB2S3OVGW7347CGT5USTSM6GWA) |
| Asset | XLM, native SAC [`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`](https://stellar.expert/explorer/testnet/contract/CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC) |
| Audit window | ledgers 6434108–6434113 |

| Customer id | Sent as | Amount | Ledger | Transaction |
| --- | --- | --- | --- | --- |
| 2001 | memo ID | 25 XLM | 6434109 | [`d52e5fcd…bf152e`](https://stellar.expert/explorer/testnet/tx/d52e5fcdb2500a0e6da29af7f077437f6c80cbc2de903fc92b2ccd74a9bf152e) |
| 2002 | memo ID | 40 XLM | 6434110 | [`2deaea5a…d7800a`](https://stellar.expert/explorer/testnet/tx/2deaea5ad72dce519e496d9459f11279afaa14c4115f62644c797ec88ad7800a) |
| 2003 | M… address | 40 XLM | 6434111 | [`a80d3194…33ddab`](https://stellar.expert/explorer/testnet/tx/a80d31940275582b97e0fcee1db5beeff851e6438406ff70dd7b38235e33ddab) |
| 2004 | memo ID | 15 XLM | 6434112 | [`2956614a…a49649`](https://stellar.expert/explorer/testnet/tx/2956614adadf24f00f2a98567b901e2f958fdd3ce9969755724bcd6053a49649) |
| — | **no memo** | 10 XLM | 6434113 | [`4f517b6a…040445`](https://stellar.expert/explorer/testnet/tx/4f517b6a2ce755f9d212eedb3f2dc5bee8e0bbc7c02f8a75eca0b05866040445) |

The last payment carries no memo: the deposit every exchange support desk knows. CreditDiff reports it as
needing manual attribution instead of guessing.

## What is real and what is synthetic

- **Real:** the accounts, contracts and transactions above, and the raw event captures.
- **Synthetic:** the owner registries and credit journals in `fixtures/*.csv`. They describe fictional
  operators, and each breaks one rule on purpose (see [`fixtures/make_fixtures.mjs`](../fixtures/make_fixtures.mjs)).
- **Simulated:** the "RPC outage" demo case drops ledgers 6434106–6434108 from the recorded snapshot.

## Verify it yourself

```bash
npm run verify:testnet    # live read of the vault window, audited against the correct journal: CLEAN
```

The audit id is a digest of the inputs, so a live read that returns the same events as the recording gives
the same id as the offline demo. In the browser, run any demo case and press **Re-read from testnet**.

## Fresh evidence

Testnet RPC keeps about seven days of events (`oldestLedger` in `getHealth`). After that a live read reports
the window as missing and the run is `INCOMPLETE`; the recorded snapshots keep the demo working. To create
new evidence with your own accounts (requires the [Stellar CLI](https://developers.stellar.org/docs/tools/cli)
and Rust with the `wasm32v1-none` target):

```bash
npm run seed:testnet   # new accounts, asset, vault, deposits; rewrites fixtures/testnet.json and this file
npm run fixtures       # rebuild the demo scopes and journals from the new captures
npm test
```

## v2.3 independent live verification (28 December 2026)

A fresh read of the recorded CRED ledger scope via Stellar Testnet RPC returned five deposits, complete coverage, zero missing ranges and zero decode errors. The canonical sorted deposit SHA-256 matched the recorded deposit SHA-256:

`5a6c988c0be0c88d2104f4b9baadb15e319ee7893846e8d6a6223307f4aaf02b`

This confirms the recorded on-chain deposit set at the time of this check. It does not validate the synthetic owner registry or journal. RPC retention can expire; subsequent reads may return INCOMPLETE or unavailable. The Judge Mode UI and compareLive tests enforce the distinction.
