/**
 * make_fixtures.mjs — regenerates the demo scopes, registries and journals from the real
 * testnet captures written by scripts/seed-testnet.mjs. Deterministic: same input, same bytes.
 *
 *   node fixtures/make_fixtures.mjs
 *
 * Two demos (see docs/TESTNET_EVIDENCE.md):
 *  - vault:    five SAC transfers to muxed ids 1001–1005 of the project's vault contract
 *  - exchange: five XLM payments to a hot-wallet account, by memo ID, M… address and no memo
 * Registries and journals are synthetic, written to exercise one decision rule each; booking
 * times and the journal cutoff are derived from the deposits' close times.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { parseScope } from '../src/core/scope.js';
import { toSnapshot, matchesFilters } from '../src/reader/rpc.js';
import { strkeyEncode } from '../src/core/strkey.js';

const dir = new URL('./', import.meta.url);
const seed = JSON.parse(await readFile(new URL('testnet.json', dir), 'utf8'));
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');

/** A scope whose journal export closes an hour after its last deposit (well past the 15-minute deadline) and its snapshot. */
async function demo(captureFile, vault, sac, { ledger_start, ledger_end }) {
  const { events } = JSON.parse(await readFile(new URL(captureFile, dir), 'utf8'));
  const scope = {
    network: seed.network, vault, sac, ledger_start, ledger_end,
    cutoff: iso(Date.parse(events.at(-1).ledgerClosedAt) + 3600_000), sla_seconds: 900,
  };
  // Keep exactly what a live read returns: RPC is asked only for credits to the deposit address.
  const parsed = parseScope(scope);
  const snapshot = toSnapshot(parsed, events.filter((e) => matchesFilters(e, parsed)), { rpc_url: seed.rpc_url, pages: 1 });
  return { scope, snapshot };
}

const { scope: SCOPE, snapshot } = await demo('events_testnet.json', seed.vault.contract, seed.vault.sac, seed.vault);
const VAULT = SCOPE.vault;
const SAC = SCOPE.sac;
const [E1, E2, E3, E4, E5] = snapshot.deposits;
/** Booking time: five minutes after the deposit closed. */
const bookedAt = (e, extraSeconds = 0) => iso(Date.parse(e.closed_at) + 300_000 + extraSeconds * 1000);

const csv = (rows) => rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
const CUSTOMERS = ['acct_alpha', 'acct_bravo', 'acct_charlie', 'acct_delta', 'acct_echo'];

const registry = (extra = []) => csv([
  ['vault', 'mux_id', 'valid_from', 'valid_until', 'customer_ref', 'revision'],
  ...CUSTOMERS.map((c, i) => [VAULT, String(1001 + i), '2026-12-23T00:00:00Z', '', c, 'R7']),
  ...extra,
]);

const ASSET = SAC;
// Same asset code, different issuer: the look-alike CD09 must catch.
const OTHER_CRED = `CRED:${strkeyEncode('account', new Uint8Array(32).fill(7))}`;
const row = (id, e, customer, { amount = e.amount_raw, asset = ASSET, at = bookedAt(e), status = 'posted', ref = e.event_id } = {}) =>
  [id, ref, customer, asset, amount, at, status];
const journal = (rows) => csv([['row_id', 'event_ref', 'customer_ref', 'asset_id', 'amount_raw', 'booked_at', 'status'], ...rows]);
const correct = [
  row('J001', E1, 'acct_alpha'),
  row('J002', E2, 'acct_bravo'),
  row('J003', E3, 'acct_charlie'),
  row('J004', E4, 'acct_delta'),
  row('J005', E5, 'acct_echo'),
];
/** Copy of `rows` with the customers of rows i and j exchanged. */
const swapCustomers = (rows, i, j) => rows.map((r, k) => {
  const out = [...r];
  if (k === i) out[2] = rows[j][2];
  if (k === j) out[2] = rows[i][2];
  return out;
});

// Exchange hot wallet: customers are told a memo ID; the journal keys deposits by transaction hash.
const exchange = await demo('events_exchange.json', seed.exchange.account, seed.exchange.sac, seed.exchange);
const [X1, X2, X3, X4, NO_MEMO] = exchange.snapshot.deposits;
const EXCHANGE_CUSTOMERS = ['cust_hana', 'cust_ivan', 'cust_jun', 'cust_kemal'];
const exchangeRegistry = csv([
  ['vault', 'mux_id', 'valid_from', 'valid_until', 'customer_ref', 'revision'],
  ...EXCHANGE_CUSTOMERS.map((c, i) => [exchange.scope.vault, String(2001 + i), '2026-12-01T00:00:00Z', '', c, 'memo-table-v3']),
]);
const xrow = (id, e, customer) => [id, e.tx_hash, customer, 'XLM', e.amount_raw, bookedAt(e), 'posted'];
const exchangeCorrect = [xrow('X001', X1, 'cust_hana'), xrow('X002', X2, 'cust_ivan'), xrow('X003', X3, 'cust_jun'), xrow('X004', X4, 'cust_kemal')];
void NO_MEMO; // never booked: the deposit without a memo waits for manual attribution

const files = {
  'assignments.csv': registry(),
  // CD06: mux 1002 handed to a new owner while the old interval was still open.
  'assignments_conflict.csv': registry([[VAULT, '1002', '2026-12-24T00:00:00Z', '', 'acct_foxtrot', 'R8']]),
  'credits_correct.csv': journal(correct),
  // CD02: Alpha's 500 and Bravo's 200 swapped. Totals still balance; Alpha is short 300.
  'credits_swapped.csv': journal(swapCustomers(correct, 0, 1)),
  // CD03: two equal 200 deposits swapped. Every balance check passes; the attribution is wrong twice.
  'credits_equal_swap.csv': journal(swapCustomers(correct, 3, 4)),
  // CD04: the same deposit posted twice.
  'credits_duplicate.csv': journal([...correct.slice(0, 4), row('J004B', E4, 'acct_delta', { at: bookedAt(E4, 60) }), correct[4]]),
  // One rule each: tx-hash reference, pending past SLA, short amount, foreign asset, orphan credit.
  'credits_mixed.csv': journal([
    correct[0],
    row('J002', E2, 'acct_bravo', { ref: E2.tx_hash }),
    row('J003', E3, 'acct_charlie', { status: 'pending' }),
    row('J004', E4, 'acct_delta', { amount: '1990000000' }),
    row('J005', E5, 'acct_echo', { asset: OTHER_CRED }),
    row('J009', { ...E5, event_id: '0027599999999999999-0000000000', amount_raw: '1000000000' }, 'acct_echo'),
  ]),
  'demo_scope.json': `${JSON.stringify({ ...SCOPE, snapshot }, null, 2)}\n`,
  'scope_testnet.json': `${JSON.stringify(SCOPE, null, 2)}\n`,
  'exchange_registry.csv': exchangeRegistry,
  // Two equal 40 XLM deposits (memo 2002 and M… id 2003) credited to each other's customer.
  'exchange_journal.csv': journal(swapCustomers(exchangeCorrect, 1, 2)),
  'exchange_journal_fixed.csv': journal(exchangeCorrect),
  'exchange_scope.json': `${JSON.stringify({ ...exchange.scope, snapshot: exchange.snapshot }, null, 2)}\n`,
};

for (const [name, text] of Object.entries(files)) await writeFile(new URL(name, dir), text);
console.log(`wrote ${Object.keys(files).join(', ')}`);
