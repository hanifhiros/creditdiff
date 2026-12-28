import { pathToFileURL } from 'node:url';
/**
 * benchmark.mjs — how many planted booking errors does each reconciliation method find?
 *
 *   npm run benchmark                 10,000 deposits, prints a table
 *   npm run benchmark -- --write      also rewrites docs/BENCHMARK.md
 *   node scripts/benchmark.mjs --deposits 49975 --seed 7
 *
 * Builds a synthetic month for the demo vault: N deposits, an owner registry and a correct
 * journal, then plants faults of every kind the spec names (deterministic PRNG). Three methods
 * look at the same books:
 *   - totals check:            sum on-chain == sum booked, per asset
 *   - per-customer balances:   every customer's owed == booked
 *   - CreditDiff:              one finding per deposit (this repo's engine)
 * A planted fault counts as caught when the method flags it; for the balance methods, a fault
 * is caught when the imbalance it causes is visible to that method.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseScope, runAudit } from '../src/core/index.js';

const enc = new TextEncoder();
const csv = (rows) => enc.encode(rows.map((r) => r.join(',')).join('\n'));

/** mulberry32: small, fast, deterministic. */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export const FAULTS = {
  swap: 'two deposits of different amounts credited to each other’s customer',
  equal_swap: 'two deposits of the same amount credited to each other’s customer',
  wrong_amount: 'right customer, amount off by a small fee',
  lookalike_asset: 'right customer and amount, same code from another issuer',
  duplicate: 'one deposit booked twice',
  missing: 'deposit never booked',
  orphan: 'credit booked for a deposit that does not exist',
};

export async function runBenchmark({ deposits: n = 10_000, seed = 42, perKind = 25 } = {}) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(perKind) || perKind < 1 || n < 20 * perKind || n > 50_000) throw new Error('Choose a deposit count from 20 × faults per kind to 50,000.');
  if (!Number.isSafeInteger(seed)) throw new Error('Seed must be a whole number.');
  const random = prng(seed);
  const demo = JSON.parse(readFileSync(new URL('../fixtures/demo_scope.json', import.meta.url), 'utf8'));
  const scope = parseScope(demo);
  const base = demo.snapshot.deposits[0];
  const start = Date.parse(base.closed_at) - n * 5000;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const amounts = [50, 100, 200, 250, 500, 1000].map((x) => BigInt(x) * 10_000_000n);

  const deposits = Array.from({ length: n }, (_, i) => ({
    ...base,
    event_id: `E${String(i).padStart(7, '0')}`,
    tx_hash: i.toString(16).padStart(64, '0'),
    ledger: demo.snapshot.ledger_start,
    closed_at: new Date(start + i * 5000).toISOString().replace('.000Z', 'Z'),
    mux_id: String(10_000 + i),
    amount_raw: String(pick(amounts)),
  }));
  const customer = (i) => `c${String(i % Math.ceil(n / 3)).padStart(6, '0')}`; // ~3 deposits per customer
  const registry = [['vault', 'mux_id', 'valid_from', 'valid_until', 'customer_ref', 'revision'],
    ...deposits.map((d, i) => [scope.vault, d.mux_id, '2026-01-01T00:00:00Z', '', customer(i), 'R1'])];
  const rows = deposits.map((d, i) => ({ row_id: `J${i}`, event_ref: d.event_id, customer_ref: customer(i), asset_id: scope.sac, amount_raw: d.amount_raw }));

  // Plant faults on distinct deposits. `truth` maps each planted reference to its fault kind.
  const truth = new Map();
  const moved = Object.fromEntries(Object.keys(FAULTS).map((k) => [k, 0n])); // effect on the asset's booked total
  const free = deposits.map((_, i) => i);
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  const take = () => free.pop();
  const swapPair = (equal) => {
    for (let tries = 0; tries < n * 2; tries++) {
      const [a, b] = [take(), take()];
      const same = deposits[a].amount_raw === deposits[b].amount_raw;
      if (same === equal && customer(a) !== customer(b)) return [a, b];
      free.unshift(a, b);
    }
    throw new Error('Could not construct disjoint swap pairs for this seed. Try more deposits.');
  };
  for (let k = 0; k < perKind; k++) {
    for (const equal of [false, true]) {
      const [a, b] = swapPair(equal);
      [rows[a].customer_ref, rows[b].customer_ref] = [rows[b].customer_ref, rows[a].customer_ref];
      truth.set(deposits[a].event_id, equal ? 'equal_swap' : 'swap');
      truth.set(deposits[b].event_id, equal ? 'equal_swap' : 'swap');
    }
    let i = take();
    rows[i].amount_raw = String(BigInt(rows[i].amount_raw) - 1_000_000n);
    moved.wrong_amount -= 1_000_000n;
    truth.set(deposits[i].event_id, 'wrong_amount');
    i = take();
    rows[i].asset_id = 'CRED:GADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOZPI';
    moved.lookalike_asset -= BigInt(rows[i].amount_raw);
    truth.set(deposits[i].event_id, 'lookalike_asset');
    i = take();
    rows.push({ ...rows[i], row_id: `${rows[i].row_id}b` });
    moved.duplicate += BigInt(rows[i].amount_raw);
    truth.set(deposits[i].event_id, 'duplicate');
    i = take();
    moved.missing -= BigInt(rows[i].amount_raw);
    rows[i] = null;
    truth.set(deposits[i].event_id, 'missing');
    const ref = `ORPHAN${k}`;
    const amount = pick(amounts);
    rows.push({ row_id: `JO${k}`, event_ref: ref, customer_ref: customer(k), asset_id: scope.sac, amount_raw: String(amount) });
    moved.orphan += amount;
    truth.set(ref, 'orphan');
  }
  // Keep the journal within its 50,000-row import limit at the maximum
  // deposit count by planting additional missing credits on unused deposits.
  const extraMissing = Math.max(0, n + perKind - 50_000);
  for (let k = 0; k < extraMissing; k++) {
    const i = take();
    moved.missing -= BigInt(rows[i].amount_raw);
    rows[i] = null;
    truth.set(deposits[i].event_id, 'missing');
  }
  const journal = [['row_id', 'event_ref', 'customer_ref', 'asset_id', 'amount_raw', 'booked_at', 'status'],
    ...rows.filter(Boolean).map((r) => [r.row_id, r.event_ref, r.customer_ref, r.asset_id, r.amount_raw, base.closed_at, 'posted'])];

  const snapshot = { ...demo.snapshot, source: 'synthetic-benchmark', deposits };
  const t0 = performance.now();
  const report = await runAudit({
    scope: { ...scope, cutoff: demo.cutoff }, snapshot,
    registry: { name: 'registry.csv', bytes: csv(registry) }, journal: { name: 'journal.csv', bytes: csv(journal) },
  });
  const ms = performance.now() - t0;

  // CreditDiff: a planted fault is caught when its reference gets a non-MATCH finding.
  const flagged = new Set(report.findings.filter((f) => f.code !== 'MATCH').map((f) => f.ref));
  const expected = { swap: 'WRONG_CUSTOMER', equal_swap: 'WRONG_CUSTOMER', wrong_amount: 'WRONG_AMOUNT', lookalike_asset: 'WRONG_ASSET', duplicate: 'DUPLICATE', missing: 'MISSING', orphan: 'ORPHAN_CREDIT' };
  const actual = new Map(report.findings.map((f) => [f.ref, f.code]));
  const correctlyClassified = [...truth].filter(([ref, kind]) => actual.get(ref) === expected[kind]).length;
  const falsePositives = [...flagged].filter((ref) => !truth.has(ref)).length;
  // Per-customer balances: a fault is visible when a customer it touches ends up unbalanced.
  const unbalanced = new Set(report.customer_delta.filter((d) => d.delta !== '0').map((d) => d.customer_ref));
  const refsOf = (ref) => {
    const f = report.findings.find((x) => x.ref === ref);
    return [f?.expected?.customer_ref, ...(f?.actual ?? []).map((a) => a.customer_ref)].filter(Boolean);
  };

  const kinds = Object.keys(FAULTS).map((kind) => {
    const refs = [...truth].filter(([, k]) => k === kind).map(([ref]) => ref);
    return {
      kind,
      planted: refs.length,
      creditdiff: refs.filter((r) => flagged.has(r)).length,
      perCustomer: refs.filter((r) => refsOf(r).some((c) => unbalanced.has(c))).length,
      // on its own, does this kind of fault move the asset's total? (it never names a deposit)
      totals: moved[kind] === 0n ? 'balanced' : 'off',
    };
  });
  return { deposits: n, seed, ms, falsePositives, correctlyClassified, kinds, status: report.status };
}

