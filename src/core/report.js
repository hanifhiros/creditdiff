/**
 * report.js — the auditable output of one run (spec A8, A9).
 *
 *   buildReport({ scope, snapshot, result, registry, journal, live, previous }) -> Promise<Report>
 *   redact(report)            -> copy with customer refs replaced by stable pseudonyms (P001…)
 *   reportToCsv(report)       -> findings as spreadsheet-safe CSV
 *   compareReports(prev, next) -> per-reference code changes between two runs
 *
 * Reports are canonical: no wall-clock times or random ids. `run_id` is a digest of the
 * engine version, scope, frozen snapshot and input file hashes, so identical inputs
 * always produce byte-identical reports. The frozen snapshot is embedded (it is public
 * chain data) so a report can be replayed offline against a corrected journal.
 */

import { ENGINE_VERSION, sameAsset } from './engine.js';
import { sha256Hex } from './manifest.js';
import { toCsv } from './csv.js';

export const REPORT_SCHEMA = 'creditdiff/2';

/** Codes that need action before the books can be called correct. */
export const ISSUE_CODES = new Set([
  'OUT_OF_SCOPE', 'AMBIGUOUS_REF', 'UNMAPPED', 'CONFLICT', 'DUPLICATE', 'MISSING',
  'WRONG_CUSTOMER', 'WRONG_ASSET', 'WRONG_AMOUNT', 'ORPHAN_CREDIT',
]);

/**
 * Fixed key order for a snapshot, so equal content always hashes the same.
 * @param {import('./engine.js').Snapshot} s
 */
export function canonicalSnapshot(s) {
  return {
    source: s.source ?? 'rpc', rpc_url: s.rpc_url ?? null, network: s.network, vault: s.vault, sac: s.sac,
    ledger_start: s.ledger_start, ledger_end: s.ledger_end, complete: Boolean(s.complete),
    missing: s.missing ?? [], decode_errors: s.decode_errors ?? [], pages: s.pages ?? null,
    skipped: s.skipped ?? {},
    deposits: s.deposits.map((d) => ({
      event_id: d.event_id, tx_hash: d.tx_hash, ledger: d.ledger, closed_at: d.closed_at, op_index: d.op_index ?? null,
      kind: d.kind ?? 'transfer', mux_id: d.mux_id ?? null, asset: d.asset, amount_raw: String(d.amount_raw),
    })),
  };
}

function statusOf(result, snapshot) {
  const reasons = [];
  for (const m of snapshot.missing) reasons.push(`Ledgers ${m.from}–${m.to} were not read (${m.reason}).`);
  if (snapshot.decode_errors.length) reasons.push(`${snapshot.decode_errors.length} asset event(s) could not be decoded.`);
  if (result.registry.rejected.length) reasons.push(`${result.registry.rejected.length} registry row(s) were rejected at import.`);
  if (result.journal.rejected.length) reasons.push(`${result.journal.rejected.length} journal row(s) were rejected at import.`);
  if (!snapshot.complete && !reasons.length) reasons.push('Snapshot coverage was not established. Re-read the chain.');
  if (reasons.length || result.counts.UNVERIFIED) return { status: 'INCOMPLETE', reasons };
  if (result.findings.some((f) => ISSUE_CODES.has(f.code))) return { status: 'ISSUES', reasons };
  if (result.counts.PENDING) return { status: 'WAITING', reasons };
  return { status: 'CLEAN', reasons };
}

/**
 * @param {Map<string, { entitled: bigint, posted: bigint, chain: bigint }>} map
 * @param {string} key
 * @param {'entitled' | 'posted' | 'chain'} field
 * @param {bigint} amount
 */
const sumInto = (map, key, field, amount) => {
  const entry = map.get(key) ?? { entitled: 0n, posted: 0n, chain: 0n };
  entry[field] += amount;
  map.set(key, entry);
};

/**
 * @typedef {{ file: string, bytes: number, sha256: string }} FileDigest
 * @param {{ scope: ReturnType<typeof import('./scope.js').parseScope>, snapshot: import('./engine.js').Snapshot,
 *   result: ReturnType<typeof import('./engine.js').audit>, registry?: FileDigest, journal?: FileDigest,
 *   live?: boolean, previous?: { run_id: string, findings: { ref: string, code: string }[] } | null }} input
 */
