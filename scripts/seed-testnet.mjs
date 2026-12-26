/**
 * seed-testnet.mjs — creates CreditDiff's own testnet evidence from scratch.
 *
 *   npm run seed:testnet        (needs the Stellar CLI, `stellar`, and Rust for the vault build)
 *
 * Two deposit models, both attributed by the `to_muxed_id` field of SAC transfer events:
 *
 *  Vault (CAP-0084, W… addresses)
 *   1. Generates and Friendbot-funds issuer, payer and operator accounts.
 *   2. Issues CRED, opens the payer's trustline, pays them 10,000 CRED, deploys CRED's SAC.
 *   3. Deploys the vault (contracts/vault), whose only withdrawal path needs the operator.
 *   4. Sends five SAC transfers to the vault's muxed addresses W…(1001–1005).
 *   5. Withdraws 1 CRED as the operator, and checks that the payer cannot.
 *
 *  Exchange hot wallet (classic payments: memo ID or M… address)
 *   6. Funds an exchange account and pays it XLM with memo IDs 2001, 2002 and 2004, to its
 *      M… address with id 2003, and once without any memo (the classic support ticket).
 *
 * Then it reads the events back through Stellar RPC and writes fixtures/testnet.json (public ids
 * and hashes), the raw captures fixtures/events_testnet.json and fixtures/events_exchange.json,
 * and docs/TESTNET_EVIDENCE.md. Secret keys stay in the Stellar CLI keystore (~/.config/stellar).
 * Run `npm run fixtures` afterwards to rebuild the demo from the new captures.
 */
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { muxedContractAddress, strkeyDecode, strkeyEncode } from '../src/core/strkey.js';
import { rpcCall, RPC_URLS, eventFilters } from '../src/reader/rpc.js';
import { decodeEvent } from '../src/reader/decode.js';
import { renderEvidence } from './evidence-doc.mjs';

const NETWORK = 'testnet';
const RPC = process.env.RPC_URL ?? RPC_URLS.testnet;
const CODE = 'CRED';
const VAULT_DEPOSITS = [[1001, 500], [1002, 200], [1003, 200], [1004, 200], [1005, 200]];
// [memo or M… id, XLM, how it is sent]; null = no memo at all
const EXCHANGE_DEPOSITS = [[2001, 25, 'memo'], [2002, 40, 'memo'], [2003, 40, 'muxed'], [2004, 15, 'memo'], [null, 10, 'none']];
const UNIT = 10_000_000n; // 7 decimals
const root = new URL('../', import.meta.url);

/** Runs the Stellar CLI; returns stdout and the hash of the transaction it submitted, if any. */
const run = (args, input) => {
  console.log(`$ stellar ${args.join(' ')}`);
  const res = spawnSync('stellar', args, { cwd: root, encoding: 'utf8', input });
  process.stderr.write(res.stderr);
  return { ok: res.status === 0, out: res.stdout.trim(), tx: res.stderr.match(/\/tx\/([0-9a-f]{64})/)?.[1] ?? null };
};
const stellar = (...args) => {
  const res = run(args);
  if (!res.ok) throw new Error(`stellar ${args[0]} ${args[1]} failed`);
  return res;
};
const pipe = (args, input) => {
  const res = run(args, input);
  if (!res.ok) throw new Error(`stellar ${args.join(' ')} failed`);
  return res.out;
};
const net = ['--network', NETWORK];
const latest = async () => (await rpcCall(RPC, 'getLatestLedger')).sequence;

/** Classic payment with a MEMO_ID: the CLI has no memo flag, so set it in the envelope before signing. */
function payWithMemo(source, destination, amount, memoId) {
  const unsigned = stellar('tx', 'new', 'payment', '--source', source, '--destination', destination, '--amount', String(amount), ...net, '--build-only').out;
  const envelope = JSON.parse(pipe(['xdr', 'decode', '--type', 'TransactionEnvelope', '--output', 'json'], unsigned));
  envelope.tx.tx.memo = { id: String(memoId) };
  const withMemo = pipe(['xdr', 'encode', '--type', 'TransactionEnvelope'], JSON.stringify(envelope));
  pipe(['tx', 'send', ...net], pipe(['tx', 'sign', '--sign-with-key', source, ...net], withMemo));
}

/** All events matching `filters` in [from, to], following the cursor. */
async function capture(filters, from, to) {
  const events = [];
  /** @type {any} */
  let params = { startLedger: from, endLedger: to + 1, filters, pagination: { limit: 1000 } };
  for (;;) {
    const res = await rpcCall(RPC, 'getEvents', params);
    events.push(...res.events.filter((e) => e.ledger <= to));
    if (res.events.length < 1000 || res.events.at(-1).ledger > to) return events;
    params = { filters, pagination: { cursor: res.cursor, limit: 1000 } };
  }
}