function table(r) {
  const sum = (key) => r.kinds.reduce((acc, k) => acc + k[key], 0);
  const lines = [
    '| Planted fault | Planted | Totals check | Customers left unbalanced | CreditDiff findings |',
    '| --- | ---: | :---: | ---: | ---: |',
    ...r.kinds.map((k) => `| ${FAULTS[k.kind]} | ${k.planted} | ${k.totals === 'off' ? 'shows a gap' : '**passes**'} | ${k.perCustomer} | ${k.creditdiff} |`),
    `| **All** | **${sum('planted')}** | — | **${sum('perCustomer')}** | **${sum('creditdiff')}** |`,
  ];
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { deposits: { type: 'string', default: '10000' }, seed: { type: 'string', default: '42' }, write: { type: 'boolean', default: false } } });
  const r = await runBenchmark({ deposits: Number(values.deposits), seed: Number(values.seed) });
  const caught = r.kinds.reduce((acc, k) => acc + k.creditdiff, 0);
  const planted = r.kinds.reduce((acc, k) => acc + k.planted, 0);
  const out = `${table(r)}\n\n${r.deposits.toLocaleString('en-US')} deposits, seed ${r.seed}: CreditDiff named ${caught} of ${planted} planted faults, with ${r.correctlyClassified} correctly classified, ${r.falsePositives} false positives, in ${Math.round(r.ms)} ms (including CSV parsing and hashing).`;
  console.log(out);
  if (values.write) {
    const doc = readFileSync(new URL('../docs/BENCHMARK.md', import.meta.url), 'utf8');
    writeFileSync(new URL('../docs/BENCHMARK.md', import.meta.url), doc.replace(/<!-- results -->[\s\S]*<!-- \/results -->/, `<!-- results -->\n${out}\n<!-- /results -->`));
  }
}
