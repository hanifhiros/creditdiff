/** Decision rules, metrics and determinism — the CD01–CD10 cases from spec A11. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, finding, csvFile, fixtureText, DEPOSITS, SNAPSHOT, SCOPE, EXCHANGE, JOURNAL_HEADER, REGISTRY_HEADER } from './helpers.mjs';
import { redact, reportToCsv } from '../src/core/index.js';

const [E1, E2, E3, E4, E5] = DEPOSITS;
const BOOKED = new Date(Date.parse(E5.closed_at) + 300_000).toISOString(); // inside the cutoff
const { ledger_start: L, ledger_end: H } = SCOPE;
const ids = (report, code) => report.findings.filter((f) => f.code === code).map((f) => f.ref);

test('CD01 correct journal: every deposit matches and the run is CLEAN', async () => {
  const r = await run();
  assert.equal(r.status, 'CLEAN');
  assert.equal(r.counts.MATCH, 5);
  assert.deepEqual(r.totals, [{ asset: E1.asset, chain: '13000000000', posted: '13000000000' }]);
});

test('CD02 swapped 500/200: two WRONG_CUSTOMER, 700 affected, deltas ±300 that sum to zero', async () => {
  const r = await run({ journal: 'credits_swapped.csv' });
  assert.equal(r.status, 'ISSUES');
  assert.deepEqual(ids(r, 'WRONG_CUSTOMER'), [E1.event_id, E2.event_id]);
  assert.equal(r.summary.affected_raw, '7000000000');
  assert.equal(r.totals[0].chain, r.totals[0].posted, 'the balance check passes');
  const delta = Object.fromEntries(r.customer_delta.map((d) => [d.customer_ref, BigInt(d.delta)]));
  assert.equal(delta.acct_alpha, 3000000000n);
  assert.equal(delta.acct_bravo, -3000000000n);
  assert.equal(Object.values(delta).reduce((a, b) => a + b, 0n), 0n);
});

test('CD03 equal-amount swap: per-customer balances are all zero yet both events are wrong', async () => {
  const r = await run({ journal: 'credits_equal_swap.csv' });
  assert.deepEqual(ids(r, 'WRONG_CUSTOMER'), [E4.event_id, E5.event_id]);
  assert.ok(r.customer_delta.every((d) => d.delta === '0'));
});

test('CD04 a second posting of one deposit is a DUPLICATE with its excess', async () => {
  const r = await run({ journal: 'credits_duplicate.csv' });
  const f = finding(r, E4.event_id);
  assert.equal(f.code, 'DUPLICATE');
  assert.deepEqual(f.actual.map((a) => a.row_id), ['J004', 'J004B']);
  assert.equal(r.summary.duplicate_excess_raw, E4.amount_raw);
});

test('CD05 a tx hash shared by two events is AMBIGUOUS_REF and quarantines both events', async () => {
  const twin = { ...E3, event_id: `${E3.event_id.slice(0, -1)}1`, tx_hash: E2.tx_hash, mux_id: '1003' };
  const snapshot = { ...SNAPSHOT, deposits: [E1, E2, twin, E4, E5] };
  const journal = csvFile('j.csv', [JOURNAL_HEADER,
    `J1,${E1.event_id},acct_alpha,${SCOPE.sac},${E1.amount_raw},${BOOKED},posted`,
    `J2,${E2.tx_hash.toUpperCase()},acct_bravo,${SCOPE.sac},${E2.amount_raw},${BOOKED},posted`,
    `J4,${E4.event_id},acct_delta,${SCOPE.sac},${E4.amount_raw},${BOOKED},posted`,
    `J5,${E5.tx_hash},acct_echo,${SCOPE.sac},${E5.amount_raw},${BOOKED},posted`].join('\n'));
  const r = await run({ snapshot, journal });
  const f = finding(r, E2.tx_hash.toUpperCase());
  assert.equal(f.code, 'AMBIGUOUS_REF');
  assert.deepEqual(f.candidates, [E2.event_id, twin.event_id]);
  assert.equal(r.counts.MISSING, 0, 'quarantined events must not be called missing');
  assert.equal(finding(r, E5.event_id).code, 'MATCH', 'a hash naming one event resolves to it');
});

test('CD06 ownership hand-over at a ledger boundary, and overlapping revisions', async () => {
  const registry = csvFile('r.csv', [REGISTRY_HEADER,
    `${SCOPE.vault},1001,${L},${E1.ledger},acct_alpha,R7`,
    `${SCOPE.vault},1001,${E1.ledger},,acct_delta,R8`,
    `${SCOPE.vault},1002,${L},${E2.ledger + 1},acct_bravo,R7`,
    `${SCOPE.vault},1002,${E2.ledger},,acct_foxtrot,R8`].join('\n'));
  const r = await run({ registry });
  assert.equal(finding(r, E1.event_id).expected.customer_ref, 'acct_delta', 'the event at the boundary ledger belongs to the new owner');
  assert.equal(finding(r, E2.event_id).code, 'CONFLICT');
  assert.equal(finding(r, E3.event_id).code, 'UNMAPPED');
  const conflict = await run({ registry: 'assignments_conflict.csv' });
  assert.deepEqual(ids(conflict, 'CONFLICT'), [E2.event_id]);
});

test('CD07 mux ids 0 and u64 max survive; u64 max + 1 is rejected and blocks CLEAN', async () => {
  const max = '18446744073709551615';
  const snapshot = { ...SNAPSHOT, deposits: [{ ...E1, mux_id: '0' }, { ...E2, mux_id: max }] };
  const registry = csvFile('r.csv', [REGISTRY_HEADER,
    `${SCOPE.vault},0,2026-12-23T00:00:00Z,,acct_alpha,R7`,
    `${SCOPE.vault},${max},2026-12-23T00:00:00Z,,acct_bravo,R7`,
    `${SCOPE.vault},18446744073709551616,2026-12-23T00:00:00Z,,acct_x,R7`].join('\n'));
  const r = await run({ snapshot, registry });
  assert.deepEqual(r.findings.filter((f) => f.event).map((f) => [f.event.mux_id, f.code]), [['0', 'MATCH'], [max, 'MATCH']]);
  assert.equal(r.status, 'INCOMPLETE');
  assert.match(r.inputs.registry.rejected[0].reason, /exceeds u64/);
});

test('CD08 a missing ledger range blocks conclusions; MISSING only once coverage is complete', async () => {
  const outage = { ...SNAPSHOT, complete: false, missing: [{ from: E5.ledger, to: H, reason: 'RPC timeout' }], deposits: DEPOSITS.slice(0, 4) };
  const blocked = await run({ snapshot: outage, journal: 'credits_mixed.csv' });
  assert.equal(blocked.status, 'INCOMPLETE');
  assert.equal(blocked.counts.MISSING, 0);
  assert.ok(blocked.findings.every((f) => f.code === 'UNVERIFIED'));
  assert.ok(blocked.status_reasons[0].includes(`${E5.ledger}–${H}`));
  const restored = await run({ journal: 'credits_mixed.csv' });
  assert.equal(finding(restored, E3.event_id).code, 'MISSING');
  assert.match(finding(restored, E3.event_id).reasons.join(' '), /J003.*pending/);
});

test('pending inside the SLA is PENDING and the run is WAITING', async () => {
  const scope = { ...SCOPE, cutoff: new Date(Date.parse(E5.closed_at) + 120_000).toISOString() };
  const journal = csvFile('j.csv', fixtureText('credits_correct.csv').replace(/J005.*\r\n/, ''));
  const r = await run({ scope, journal });
  assert.equal(finding(r, E5.event_id).code, 'PENDING');
  assert.equal(r.status, 'WAITING');
});

test('CD09 look-alike asset, short amount, orphan credit and tx-hash reference', async () => {
  const r = await run({ journal: 'credits_mixed.csv' });
  assert.equal(finding(r, E5.event_id).code, 'WRONG_ASSET');
  assert.equal(finding(r, E4.event_id).code, 'WRONG_AMOUNT');
  assert.equal(r.summary.amount_mismatch_raw, '10000000');
  assert.equal(finding(r, E2.event_id).code, 'MATCH');
  assert.deepEqual(r.findings.filter((f) => f.code === 'ORPHAN_CREDIT').map((f) => f.actual[0].row_id), ['J009']);
  assert.equal(r.totals.length, 2, 'the foreign asset is totalled separately');
});

test('a vault deposit without a muxed id is OUT_OF_SCOPE for manual review', async () => {
  const r = await run({ snapshot: { ...SNAPSHOT, deposits: [{ ...E1, mux_id: null }, E2, E3, E4, E5] } });
  assert.equal(finding(r, E1.event_id).code, 'OUT_OF_SCOPE');
  assert.equal(r.status, 'ISSUES');
});

test('CD10 shuffled input rows give an identical report; changed bytes change the digest', async () => {
  const text = fixtureText('credits_swapped.csv').trim().split('\r\n');
  const shuffled = csvFile('credits_swapped.csv', [text[0], ...text.slice(1).reverse()].join('\r\n'));
  const a = await run({ journal: 'credits_swapped.csv' });
  const b = await run({ journal: shuffled, snapshot: { ...SNAPSHOT, deposits: [...DEPOSITS].reverse() } });
  const canonical = (r) => r.findings.map((f) => [f.ref, f.code, f.expected?.customer_ref, f.actual.map((x) => x.row_id)]);
  assert.deepEqual(canonical(b), canonical(a));
  assert.notEqual(b.inputs.journal.sha256, a.inputs.journal.sha256);
  assert.deepEqual(await run({ journal: 'credits_swapped.csv' }), a, 'same bytes, same report');
});

test('malformed journal rows are rejected with line and reason, and block CLEAN', async () => {
  const journal = csvFile('j.csv', [JOURNAL_HEADER,
    `J1,${E1.event_id},acct_alpha,${SCOPE.sac},5e9,${BOOKED},posted`,
    `J1,${E2.event_id},acct_bravo,${SCOPE.sac},2000000000,${BOOKED},posted`,
    `J1,${E3.event_id},acct_charlie,${SCOPE.sac},2000000000,${BOOKED},posted`,
    'J9,too,few'].join('\n'));
  const r = await run({ journal });
  assert.equal(r.status, 'INCOMPLETE');
  assert.deepEqual(r.inputs.journal.rejected.map((x) => x.line), [2, 3, 4, 5]);
  assert.match(r.inputs.journal.rejected[1].reason, /repeats line 2/);
  assert.match(finding(r, E1.event_id).reasons.join(' '), /line 2.*whole number/);
});

test('replay against a corrected journal links the earlier run and lists what changed', async () => {
  const before = await run({ journal: 'credits_swapped.csv' });
  const after = await run({ previous: before });
  assert.equal(after.previous_run_id, before.run_id);
  assert.deepEqual(after.changes, [
    { ref: E1.event_id, from: 'WRONG_CUSTOMER', to: 'MATCH' },
    { ref: E2.event_id, from: 'WRONG_CUSTOMER', to: 'MATCH' },
  ]);
});

test('anonymized exports carry pseudonyms only', async () => {
  const r = redact(await run({ journal: 'credits_swapped.csv' }));
  const blob = JSON.stringify(r) + reportToCsv(r);
  assert.ok(!/acct_/.test(blob), 'a real customer reference leaked');
  assert.deepEqual(r.customer_delta.map((d) => d.customer_ref), ['P001', 'P002', 'P003', 'P004', 'P005']);
  assert.equal(r.findings[0].expected.customer_ref, 'P001');
  assert.equal(r.findings[0].actual[0].customer_ref, 'P002');
});

test('a snapshot read for another scope is refused', async () => {
  await assert.rejects(run({ scope: { ...SCOPE, ledger_end: H + 40 } }), /different scope \(ledger_end/);
});

test('exchange hot wallet: memo IDs and tx-hash journal refs; the deposit without a memo needs manual attribution', async () => {
  const [X1, X2, X3, X4, noMemo] = EXCHANGE.snapshot.deposits;
  const exchange = (journal, previous) => run({ ...EXCHANGE, registry: 'exchange_registry.csv', journal, previous });
  const broken = await exchange('exchange_journal.csv');
  assert.deepEqual(ids(broken, 'WRONG_CUSTOMER'), [X2.event_id, X3.event_id].sort());
  assert.deepEqual(ids(broken, 'MATCH'), [X1.event_id, X4.event_id].sort());
  assert.deepEqual(ids(broken, 'OUT_OF_SCOPE'), [noMemo.event_id]);
  assert.equal(broken.summary.affected_raw, '800000000', '80 XLM credited to the wrong customers');
  assert.deepEqual(broken.totals, [{ asset: 'native', chain: '1300000000', posted: '1200000000' }], 'journal XLM folds into native');
  assert.equal(broken.customer_delta.length, 4, 'one balance line per customer');
  const fixed = await exchange('exchange_journal_fixed.csv', broken);
  assert.equal(fixed.changes.filter((c) => c.to === 'MATCH').length, 2);
  assert.equal(fixed.status, 'ISSUES', 'the unattributed deposit still needs a person');
});

test('benchmark: every planted fault is named, nothing clean is flagged, swaps pass a totals check', async () => {
  const { runBenchmark } = await import('../scripts/benchmark.mjs');
  const r = await runBenchmark({ deposits: 600, seed: 3, perKind: 5 });
  for (const k of r.kinds) assert.equal(k.creditdiff, k.planted, k.kind);
  assert.equal(r.falsePositives, 0);
  assert.deepEqual(r.kinds.filter((k) => k.totals === 'balanced').map((k) => k.kind), ['swap', 'equal_swap']);
});
