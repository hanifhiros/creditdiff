/**
 * rpc.js — reads a frozen deposit snapshot for one audit scope from Stellar RPC.
 *
 * Read protocol (spec A4):
 *  - getNetwork first: the passphrase must match the scope's network.
 *  - getHealth: ledgers outside [oldestLedger, latestLedger] are reported as missing,
 *    never silently dropped or shifted.
 *  - getEvents per 500-ledger chunk, endLedger exclusive (H + 1), filtered to the SAC's
 *    transfer/mint events *to the deposit address* (topic filter), so even native XLM stays small;
 *    follow-up pages use the response cursor without start/end and are clipped to the
 *    chunk locally.
 *  - Each page is retried 3 times with backoff; a chunk that still fails is recorded as
 *    missing. Events are deduplicated by id; the same id with different content is a
 *    conflict and leaves its chunk missing.
 *  - A credit event from the SAC that fails to decode makes the read incomplete.
 *
 *   readSnapshot(scope, { rpcUrl, signal, onProgress, fetch, pageLimit }) -> Snapshot
 *   toSnapshot(scope, rawEvents, coverage)                     -> Snapshot (pure)
 *   eventFilters(scope) / matchesFilters(rawEvent, scope)      the getEvents filter, and the same test locally
 */

import { decodeEvent, CREDIT_KINDS } from './decode.js';
import { addressScVal } from '../core/xdr.js';

export const RPC_URLS = {
  testnet: 'https://soroban-testnet.stellar.org',
  mainnet: 'https://mainnet.sorobanrpc.com',
};

export const PASSPHRASES = {
  testnet: 'Test SDF Network ; September 2015',
  mainnet: 'Public Global Stellar Network ; September 2015',
};

export const CHUNK_LEDGERS = 500;

const SYMBOL = { transfer: 'AAAADwAAAAh0cmFuc2Zlcg==', mint: 'AAAADwAAAARtaW50' };

/** getEvents filter: the SAC's transfers [transfer, from, to, asset] and mints [mint, to, asset] to the deposit address. */
export function eventFilters(scope) {
  const to = addressScVal(scope.vault);
  return [{ type: 'contract', contractIds: [scope.sac], topics: [[SYMBOL.transfer, '*', to, '*'], [SYMBOL.mint, to, '*']] }];
}

/** The same selection applied to an already-fetched raw event (exact topic count, '*' matches one). */
export function matchesFilters(raw, scope) {
  const [{ topics }] = eventFilters(scope);
  return topics.some((pattern) => pattern.length === raw.topic.length && pattern.every((p, i) => p === '*' || p === raw.topic[i]));
}
const ATTEMPTS = 3;

/**
 * One JSON-RPC call; throws on HTTP or RPC errors.
 * @param {string} url
 * @param {string} method
 * @param {object} [params]
 * @param {{ fetch?: typeof globalThis.fetch, signal?: AbortSignal }} [options]
 */
export async function rpcCall(url, method, params, { fetch = globalThis.fetch, signal } = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal,
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`${method}: RPC error ${body.error.code} ${body.error.message}`);
  return body.result;
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

async function withRetry(fn, signal) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (signal?.aborted || attempt === ATTEMPTS) throw err;
      await sleep(500 * 2 ** (attempt - 1), signal);
    }
  }
}

/** Reads every SAC event in one chunk into `seen`; returns the number of pages read. */
async function readChunk(call, filters, from, to, seen, limit) {
  /** @type {{ startLedger?: number, endLedger?: number, filters: object[], pagination: { limit: number, cursor?: string } }} */
  let params = { startLedger: from, endLedger: to + 1, filters, pagination: { limit } };
  const cursors = new Set();
  for (let pages = 1; ; pages++) {
    const res = await call('getEvents', params);
    const events = res.events;
    if (!Array.isArray(events)) throw new Error('Invalid getEvents page: missing event list');
    for (const evt of events) {
      if (evt.ledger > to) return pages;
      const body = JSON.stringify([evt.ledger, evt.txHash, evt.contractId, evt.topic, evt.value]);
      if (seen.has(evt.id) && seen.get(evt.id).body !== body) throw new Error(`event ${evt.id} came back with different content`);
      seen.set(evt.id, { evt, body });
    }
    if (events.length < limit) return pages;
    const cursor = res.cursor ?? events.at(-1).id;
    if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) {
      throw new Error('Invalid or repeated getEvents cursor');
    }
    cursors.add(cursor);
    params = { filters, pagination: { cursor, limit } };
  }
}

