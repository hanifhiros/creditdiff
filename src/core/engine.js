/**
 * engine.js — the CreditDiff reconciliation core (spec A5–A8).
 *
 * Pure functions: for a frozen snapshot, registry and journal the result is identical
 * regardless of input row order, wall clock or network. Each deposit (or unmatched
 * journal reference) gets exactly one primary code, decided in CODES order, plus the
 * reasons and evidence rows behind it. Reason texts never contain customer
 * references, so reports can be anonymized by replacing the structured fields alone.
 *
 *   audit(snapshot, registry, journal, { cutoff, sla_seconds }) -> AuditResult
 *   indexRegistry(rows, vault)       owner intervals per mux id (ledger or time bounds)
 *   parseJournal(rows, { cutoffMs }) posted / excluded / rejected journal rows
 *
 * `registry` and `journal` are csv.js readCsv() results ({ rows: [{ line, data }], issues });
 * rows the CSV reader already refused count as rejected.
 */

import { contractId, depositAddress } from './strkey.js';
import { parseAmount, parseIsoUtc, parseMuxId } from './values.js';
import { DEFAULT_SLA_SECONDS, checkSnapshot } from './scope.js';

export const ENGINE_VERSION = 'creditdiff-core 2.1.0';

/**
 * @typedef {{ event_id: string, tx_hash: string, ledger: number, closed_at: string | null, op_index: number | null,
 *   kind: string, mux_id: string | null, asset: string, amount_raw: string }} Deposit
 * @typedef {{ source?: string, rpc_url?: string | null, network: string, vault: string, sac: string,
 *   ledger_start: number, ledger_end: number, complete: boolean,
 *   missing: { from: number, to: number, reason: string }[], decode_errors: { event_id: string | null, reason: string }[],
 *   pages?: number | null, skipped: Record<string, number>, deposits: Deposit[] }} Snapshot
 * @typedef {{ line: number, data: Record<string, string> }} CsvRow
 * @typedef {{ rows: CsvRow[], issues: { line: number, reason: string }[] }} CsvTable
 * @typedef {{ line: number, row_id: string, event_ref: string, customer_ref: string, asset_id: string,
 *   amount_raw: string, booked_at: string, status: string, amount?: bigint, bookedMs?: number, reason?: string }} JournalRow
 * @typedef {{ unit: 'ledger' | 'time', from: number, until: number, customer_ref: string, revision: string | null, line: number }} Interval
 * @typedef {Deposit & { amount: bigint, closeMs: number | null }} AuditEvent
 * @typedef {{ ref: string, code: string, flags: string[], reasons: string[], event: AuditEvent | null,
 *   owner: Interval | null, owners: Interval[], rows: JournalRow[], held: JournalRow[], candidates: string[] }} Finding
 */

/** Decision priority: the first code that applies wins (spec A7). */
export const CODES = [
  'UNVERIFIED', 'OUT_OF_SCOPE', 'AMBIGUOUS_REF', 'UNMAPPED', 'CONFLICT', 'DUPLICATE',
  'PENDING', 'MISSING', 'WRONG_CUSTOMER', 'WRONG_ASSET', 'WRONG_AMOUNT', 'MATCH', 'ORPHAN_CREDIT',
];

export const REGISTRY_COLUMNS = ['vault', 'mux_id', 'valid_from', 'valid_until', 'customer_ref', 'revision'];
export const JOURNAL_COLUMNS = ['row_id', 'event_ref', 'customer_ref', 'asset_id', 'amount_raw', 'booked_at', 'status'];

const text = (v) => String(v ?? '').trim();

/**
 * Whether a journal asset id names the deposited asset: its `CODE:ISSUER` string, its SAC address,
 * or `XLM` for the native asset.
 */
export function sameAsset(assetId, depositAsset, sac) {
  if (assetId === depositAsset || (depositAsset === 'native' && assetId.toUpperCase() === 'XLM')) return true;
  try { return contractId(assetId) === sac; } catch { return false; }
}