const keys = {};
for (const role of ['issuer', 'payer', 'operator', 'exchange']) {
  stellar('keys', 'generate', `creditdiff-${role}`, ...net, '--fund', '--overwrite');
  keys[role] = stellar('keys', 'address', `creditdiff-${role}`).out;
}

// ---- Vault: W… deposits into our own contract
const asset = `${CODE}:${keys.issuer}`;
const vaultStart = await latest();
stellar('tx', 'new', 'change-trust', '--source', 'creditdiff-payer', '--line', asset, ...net);
stellar('tx', 'new', 'payment', '--source', 'creditdiff-issuer', '--destination', keys.payer,
  '--asset', asset, '--amount', String(10_000n * UNIT), ...net);
const sac = stellar('contract', 'asset', 'deploy', '--asset', asset, '--source', 'creditdiff-issuer', ...net).out;
stellar('contract', 'build', '--manifest-path', 'contracts/vault/Cargo.toml');
const deployed = stellar('contract', 'deploy', '--wasm', 'contracts/vault/target/wasm32v1-none/release/creditdiff_vault.wasm',
  '--source', 'creditdiff-operator', ...net, '--', '--operator', keys.operator);
const vault = deployed.out;
for (const [mux, amount] of VAULT_DEPOSITS) {
  stellar('contract', 'invoke', '--id', sac, '--source', 'creditdiff-payer', ...net, '--',
    'transfer', '--from', keys.payer, '--to', muxedContractAddress(vault, mux), '--amount', String(BigInt(amount) * UNIT));
}
// The vault's guard, on-chain: the operator can withdraw; the payer cannot authorize for them.
const withdraw = (source) => run(['contract', 'invoke', '--id', vault, '--source', source, ...net, '--',
  'withdraw', '--token', sac, '--to', keys.payer, '--amount', String(UNIT)]);
const withdrawal = withdraw('creditdiff-operator');
if (!withdrawal.ok || withdraw('creditdiff-payer').ok) throw new Error('vault guard did not behave as expected');
const vaultEnd = await latest();

// ---- Exchange hot wallet: XLM by memo ID, M… address, and one deposit without a memo
const xlmSac = stellar('contract', 'id', 'asset', '--asset', 'native', ...net).out;
const exchangeStart = await latest();
for (const [id, xlm, how] of EXCHANGE_DEPOSITS) {
  const amount = BigInt(xlm) * UNIT;
  if (how === 'memo') payWithMemo('creditdiff-payer', keys.exchange, amount, id);
  else {
    const destination = how === 'muxed' ? strkeyEncode('muxedAccount', strkeyDecode(keys.exchange).payload, BigInt(id)) : keys.exchange;
    stellar('tx', 'new', 'payment', '--source', 'creditdiff-payer', '--destination', destination, '--amount', String(amount), ...net);
  }
}
const exchangeEnd = await latest();

// ---- Read everything back, exactly as RPC returns it
const vaultEvents = await capture([{ type: 'contract', contractIds: [sac] }], vaultStart, vaultEnd);
const exchangeScope = { vault: keys.exchange, sac: xlmSac };
const exchangeEvents = await capture(eventFilters(exchangeScope), exchangeStart, exchangeEnd);
const byId = (events) => new Map(events.map((e) => [String(decodeEvent(e).mux_id), e]));
const vaultById = byId(vaultEvents);
const exchangeById = byId(exchangeEvents);

const evidence = {
  network: NETWORK,
  rpc_url: RPC,
  accounts: keys,
  vault: {
    contract: vault, asset, sac, ledger_start: vaultStart, ledger_end: vaultEnd,
    deploy_tx: deployed.tx, operator_withdrawal_tx: withdrawal.tx,
    deposits: VAULT_DEPOSITS.map(([mux, amount]) => ({
      id: String(mux), address: muxedContractAddress(vault, mux), amount: `${amount} ${CODE}`,
      tx_hash: vaultById.get(String(mux))?.txHash, ledger: vaultById.get(String(mux))?.ledger,
    })),
  },
  exchange: {
    account: keys.exchange, asset: 'native', sac: xlmSac, ledger_start: exchangeStart, ledger_end: exchangeEnd,
    deposits: EXCHANGE_DEPOSITS.map(([id, xlm, how]) => {
      const evt = exchangeById.get(String(id));
      return { id: id === null ? null : String(id), via: how, amount: `${xlm} XLM`, tx_hash: evt?.txHash, ledger: evt?.ledger };
    }),
  },
};
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
await writeFile(new URL('fixtures/testnet.json', root), json(evidence));
await writeFile(new URL('fixtures/events_testnet.json', root), json({ events: vaultEvents }));
await writeFile(new URL('fixtures/events_exchange.json', root), json({ events: exchangeEvents }));
await writeFile(new URL('docs/TESTNET_EVIDENCE.md', root), renderEvidence(evidence));
console.log(`\nVault ${vault}: ${vaultEvents.length} events; exchange ${keys.exchange}: ${exchangeEvents.length} deposits.`);
