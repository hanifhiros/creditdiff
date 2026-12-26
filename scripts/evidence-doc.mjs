import { pathToFileURL } from 'node:url';
/**
 * evidence-doc.mjs — renders docs/TESTNET_EVIDENCE.md from fixtures/testnet.json.
 * Called by seed-testnet.mjs; run on its own to re-render: node scripts/evidence-doc.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';

const explorer = (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`;
const tx = (hash) => (hash ? `[\`${hash.slice(0, 8)}…${hash.slice(-6)}\`](${explorer('tx', hash)})` : '—');
const contract = (id) => `[\`${id}\`](${explorer('contract', id)})`;
const account = (id) => `[\`${id}\`](${explorer('account', id)})`;

/** @param {any} e the parsed fixtures/testnet.json */
export function renderEvidence(e) {
  const { vault: v, exchange: x, accounts: a } = e;
  const outageFrom = v.deposits[3].ledger;
  return `# Testnet evidence

Everything below was created for this project on **Stellar testnet** (Protocol 30) by
[\`scripts/seed-testnet.mjs\`](../scripts/seed-testnet.mjs). This file is generated from
[\`fixtures/testnet.json\`](../fixtures/testnet.json); the raw RPC captures are
[\`fixtures/events_testnet.json\`](../fixtures/events_testnet.json) and
[\`fixtures/events_exchange.json\`](../fixtures/events_exchange.json).

CreditDiff audits both ways Stellar platforms attribute pooled deposits today. Either way the SAC
\`transfer\` event names the pooled address as \`to\` and carries the customer id as \`to_muxed_id\`.

## 1. Vault contract with muxed (W…) deposit addresses

| | |
| --- | --- |
| Vault contract | ${contract(v.contract)}, built from [\`contracts/vault\`](../contracts/vault/src/lib.rs), deployed in ${tx(v.deploy_tx)} |
| Vault operator | ${account(a.operator)}, the only account that can withdraw |
| Asset | \`${v.asset}\` |
| Asset contract (SAC) | ${contract(v.sac)} |
| Depositor | ${account(a.payer)} |
| Audit window | ledgers ${v.ledger_start}–${v.ledger_end} |

| mux id | Deposit address | Amount | Ledger | Transaction |
| --- | --- | --- | --- | --- |
${v.deposits.map((d) => `| ${d.id} | \`${d.address.slice(0, 10)}…${d.address.slice(-6)}\` | ${d.amount} | ${d.ledger} | ${tx(d.tx_hash)} |`).join('\n')}

The window also holds two CRED events that are not vault deposits: the issuer's mint to the depositor and
the operator's withdrawal of 1 CRED (${tx(v.operator_withdrawal_tx)}). The reader asks RPC only for transfers
*to* the vault, so neither reaches the audit.

**The vault's guard.** [\`contracts/vault\`](../contracts/vault/src/lib.rs) stores its operator at deployment and
\`withdraw\` calls \`operator.require_auth()\`. The seed script exercises both sides: the operator's withdrawal
above succeeds; the same call sourced by the depositor fails because it cannot carry the operator's
authorization. \`cargo test\` in \`contracts/vault\` checks both in the Soroban test environment.

## 2. Exchange hot wallet with memo IDs (classic payments, native XLM)

Most exchanges still take deposits on one account and tell each customer a memo ID. Since CAP-0067 the
native asset's SAC emits a \`transfer\` event for every classic payment, with the memo ID (or the M… address id)
as \`to_muxed_id\` — so the same audit applies without any contract.

| | |
| --- | --- |
| Hot wallet | ${account(x.account)} |
| Asset | XLM, native SAC ${contract(x.sac)} |
| Audit window | ledgers ${x.ledger_start}–${x.ledger_end} |

| Customer id | Sent as | Amount | Ledger | Transaction |
| --- | --- | --- | --- | --- |
${x.deposits.map((d) => `| ${d.id ?? '—'} | ${{ memo: 'memo ID', muxed: 'M… address', none: '**no memo**' }[d.via]} | ${d.amount} | ${d.ledger ?? '—'} | ${tx(d.tx_hash)} |`).join('\n')}

The last payment carries no memo: the deposit every exchange support desk knows. CreditDiff reports it as
needing manual attribution instead of guessing.

## What is real and what is synthetic

- **Real:** the accounts, contracts and transactions above, and the raw event captures.
- **Synthetic:** the owner registries and credit journals in \`fixtures/*.csv\`. They describe fictional
  operators, and each breaks one rule on purpose (see [\`fixtures/make_fixtures.mjs\`](../fixtures/make_fixtures.mjs)).
- **Simulated:** the "RPC outage" demo case drops ledgers ${outageFrom}–${v.ledger_end} from the recorded snapshot.

## Verify it yourself

\`\`\`bash
npm run verify:testnet    # live read of the vault window, audited against the correct journal: CLEAN
\`\`\`

The audit id is a digest of the inputs, so a live read that returns the same events as the recording gives
the same id as the offline demo. In the browser, run any demo case and press **Re-read from testnet**.

## Fresh evidence

Testnet RPC keeps about seven days of events (\`oldestLedger\` in \`getHealth\`). After that a live read reports
the window as missing and the run is \`INCOMPLETE\`; the recorded snapshots keep the demo working. To create
new evidence with your own accounts (requires the [Stellar CLI](https://developers.stellar.org/docs/tools/cli)
and Rust with the \`wasm32v1-none\` target):

\`\`\`bash
npm run seed:testnet   # new accounts, asset, vault, deposits; rewrites fixtures/testnet.json and this file
npm run fixtures       # rebuild the demo scopes and journals from the new captures
npm test
\`\`\`
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL('../', import.meta.url);
  const evidence = JSON.parse(await readFile(new URL('fixtures/testnet.json', root), 'utf8'));
  await writeFile(new URL('docs/TESTNET_EVIDENCE.md', root), renderEvidence(evidence));
}