/** A registry bound is a ledger sequence (digits) or a UTC timestamp. */
function parseBound(value, column) {
  const s = text(value);
  if (!s) return null;
  return /^[0-9]+$/.test(s) ? { unit: 'ledger', at: Number(s) } : { unit: 'time', at: parseIsoUtc(s, column) };
}

/**
 * Owner intervals [from, until) per mux id for one vault. Rows for other vaults are ignored.
 * @param {CsvRow[]} rows
 * @param {string} vault
 */
export function indexRegistry(rows, vault) {
  /** @type {Map<string, Interval[]>} */
  const index = new Map();
  /** @type {{ line: number, reason: string }[]} */
  const rejected = [];
  let ignored = 0;
  for (const { line, data } of rows) {
    try {
      if (depositAddress(data.vault) !== vault) { ignored += 1; continue; }
      const mux = parseMuxId(data.mux_id).toString();
      const from = parseBound(data.valid_from, 'valid_from');
      const until = parseBound(data.valid_until, 'valid_until');
      if (!from) throw new Error('valid_from is empty');
      if (until && until.unit !== from.unit) throw new Error('valid_from and valid_until mix a ledger and a timestamp');
      if (until && until.at <= from.at) throw new Error('valid_until must be after valid_from');
      const customer = text(data.customer_ref);
      if (!customer) throw new Error('customer_ref is empty');
      if (!index.has(mux)) index.set(mux, []);
      index.get(mux).push({
        unit: /** @type {'ledger' | 'time'} */ (from.unit), from: from.at, until: until?.at ?? Infinity,
        customer_ref: customer, revision: text(data.revision) || null, line,
      });
    } catch (err) {
      rejected.push({ line, reason: err.message });
    }
  }
  return { index, rejected, ignored };
}

function ownersAt(index, event) {
  return (index.get(event.mux_id) ?? []).filter((iv) => {
    const at = iv.unit === 'ledger' ? event.ledger : event.closeMs;
    return at !== null && iv.from <= at && at < iv.until;
  });
}

/**
 * Splits journal rows into final postings, rows held out of matching, and malformed rows.
 * @param {CsvRow[]} rows
 * @param {{ cutoffMs?: number | null }} [options]
 */
export function parseJournal(rows, { cutoffMs = null } = {}) {
  /** @type {JournalRow[]} */ const posted = [];
  /** @type {JournalRow[]} */ const excluded = [];
  /** @type {JournalRow[]} */ const rejected = [];
  const seen = new Map();
  for (const { line, data } of rows) {
    const row = /** @type {JournalRow} */ ({ line });
    for (const col of JOURNAL_COLUMNS) row[col] = text(data[col]);
    row.status = row.status.toLowerCase();
    try {
      for (const col of ['row_id', 'event_ref', 'customer_ref', 'asset_id', 'status']) {
        if (!row[col]) throw new Error(`${col} is empty`);
      }
      if (seen.has(row.row_id)) throw new Error(`row_id ${row.row_id} repeats line ${seen.get(row.row_id)}`);
      seen.set(row.row_id, line);
      row.amount = parseAmount(row.amount_raw);
      row.bookedMs = parseIsoUtc(row.booked_at, 'booked_at');
    } catch (err) {
      rejected.push({ ...row, reason: err.message });
      continue;
    }
    if (row.status !== 'posted') excluded.push({ ...row, reason: `status '${row.status}' is not a final posting` });
    else if (cutoffMs !== null && row.bookedMs > cutoffMs) excluded.push({ ...row, reason: 'booked after the journal cutoff' });
    else posted.push(row);
  }
  return { posted, excluded, rejected };
}

const rowIds = (rows) => rows.map((r) => r.row_id).join(', ');

/**
 * Runs the reconciliation. `snapshot` is a deposit snapshot from reader/rpc.js.
 * @param {Snapshot} snapshot
 * @param {CsvTable} registryCsv
 * @param {CsvTable} journalCsv
 * @param {{ cutoff?: string | null, sla_seconds?: number }} [policy]
 */
