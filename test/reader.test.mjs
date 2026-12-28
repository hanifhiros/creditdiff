/** Event decoding and the RPC read protocol, against the real testnet capture and a fake RPC. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEvent } from '../src/reader/decode.js';
import { readSnapshot, toSnapshot, matchesFilters, PASSPHRASES } from '../src/reader/rpc.js';
import { CAPTURE, SCOPE, SNAPSHOT, EXCHANGE } from './helpers.mjs';

test('decodes a muxed SAC transfer from the capture', () => {
  const e = decodeEvent(CAPTURE[1]);
  assert.equal(e.kind, 'transfer');
  assert.equal(e.to, SCOPE.vault);
  assert.equal(e.mux_id, 1001n);
  assert.equal(e.amount, 5000000000n);
  assert.equal(e.asset, SNAPSHOT.deposits[0].asset);
  assert.ok(e.asset.startsWith('CRED:G'));
});

test('decodes a CAP-67 mint whose data is a bare i128', () => {
  const e = decodeEvent(CAPTURE[0]);
  assert.equal(e.kind, 'mint');
  assert.ok(e.to.startsWith('G'));
  assert.equal(e.mux_id, null);
  assert.equal(typeof e.amount, 'bigint');
});

test('the snapshot keeps vault deposits and counts the rest', () => {
  const s = toSnapshot(SCOPE, CAPTURE);
  assert.equal(s.complete, true);
  assert.deepEqual(s.deposits.map((d) => d.mux_id), ['1001', '1002', '1003', '1004', '1005']);
  assert.deepEqual(s.skipped, { other_destination: 2, other_kind: 0, failed_tx: 0 }, 'the issuer mint and the operator withdrawal');
});

test('the RPC topic filter keeps only credits to the deposit address', () => {
  assert.deepEqual(CAPTURE.filter((e) => matchesFilters(e, SCOPE)).map((e) => decodeEvent(e).mux_id), [1001n, 1002n, 1003n, 1004n, 1005n]);
});

test('decodes exchange deposits: memo ID, M… address and no memo, all as native XLM to a G… account', () => {
  const evts = EXCHANGE.events.map(decodeEvent);
  assert.deepEqual(evts.map((e) => e.mux_id), [2001n, 2002n, 2003n, 2004n, null]);
  assert.ok(evts.every((e) => e.asset === 'native' && e.to === EXCHANGE.scope.vault));
});

test('an undecodable credit event makes the snapshot incomplete', () => {
  const broken = { ...CAPTURE[1], value: 'AAAAAwAAAAE=' }; // u32 1 instead of an amount
  const s = toSnapshot(SCOPE, [broken]);
  assert.equal(s.complete, false);
  assert.match(s.decode_errors[0].reason, /no i128 amount/);
});

/**
 * Fake RPC serving CAPTURE; `fail(method, params, n)` may throw to simulate outages.
 * @param {{ oldest?: number, latest?: number, passphrase?: string, events?: any[], page?: () => object, fail?: (method: string, params: any, n: number) => void }} [options]
 */
function fakeRpc({ oldest = SCOPE.ledger_start - 1000, latest = SCOPE.ledger_end + 1000, passphrase = PASSPHRASES.testnet, events = CAPTURE, page: overridePage, fail } = {}) {
  const calls = [];
  /** @type {any} */
  const fetch = async (_url, init) => {
    const { method, params } = JSON.parse(init.body);
    calls.push({ method, params });
    fail?.(method, params, calls.length);
    const result = {
      getNetwork: () => ({ passphrase }),
      getHealth: () => ({ status: 'healthy', oldestLedger: oldest, latestLedger: latest }),
      getEvents: () => {
        if (overridePage) return overridePage();
        const after = params.pagination.cursor;
        const pool = after
          ? events.filter((e) => e.id > after)
          : events.filter((e) => e.ledger >= params.startLedger && e.ledger < params.endLedger);
        assert.equal(params.filters[0].topics.length, 2, 'asks only for transfers and mints');
        const page = pool.filter((e) => matchesFilters(e, SCOPE)).slice(0, params.pagination.limit);
        return { events: page, cursor: page.at(-1)?.id ?? after, latestLedger: latest };
      },
    }[method]();
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: 1, result }) };
  };
  return { fetch, calls };
}

