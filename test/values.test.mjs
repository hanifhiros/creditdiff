/** Strict scalar parsing, strkeys and CSV handling. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMuxId, parseAmount, parseIsoUtc } from '../src/core/values.js';
import { contractId, muxedContractAddress, strkeyDecode } from '../src/core/strkey.js';
import { parseScope } from '../src/core/scope.js';
import { readCsv, toCsv } from '../src/core/csv.js';
import { SCOPE } from './helpers.mjs';

test('mux ids: 0, 2^53+15 and u64 max round-trip; overflow, signs and padding are refused', () => {
  for (const id of ['0', '9007199254741007', '18446744073709551615']) {
    assert.equal(parseMuxId(id).toString(), id);
    assert.equal(strkeyDecode(muxedContractAddress(SCOPE.vault, id)).muxedId.toString(), id);
  }
  for (const bad of ['18446744073709551616', '-1', '007', '1e3', '1.0', '']) assert.throws(() => parseMuxId(bad), undefined, bad);
});

test('amounts and timestamps are strict', () => {
  assert.equal(parseAmount('5000000000'), 5000000000n);
  for (const bad of ['5e9', '1.5', '-1', '', String(2n ** 127n)]) assert.throws(() => parseAmount(bad), undefined, bad);
  assert.equal(parseIsoUtc('2026-12-24T04:34:49Z', 't'), Date.UTC(2026, 11, 24, 4, 34, 49));
  for (const bad of ['2026-12-24 04:34:49', '2026-12-24T04:34:49+07:00', '2026-13-40T00:00:00Z']) assert.throws(() => parseIsoUtc(bad, 't'), undefined, bad);
});

test('contract ids normalize from C…, lowercase, hex and (for vaults) W…', () => {
  const c = SCOPE.vault;
  const hex = Array.from(strkeyDecode(c).payload, (b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(contractId(c.toLowerCase()), c);
  assert.equal(contractId(hex), c);
  assert.equal(contractId(muxedContractAddress(c, 7), { muxed: true }), c);
  assert.throws(() => contractId(muxedContractAddress(c, 7)), /not a contract/);
  assert.throws(() => contractId('GAQFHWJRZHQE27BHLH4JHLX5GQVOVOV6VUEAV6IICU75HFG7CJPVYGFO'), /not a contract/);
});

test('scope validation lists every problem', () => {
  assert.throws(() => parseScope({ network: 'moonnet', vault: 'x', sac: SCOPE.sac, ledger_start: 5, ledger_end: 4 }),
    (/** @type {Error} */ err) => /network/.test(err.message) && /'x'/.test(err.message) && /ledger_end/.test(err.message));
  assert.equal(parseScope({ ...SCOPE, sla_seconds: undefined }).sla_seconds, 900);
});

test('CSV: BOM, quotes, CRLF, wrong column counts and control characters', () => {
  const bytes = new TextEncoder().encode('﻿a,b\r\n"x, ""y""",2\r\nonly-one\r\nz,\u0001\r\n');
  const { header, rows, issues } = readCsv(bytes, ['a', 'b']);
  assert.deepEqual(header, ['a', 'b']);
  assert.deepEqual(rows, [{ line: 2, data: { a: 'x, "y"', b: '2' } }]);
  assert.deepEqual(issues.map((i) => i.line), [3, 4]);
  assert.throws(() => readCsv('a,a\n', ['a']), /appears twice/);
  assert.throws(() => readCsv('a\n', ['a', 'b']), /Missing column b/);
  assert.throws(() => readCsv(new Uint8Array([0x61, 0xff]), ['a']), /UTF-8/);
});

test('CSV export neutralizes formulas but leaves numbers alone', () => {
  assert.equal(toCsv(['v'], [['=HYPERLINK("x")'], ['@SUM(1)'], ['-3000000000'], ['+1']]),
    'v\r\n"\'=HYPERLINK(""x"")"\r\n\'@SUM(1)\r\n-3000000000\r\n+1\r\n');
});