export async function buildReport({ scope, snapshot: raw, result, registry, journal, live = false, previous = null }) {
  const snapshot = canonicalSnapshot(raw);
  const snapshotSha = await sha256Hex(JSON.stringify(snapshot));
  const runId = `cd-${(await sha256Hex(JSON.stringify([ENGINE_VERSION, scope, snapshotSha, registry?.sha256, journal?.sha256]))).slice(0, 12)}`;
  const { status: initialStatus, reasons } = statusOf(result, snapshot);
  let status = initialStatus;

  // Totals and deltas are keyed by asset label; journal rows naming the SAC id fold into the deposit asset.
  const assetLabel = snapshot.deposits[0]?.asset ?? scope.sac;
  const assetOf = (assetId) => (sameAsset(assetId, assetLabel, scope.sac) ? assetLabel : assetId);
  const totals = new Map();
  const deltas = new Map();
  for (const d of snapshot.deposits) sumInto(totals, assetLabel, 'chain', BigInt(d.amount_raw));
  let affected = 0n;
  let mismatch = 0n;
  let excess = 0n;
  for (const f of result.findings) {
    const amount = f.event?.amount ?? 0n;
    if (f.owner) sumInto(deltas, `${f.owner.customer_ref}\u0000${assetLabel}`, 'entitled', amount);
    for (const row of f.rows) {
      sumInto(totals, assetOf(row.asset_id), 'posted', row.amount);
      sumInto(deltas, `${row.customer_ref}\u0000${assetOf(row.asset_id)}`, 'posted', row.amount);
    }
    if (f.code === 'WRONG_CUSTOMER') affected += amount;
    if (f.code === 'WRONG_AMOUNT' || f.flags.includes('WRONG_AMOUNT')) mismatch += f.rows[0].amount > amount ? f.rows[0].amount - amount : amount - f.rows[0].amount;
    if (f.code === 'DUPLICATE') excess += f.rows.reduce((acc, r) => acc + r.amount, 0n) - amount;
  }

  // Defense in depth: even an internally inconsistent result must never be CLEAN.
  if (status === 'CLEAN' && (result.counts.MATCH !== snapshot.deposits.length || [...totals.values()].some((t) => t.chain !== t.posted))) {
    status = 'INCOMPLETE';
    reasons.push('Matched event count or asset totals are inconsistent. Re-read the chain and review the inputs.');
  }

  const report = {
    schema: REPORT_SCHEMA,
    engine: ENGINE_VERSION,
    run_id: runId,
    previous_run_id: previous?.run_id ?? null,
    status,
    status_reasons: reasons,
    redacted: false,
    scope,
    coverage: {
      read: live ? 'live' : 'snapshot',
      complete: snapshot.complete,
      rpc_url: snapshot.rpc_url,
      ledgers: `${snapshot.ledger_start}–${snapshot.ledger_end}`,
      missing: snapshot.missing,
      decode_errors: snapshot.decode_errors,
      pages: snapshot.pages,
      deposits: snapshot.deposits.length,
      skipped: snapshot.skipped,
    },
    inputs: {
      snapshot_sha256: snapshotSha,
      registry: { ...registry, rows: result.registry.rows, rejected: result.registry.rejected, ignored: result.registry.ignored },
      journal: {
        ...journal,
        rows: result.journal.rows,
        posted: result.journal.posted,
        excluded: result.journal.excluded.map(({ line, row_id, event_ref, status: s, reason }) => ({ line, row_id, event_ref, status: s, reason })),
        rejected: result.journal.rejected.map(({ line, row_id, event_ref, reason }) => ({ line, row_id, event_ref, reason })),
      },
    },
    summary: {
      deposits: snapshot.deposits.length,
      matched: result.counts.MATCH,
      attention: result.findings.filter((f) => ISSUE_CODES.has(f.code)).length,
      affected_raw: affected.toString(),
      amount_mismatch_raw: mismatch.toString(),
      duplicate_excess_raw: excess.toString(),
    },
    counts: result.counts,
    totals: [...totals].map(([asset, t]) => ({ asset, chain: t.chain.toString(), posted: t.posted.toString() })),
    customer_delta: [...deltas]
      .map(([key, v]) => {
        const [customer_ref, asset] = key.split('\u0000');
        return { customer_ref, asset, entitled: v.entitled.toString(), posted: v.posted.toString(), delta: (v.entitled - v.posted).toString() };
      })
      .sort((a, b) => a.customer_ref.localeCompare(b.customer_ref) || a.asset.localeCompare(b.asset)),
    delta_partial: status === 'INCOMPLETE' || ['UNMAPPED', 'CONFLICT', 'AMBIGUOUS_REF', 'OUT_OF_SCOPE'].some((c) => result.counts[c]),
    findings: result.findings.map((f) => ({
      ref: f.ref,
      code: f.code,
      flags: f.flags,
      event: f.event && {
        event_id: f.event.event_id, tx_hash: f.event.tx_hash, ledger: f.event.ledger, closed_at: f.event.closed_at,
        kind: f.event.kind, mux_id: f.event.mux_id, asset: f.event.asset, amount_raw: f.event.amount_raw,
      },
      expected: f.owner && { customer_ref: f.owner.customer_ref, revision: f.owner.revision, line: f.owner.line },
      conflicting: f.owners.map((o) => ({ customer_ref: o.customer_ref, revision: o.revision, line: o.line })),
      actual: f.rows.map((r) => ({ row_id: r.row_id, line: r.line, customer_ref: r.customer_ref, asset_id: r.asset_id, amount_raw: r.amount_raw, booked_at: r.booked_at })),
      held: f.held.map((r) => ({ row_id: r.row_id, line: r.line, reason: r.reason })),
      candidates: f.candidates,
      reasons: f.reasons,
    })),
    changes: previous ? compareReports(previous, { findings: result.findings }) : null,
    snapshot,
  };
  return report;
}

