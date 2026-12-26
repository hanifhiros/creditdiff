/**
 * scope.js — the frozen parameters of one audit (spec A4/A5 "Run").
 *
 *   parseScope(object) -> Scope   normalizes ids to C… strkeys, throws with every problem at once
 *   checkSnapshot(scope, snapshot) throws when a snapshot was read for a different scope
 *
 * Scope: { network, vault, sac, ledger_start, ledger_end, cutoff, sla_seconds, rpc_url }
 *   vault   where deposits land: a vault contract (C…/W…/hex) or a hot-wallet account (G…/M…)
 *   sac     Stellar Asset Contract of the audited asset
 *   cutoff  ISO-8601 UTC time the journal export closes, or null
 */

import { contractId, depositAddress } from './strkey.js';
import { parseIsoUtc, parseAmount, parseMuxId } from './values.js';

export const NETWORKS = ['testnet', 'mainnet'];
export const DEFAULT_SLA_SECONDS = 900;

export function parseScope(input) {
  const errors = [];
  const s = input ?? {};
  const attempt = (field, fn) => { try { return fn(); } catch (err) { errors.push(`${field}: ${err.message}`); return null; } };

  if (!NETWORKS.includes(s.network)) errors.push('network must be "testnet" or "mainnet"');
  const vault = attempt('vault', () => depositAddress(s.vault));
  const sac = attempt('sac', () => contractId(s.sac));
  const L = Number(s.ledger_start);
  const H = Number(s.ledger_end);
  if (!Number.isSafeInteger(L) || !Number.isSafeInteger(H) || L < 1) errors.push('ledger_start and ledger_end must be positive whole ledger numbers');
  else if (H < L) errors.push('ledger_end must not be before ledger_start');
  const cutoff = s.cutoff ? attempt('cutoff', () => (parseIsoUtc(s.cutoff, 'value'), s.cutoff)) : null;
  const sla = s.sla_seconds ?? DEFAULT_SLA_SECONDS;
  if (!Number.isSafeInteger(sla) || sla < 0) errors.push('sla_seconds must be a whole number of seconds');

  if (errors.length) throw new Error(`Invalid scope: ${errors.join('; ')}`);
  return {
    network: s.network, vault, sac, ledger_start: L, ledger_end: H, cutoff, sla_seconds: sla,
    rpc_url: s.rpc_url || null,
  };
}

export function checkSnapshot(scope, snapshot) {
  const keys = ['network', 'vault', 'sac', 'ledger_start', 'ledger_end'];
  if (!snapshot || typeof snapshot !== 'object') throw new Error('Invalid snapshot: expected an object');
  const diff = keys.filter((k) => snapshot[k] !== scope[k]);
  if (diff.length) throw new Error(`Snapshot was read for a different scope (${diff.join(', ')} differ); re-read the chain`);

  // Treat saved snapshots as untrusted input. This checks structure and consistency;
  // only a fresh RPC read can establish provenance and coverage independently.
  const invalid = (message) => { throw new Error('Invalid snapshot: ' + message); };
  if (typeof snapshot.complete !== 'boolean') invalid('complete must be a boolean');
  for (const key of ['deposits', 'missing', 'decode_errors']) {
    if (!Array.isArray(snapshot[key])) invalid(key + ' must be an array');
  }
  if (snapshot.complete && (snapshot.missing.length || snapshot.decode_errors.length)) invalid('complete conflicts with missing ledgers or decode errors');
  for (const range of snapshot.missing) {
    if (!range || !Number.isSafeInteger(range.from) || !Number.isSafeInteger(range.to) ||
        range.from < scope.ledger_start || range.to > scope.ledger_end || range.from > range.to ||
        typeof range.reason !== 'string') invalid('invalid missing ledger range');
  }
  for (const error of snapshot.decode_errors) {
    if (!error || typeof error.reason !== 'string') invalid('invalid decode error');
  }
  const ids = new Set();
  const firstAsset = snapshot.deposits[0]?.asset;
  for (const d of snapshot.deposits) {
    if (!d || typeof d.event_id !== 'string' || !d.event_id.trim()) invalid('event_id is required');
    if (ids.has(d.event_id)) invalid('duplicate event_id ' + d.event_id);
    ids.add(d.event_id);
    if (typeof d.tx_hash !== 'string' || !/^[a-f0-9]{64}$/i.test(d.tx_hash)) invalid('invalid transaction hash for ' + d.event_id);
    if (!Number.isSafeInteger(d.ledger) || d.ledger < scope.ledger_start || d.ledger > scope.ledger_end) invalid('event outside ledger window: ' + d.event_id);
    if (typeof d.asset !== 'string' || !d.asset || d.asset !== firstAsset) invalid('inconsistent asset label');
    if (typeof d.amount_raw !== 'string' || !/^[0-9]+$/.test(d.amount_raw)) invalid('amount must be decimal text');
    parseAmount(d.amount_raw);
    if (d.mux_id !== null) {
      if (typeof d.mux_id !== 'string') invalid('mux_id must be decimal text or null');
      parseMuxId(d.mux_id);
    }
    if (d.closed_at !== null) parseIsoUtc(d.closed_at, 'closed_at');
  }
}