export function audit(snapshot, registryCsv, journalCsv, { cutoff = null, sla_seconds: sla = DEFAULT_SLA_SECONDS } = {}) {
  checkSnapshot(snapshot, snapshot);
  const cutoffMs = cutoff ? parseIsoUtc(cutoff, 'cutoff') : null;
  const registry = indexRegistry(registryCsv.rows, snapshot.vault);
  const journal = parseJournal(journalCsv.rows, { cutoffMs });
  const byLine = (a, b) => a.line - b.line;

  /** @type {Map<string, AuditEvent>} */
  const events = new Map();
  /** @type {Map<string, string[]>} */
  const byTx = new Map();
  for (const d of snapshot.deposits) {
    const event = { ...d, amount: BigInt(d.amount_raw), closeMs: d.closed_at ? Date.parse(d.closed_at) : null };
    events.set(d.event_id, event);
    const tx = d.tx_hash.toLowerCase();
    byTx.set(tx, [...(byTx.get(tx) ?? []), d.event_id]);
  }

  // One group per reference: an event id, or the journal ref when it does not name exactly
  // one event (unknown, or a tx hash shared by several events).
  /** @type {Map<string, { ref: string, event: AuditEvent | null, candidates: string[], posted: JournalRow[], held: JournalRow[] }>} */
  const groups = new Map();
  /** @param {string} ref */
  const groupFor = (ref) => {
    const ids = events.has(ref) ? [ref] : byTx.get(ref.toLowerCase()) ?? [];
    const key = ids.length === 1 ? ids[0] : ref;
    if (!groups.has(key)) {
      groups.set(key, { ref: key, event: events.get(key) ?? null, candidates: ids.length > 1 ? ids : [], posted: [], held: [] });
    }
    return groups.get(key);
  };
  for (const id of events.keys()) groupFor(id);
  for (const row of journal.posted) groupFor(row.event_ref).posted.push(row);
  for (const row of [...journal.excluded, ...journal.rejected]) if (row.event_ref) groupFor(row.event_ref).held.push(row);

  // Events behind an ambiguous reference are quarantined so they cannot be called MISSING.
  const quarantined = new Set([...groups.values()].flatMap((g) => g.candidates));

  /** @type {Finding[]} */
  const findings = [];
  for (const g of [...groups.values()].sort((a, b) => a.ref.localeCompare(b.ref))) {
    /** @type {Finding} */
    const f = { ref: g.ref, code: null, flags: [], reasons: [], event: g.event, owner: null, owners: [], rows: g.posted, held: g.held, candidates: g.candidates };
    const done = (code, ...reasons) => { f.code = code; f.reasons.push(...reasons); findings.push(f); };
    const heldNotes = g.held.map((r) => `Row ${r.row_id} (line ${r.line}) is held out of matching: ${r.reason}.`);
    const e = g.event;

    if (g.candidates.length) {
      done('AMBIGUOUS_REF', `Reference matches ${g.candidates.length} deposits in one transaction (${g.candidates.join(', ')}); quarantined, no automatic pick.`, ...heldNotes);
      continue;
    }
    if (!e) {
      if (!g.posted.length) continue; // only held rows: reported as journal exceptions, not findings
      if (snapshot.complete) done('ORPHAN_CREDIT', `Row ${rowIds(g.posted)} references no deposit in the fully read ledger window; check the credit's origin and the export filter.`);
      else done('UNVERIFIED', `Row ${rowIds(g.posted)} references no deposit in the ledgers read, but coverage is incomplete.`);
      continue;
    }
    if (quarantined.has(e.event_id) && !g.posted.length) continue;
    if (!snapshot.complete) {
      done('UNVERIFIED', 'Ledger coverage is incomplete; conclusions wait until the missing range is re-read.');
      continue;
    }
    if (e.mux_id === null) {
      done('OUT_OF_SCOPE', 'Deposit arrived without a muxed id or memo ID, so no customer can be derived from the chain; attribute it manually.', ...heldNotes);
      continue;
    }
    const owners = ownersAt(registry.index, e);
    if (owners.length !== 1) {
      f.owners = owners;
      if (owners.length) done('CONFLICT', `Registry lines ${owners.map((o) => o.line).join(', ')} all cover mux ${e.mux_id} at ledger ${e.ledger}; fix the registry before attributing.`);
      else done('UNMAPPED', `No registry interval covers mux ${e.mux_id} at ledger ${e.ledger} (${e.closed_at}); supply the registry version in force then.`);
      continue;
    }
    const owner = owners[0];
    f.owner = owner;
    const source = `registry ${owner.revision ? `${owner.revision} ` : ''}line ${owner.line}`;

    if (g.posted.length > 1) {
      const sum = g.posted.reduce((acc, r) => acc + r.amount, 0n);
      done('DUPLICATE', `${g.posted.length} posted rows (${rowIds(g.posted)}) credit one deposit: ${sum} base units booked against ${e.amount} on-chain. Check whether this is a split payment.`);
      continue;
    }
    if (!g.posted.length) {
      const age = cutoffMs === null || e.closeMs === null ? null : Math.floor((cutoffMs - e.closeMs) / 1000);
      if (age !== null && age >= sla) done('MISSING', `No posted credit ${age}s after the ledger closed; the posting deadline is ${sla}s.`, ...heldNotes);
      else done('PENDING', age === null ? 'No posted credit yet, and no journal cutoff to age the gap against.' : `No posted credit yet; ${Math.max(age, 0)}s of the ${sla}s posting deadline elapsed.`, ...heldNotes);
      continue;
    }

    const [row] = g.posted;
    /** @type {[string, boolean, string][]} */
    const checks = /** @type {[string, boolean, string][]} */ ([
      ['WRONG_CUSTOMER', row.customer_ref !== owner.customer_ref,
        `${source[0].toUpperCase()}${source.slice(1)} assigns mux ${e.mux_id} to the expected owner at ledger ${e.ledger}; row ${row.row_id} credited a different customer.`],
      ['WRONG_ASSET', !sameAsset(row.asset_id, e.asset, snapshot.sac),
        `Row ${row.row_id} booked asset ${row.asset_id}; the deposit is ${e.asset}.`],
      ['WRONG_AMOUNT', row.amount !== e.amount,
        `Row ${row.row_id} booked ${row.amount} base units; the deposit is ${e.amount} (${row.amount > e.amount ? 'over' : 'short'} by ${row.amount > e.amount ? row.amount - e.amount : e.amount - row.amount}).`],
    ]).filter(([, failed]) => failed);
    if (!checks.length) {
      done('MATCH', `Row ${row.row_id} matches the owner in ${source}, the asset and the amount.`);
    } else {
      f.flags = checks.slice(1).map(([code]) => code);
      done(checks[0][0], ...checks.map(([, , reason]) => reason));
    }
  }

  findings.sort((a, b) => CODES.indexOf(a.code) - CODES.indexOf(b.code) || a.ref.localeCompare(b.ref));
  const counts = Object.fromEntries(CODES.map((c) => [c, 0]));
  for (const f of findings) counts[f.code] += 1;
  return {
    findings,
    counts,
    registry: {
      rows: registryCsv.rows.length + registryCsv.issues.length,
      rejected: [...registryCsv.issues, ...registry.rejected].sort(byLine),
      ignored: registry.ignored,
    },
    journal: {
      rows: journalCsv.rows.length + journalCsv.issues.length,
      posted: journal.posted.length,
      excluded: journal.excluded,
      rejected: [...journalCsv.issues.map((i) => /** @type {JournalRow} */ ({ ...i, row_id: null, event_ref: null })), ...journal.rejected].sort(byLine),
    },
  };
}