/**
 * Reads the scope's ledger window live. `scope` is a validated scope (see scope.js).
 * Throws on a network mismatch or abort; every other failure lands in `missing`.
 * @param {ReturnType<typeof import('../core/scope.js').parseScope>} scope
 * @param {{ rpcUrl?: string, signal?: AbortSignal, fetch?: typeof globalThis.fetch, pageLimit?: number,
 *   onProgress?: (progress: { read: number, total: number, events: number }) => void }} [options]
 * @returns {Promise<import('../core/engine.js').Snapshot>}
 */
export async function readSnapshot(scope, { rpcUrl = RPC_URLS[scope.network], signal, onProgress, fetch, pageLimit = 1000 } = {}) {
  const call = (method, params) => withRetry(() => rpcCall(rpcUrl, method, params, { fetch, signal }), signal);
  const { passphrase } = await call('getNetwork');
  if (passphrase !== PASSPHRASES[scope.network]) {
    throw new Error(`${rpcUrl} serves "${passphrase}", but the scope is ${scope.network}`);
  }
  const { oldestLedger, latestLedger } = await call('getHealth');
  if (!Number.isSafeInteger(oldestLedger) || !Number.isSafeInteger(latestLedger) ||
      oldestLedger < 0 || latestLedger < oldestLedger) {
    throw new Error('Invalid ledger range from getHealth');
  }

  const { ledger_start: L, ledger_end: H } = scope;
  const missing = [];
  if (L < oldestLedger) missing.push({ from: L, to: Math.min(H, oldestLedger - 1), reason: `pruned: this RPC keeps ledgers from ${oldestLedger}` });
  if (H > latestLedger) missing.push({ from: Math.max(L, latestLedger + 1), to: H, reason: `not closed yet: latest ledger is ${latestLedger}` });

  const lo = Math.max(L, oldestLedger);
  const hi = Math.min(H, latestLedger);
  const seen = new Map();
  let pages = 0;
  for (let from = lo; from <= hi; from += CHUNK_LEDGERS) {
    const to = Math.min(from + CHUNK_LEDGERS - 1, hi);
    try {
      pages += await readChunk(call, eventFilters(scope), from, to, seen, pageLimit);
    } catch (err) {
      if (signal?.aborted) throw err;
      missing.push({ from, to, reason: err.message });
    }
    onProgress?.({ read: to - lo + 1, total: hi - lo + 1, events: seen.size });
  }

  const raw = [...seen.values()].map((s) => s.evt);
  return toSnapshot(scope, raw, { rpc_url: rpcUrl, pages, missing });
}

/**
 * Decodes and scopes raw RPC events into a snapshot. Pure: same input, same output.
 * @param {{ network: string, vault: string, sac: string, ledger_start: number, ledger_end: number }} scope
 * @param {any[]} rawEvents
 * @param {{ rpc_url?: string | null, pages?: number | null, missing?: { from: number, to: number, reason: string }[] }} [read]
 * @returns {import('../core/engine.js').Snapshot}
 */
export function toSnapshot(scope, rawEvents, { rpc_url = null, pages = null, missing = [] } = {}) {
  const deposits = [];
  const decodeErrors = [];
  const skipped = { other_destination: 0, other_kind: 0, failed_tx: 0 };
  for (const raw of rawEvents) {
    if (raw.ledger < scope.ledger_start || raw.ledger > scope.ledger_end) continue;
    let evt;
    try {
      evt = decodeEvent(raw);
    } catch (err) {
      decodeErrors.push({ event_id: raw.id ?? null, reason: err.message });
      continue;
    }
    if (evt.contract !== scope.sac) continue;
    if (!evt.successful) skipped.failed_tx += 1;
    else if (!CREDIT_KINDS.has(evt.kind)) skipped.other_kind += 1;
    else if (evt.to !== scope.vault) skipped.other_destination += 1;
    else {
      deposits.push({
        event_id: evt.event_id,
        tx_hash: evt.tx_hash,
        ledger: evt.ledger,
        closed_at: evt.closed_at,
        op_index: evt.op_index,
        kind: evt.kind,
        mux_id: evt.mux_id === null ? null : evt.mux_id.toString(),
        asset: evt.asset,
        amount_raw: evt.amount.toString(),
      });
    }
  }
  deposits.sort((a, b) => a.ledger - b.ledger || a.event_id.localeCompare(b.event_id));
  missing.sort((a, b) => a.from - b.from);
  return {
    source: 'rpc',
    rpc_url,
    network: scope.network,
    vault: scope.vault,
    sac: scope.sac,
    ledger_start: scope.ledger_start,
    ledger_end: scope.ledger_end,
    complete: missing.length === 0 && decodeErrors.length === 0,
    missing,
    decode_errors: decodeErrors,
    pages,
    skipped,
    deposits,
  };
}
