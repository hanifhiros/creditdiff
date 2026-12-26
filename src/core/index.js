/**
 * CreditDiff core — deposit attribution audit for muxed (W…) Stellar transfers.
 *
 * Used by the CLI (src/cli/audit.mjs) and the browser app (web/app.js); it has no
 * dependencies and never touches the network. The chain reader lives in src/reader/.
 *
 *   parseScope(object)                                      validated audit scope
 *   runAudit({ scope, snapshot, registry, journal, ... })   CSV files + snapshot -> Report
 *   audit(snapshot, registryCsv, journalCsv, policy)        the pure reconciliation (engine.js)
 *   redact(report) / reportToCsv(report) / compareReports(prev, next)
 *
 * `registry` and `journal` are `{ name, bytes }` (Uint8Array) so their SHA-256 lands in
 * the report exactly as read.
 */

import { audit, REGISTRY_COLUMNS, JOURNAL_COLUMNS } from './engine.js';
import { buildReport, canonicalSnapshot } from './report.js';
import { readCsv } from './csv.js';
import { fileDigest, sha256Hex } from './manifest.js';
import { checkSnapshot } from './scope.js';

export { audit, CODES, ENGINE_VERSION, REGISTRY_COLUMNS, JOURNAL_COLUMNS } from './engine.js';
export { buildReport, redact, reportToCsv, compareReports, ISSUE_CODES } from './report.js';
export { parseScope, checkSnapshot, NETWORKS } from './scope.js';
export { readCsv } from './csv.js';

export async function runAudit({ scope, snapshot, registry, journal, live = false, previous = null }) {
  checkSnapshot(scope, snapshot);
  if (previous?.inputs?.snapshot_sha256 && previous.inputs.snapshot_sha256 !== await sha256Hex(JSON.stringify(canonicalSnapshot(snapshot)))) {
    throw new Error('Replay snapshot digest differs from the previous report. Re-read the chain or use the original report.');
  }
  const result = audit(snapshot, readCsv(registry.bytes, REGISTRY_COLUMNS), readCsv(journal.bytes, JOURNAL_COLUMNS), scope);
  return buildReport({
    scope, snapshot, result, live, previous,
    registry: await fileDigest(registry.name, registry.bytes),
    journal: await fileDigest(journal.name, journal.bytes),
  });
}
