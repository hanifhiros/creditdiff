import test from 'node:test';
import assert from 'node:assert/strict';
import { run, csvFile, fixtureText, DEPOSITS, SNAPSHOT, SCOPE, JOURNAL_HEADER } from './helpers.mjs';
import { audit, readCsv, JOURNAL_COLUMNS, REGISTRY_COLUMNS } from '../src/core/index.js';
import { runBenchmark } from '../scripts/benchmark.mjs';

test('snapshot: repeated chain event id is rejected before reconciliation', async () => {
  await assert.rejects(run({ snapshot: { ...SNAPSHOT, deposits: [...DEPOSITS, DEPOSITS[0]] } }), /duplicate event_id/);
});
test('snapshot: rejects a deposit outside the requested ledger window', async () => {
  await assert.rejects(run({ snapshot: { ...SNAPSHOT, deposits: [{ ...DEPOSITS[0], ledger: SCOPE.ledger_end + 1 }] } }), /outside ledger window/);
});
test('snapshot: even an empty incomplete read cannot be CLEAN', async () => {
  const report = await run({ snapshot: { ...SNAPSHOT, complete: false, deposits: [] }, journal: csvFile('empty.csv', JOURNAL_HEADER) });
  assert.equal(report.status, 'INCOMPLETE');
  assert.match(report.status_reasons[0], /coverage/);
});
test('snapshot: inconsistent completeness and malformed amounts are rejected', async () => {
  await assert.rejects(run({ snapshot: { ...SNAPSHOT, missing: [{ from: SCOPE.ledger_start, to: SCOPE.ledger_end, reason: 'timeout' }] } }), /complete conflicts/);
  await assert.rejects(run({ snapshot: { ...SNAPSHOT, deposits: [{ ...DEPOSITS[0], amount_raw: '1.25' }] } }), /decimal text/);
  await assert.rejects(run({ snapshot: { ...SNAPSHOT, complete: 'false' } }), /boolean/);
});
test('direct low-level audit also rejects duplicate events', () => {
  assert.throws(() => audit({ ...SNAPSHOT, deposits: [...DEPOSITS, DEPOSITS[0]] },
    readCsv(fixtureText('assignments.csv'), REGISTRY_COLUMNS),
    readCsv(fixtureText('credits_correct.csv'), JOURNAL_COLUMNS)), /duplicate event_id/);
});
test('secondary wrong amount contributes to the aggregate amount mismatch', async () => {
  const lines = fixtureText('credits_correct.csv').split(/\r?\n/);
  lines[1] = lines[1].replace('acct_alpha', 'acct_bravo').replace('5000000000', '4000000000');
  const report = await run({ journal: csvFile('combined.csv', lines.join('\n')) });
  assert.equal(report.counts.WRONG_CUSTOMER, 1);
  assert.equal(report.summary.amount_mismatch_raw, '1000000000');
});
test('synthetic benchmark verifies exact labels in addition to detection', async () => {
  const r = await runBenchmark({ deposits: 1000, seed: 42 });
  assert.equal(r.correctlyClassified, 225);
  assert.equal(r.falsePositives, 0);
  const boundary = await runBenchmark({ deposits: 50000, seed: 7 });
  assert.equal(boundary.correctlyClassified, 250);
  assert.equal(boundary.falsePositives, 0);
  assert.equal(boundary.status, 'ISSUES');
  await assert.rejects(runBenchmark({ deposits: 50001 }), /deposit count/);
});

test('replay rejects a changed saved snapshot even if its structure is valid', async () => {
  const original = await run();
  const changed = { ...SNAPSHOT, deposits: [{ ...DEPOSITS[0], amount_raw: '4000000000' }, ...DEPOSITS.slice(1)] };
  await assert.rejects(run({ previous: original, snapshot: changed }), /snapshot digest differs/);
});