/**
 * Per-reference code changes from `prev` to `next` (resolved, new and changed findings).
 * @param {{ findings: { ref: string, code: string }[] }} prev
 * @param {{ findings: { ref: string, code: string }[] }} next
 */
export function compareReports(prev, next) {
  const before = new Map(prev.findings.map((f) => [f.ref, f.code]));
  const after = new Map(next.findings.map((f) => [f.ref, f.code]));
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((ref) => before.get(ref) !== after.get(ref))
    .sort()
    .map((ref) => ({ ref, from: before.get(ref) ?? null, to: after.get(ref) ?? null }));
}

/** Replaces every customer reference with a pseudonym, in order of first appearance. */
export function redact(report) {
  const aliases = new Map();
  const alias = (ref) => {
    if (!aliases.has(ref)) aliases.set(ref, `P${String(aliases.size + 1).padStart(3, '0')}`);
    return aliases.get(ref);
  };
  const out = structuredClone(report);
  for (const f of out.findings) {
    if (f.expected) f.expected.customer_ref = alias(f.expected.customer_ref);
    for (const o of f.conflicting) o.customer_ref = alias(o.customer_ref);
    for (const r of f.actual) r.customer_ref = alias(r.customer_ref);
  }
  for (const d of out.customer_delta) d.customer_ref = alias(d.customer_ref);
  out.customer_delta.sort((a, b) => a.customer_ref.localeCompare(b.customer_ref) || a.asset.localeCompare(b.asset));
  out.redacted = true;
  return out;
}

export function reportToCsv(report) {
  const header = ['ref', 'code', 'flags', 'tx_hash', 'ledger', 'mux_id', 'amount_raw', 'expected', 'actual', 'rows', 'reasons'];
  return toCsv(header, report.findings.map((f) => [
    f.ref, f.code, f.flags.join(' '), f.event?.tx_hash ?? '', f.event?.ledger ?? '', f.event?.mux_id ?? '',
    f.event?.amount_raw ?? '', f.expected?.customer_ref ?? '', f.actual.map((r) => r.customer_ref).join(' '),
    f.actual.map((r) => r.row_id).join(' '), f.reasons.join(' | '),
  ]));
}