test('reads the window with an exclusive endLedger and follows the cursor', async () => {
  const rpc = fakeRpc();
  const s = await readSnapshot(SCOPE, { rpcUrl: 'x', fetch: rpc.fetch, pageLimit: 2 });
  const { pages: _pages, ...rest } = s;
  const { pages: _p, rpc_url: _u, ...expected } = SNAPSHOT;
  assert.deepEqual({ ...rest, rpc_url: undefined }, { ...expected, rpc_url: undefined });
  const first = rpc.calls.find((c) => c.method === 'getEvents').params;
  assert.equal(first.endLedger, SCOPE.ledger_end + 1);
  const next = rpc.calls.filter((c) => c.method === 'getEvents')[1].params;
  assert.ok(next.pagination.cursor && !('startLedger' in next), 'follow-up pages use only the cursor');
});

test('ledgers outside RPC retention are reported missing, never shifted', async () => {
  const { ledger_start: L, ledger_end: H } = SCOPE;
  const rpc = fakeRpc({ oldest: L + 3, latest: H - 2 });
  const s = await readSnapshot(SCOPE, { rpcUrl: 'x', fetch: rpc.fetch });
  assert.equal(s.complete, false);
  assert.deepEqual(s.missing.map((m) => [m.from, m.to]), [[L, L + 2], [H - 1, H]]);
});

test('retries a failing page, then records the chunk as missing', async () => {
  let flaky = 0;
  const once = fakeRpc({ fail: (m) => { if (m === 'getEvents' && flaky++ === 0) throw new Error('reset'); } });
  assert.equal((await readSnapshot(SCOPE, { rpcUrl: 'x', fetch: once.fetch })).complete, true);
  const down = fakeRpc({ fail: (m) => { if (m === 'getEvents') throw new Error('503'); } });
  const s = await readSnapshot(SCOPE, { rpcUrl: 'x', fetch: down.fetch });
  assert.equal(down.calls.filter((c) => c.method === 'getEvents').length, 3);
  assert.deepEqual(s.missing, [{ from: SCOPE.ledger_start, to: SCOPE.ledger_end, reason: '503' }]);
});

test('the same event id with different content is a conflict', async () => {
  const rpc = fakeRpc({ events: [...CAPTURE, { ...CAPTURE[2], value: CAPTURE[3].value }] });
  const s = await readSnapshot(SCOPE, { rpcUrl: 'x', fetch: rpc.fetch });
  assert.match(s.missing[0].reason, /different content/);
});

test('refuses an RPC on the wrong network', async () => {
  const rpc = fakeRpc({ passphrase: PASSPHRASES.mainnet });
  await assert.rejects(readSnapshot(SCOPE, { rpcUrl: 'x', fetch: rpc.fetch }), /scope is testnet/);
});

test('can be cancelled', async () => {
  const controller = new AbortController();
  const rpc = fakeRpc({ fail: (m) => { if (m === 'getEvents') { controller.abort(new Error('cancelled')); throw new Error('aborted'); } } });
  await assert.rejects(readSnapshot(SCOPE, { rpcUrl: 'x', fetch: rpc.fetch, signal: controller.signal }), /cancelled|aborted/);
});

test('rejects missing or reversed RPC ledger bounds before reading events', async () => {
  for (const options of [{ oldest: NaN }, { oldest: 10, latest: 9 }]) {
    const rpc = fakeRpc(options);
    await assert.rejects(readSnapshot(SCOPE, rpc), /Invalid ledger range/);
    assert.equal(rpc.calls.length, 2);
  }
});

test('a malformed page cannot be interpreted as an empty ledger window', async () => {
  const rpc = fakeRpc({ page: () => ({}) });
  const snapshot = await readSnapshot(SCOPE, rpc);
  assert.equal(snapshot.complete, false);
  assert.match(snapshot.missing[0].reason, /missing event list/);
});

test('a repeated pagination cursor ends the read as incomplete', async () => {
  let n = 0;
  const rpc = fakeRpc({ page: () => (++n > 2 ? { events: [] } : { events: [CAPTURE[1]], cursor: 'same' }) });
  const snapshot = await readSnapshot(SCOPE, { ...rpc, pageLimit: 1 });
  assert.equal(n, 2);
  assert.equal(snapshot.complete, false);
  assert.match(snapshot.missing[0].reason, /repeated getEvents cursor/);
});
