/** Integrity-only, portable audit certificates; no assertion of external identity. */
import { sha256Hex } from './manifest.js';
import { canonicalSnapshot } from './report.js';
import { checkSnapshot, parseScope } from './scope.js';
import { runAudit } from './index.js';

export async function issueCertificate(report) {
  const payload = {
    schema: 'creditdiff/evidence/1', report,
    assurance: 'SHA-256 integrity only; not signed, not an external attestation.',
  };
  return { ...payload, digest: await sha256Hex(JSON.stringify(payload)) };
}
export async function verifyCertificate(cert) {
  if (cert?.schema !== 'creditdiff/evidence/1' || !cert.report || typeof cert.digest !== 'string') return false;
  const { digest, ...payload } = cert;
  try {
    checkSnapshot(parseScope(cert.report.scope), cert.report.snapshot);
    return digest === await sha256Hex(JSON.stringify(payload)) &&
      cert.report.inputs.snapshot_sha256 === await sha256Hex(JSON.stringify(canonicalSnapshot(cert.report.snapshot)));
  } catch { return false; }
}
/** Compare independently fetched deposits, not RPC transport metadata or pagination. */
export async function compareLive(scope, recorded, fresh) {
  checkSnapshot(scope, recorded);
  checkSnapshot(scope, fresh);
  const normalized = (s) => canonicalSnapshot(s).deposits.sort((a,b) => a.event_id.localeCompare(b.event_id));
  const expected = await sha256Hex(JSON.stringify(normalized(recorded)));
  const observed = await sha256Hex(JSON.stringify(normalized(fresh)));
  return {
    status: !fresh.complete || !recorded.complete ? 'INCOMPLETE' : expected === observed ? 'VERIFIED' : 'MISMATCH',
    expected, observed, expectedCount: recorded.deposits.length, observedCount: fresh.deposits.length,
    missing: fresh.missing, decodeErrors: fresh.decode_errors,
  };
}
/** Independent scope reports. No mixed-asset monetary totals; overlapping scopes are disallowed. */
export async function runBatch(items, reader) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 20) throw new Error('Batch must have 1–20 scopes.');
  const scopes = items.map((item) => parseScope(item.scope));
  for (let i=0;i<scopes.length;i++) for (let j=0;j<i;j++) {
    const a=scopes[i], b=scopes[j];
    if (a.network===b.network && a.vault===b.vault && a.sac===b.sac && a.ledger_start<=b.ledger_end && b.ledger_start<=a.ledger_end)
      throw new Error('Overlapping scope windows for the same network, vault and asset.');
  }
  const results=[];
  const file = (name, text) => {
    if (typeof text !== 'string') throw new Error('CSV must be text.');
    return {name, bytes:new TextEncoder().encode(text)};
  };
  for (let i=0;i<items.length;i++) {
    const item=items[i],scope=scopes[i];
    try {
      const snapshot=item.snapshot ?? await reader(scope);
      const report=await runAudit({scope,snapshot,registry:file('registry.csv',item.registry_csv),journal:file('journal.csv',item.journal_csv),live:!item.snapshot});
      results.push({label:String(item.label??'Scope '+(i+1)),scope, status:report.status,report});
    } catch(err) { results.push({label:String(item.label??'Scope '+(i+1)),scope,status:'INCOMPLETE',error:String(err.message)}); }
  }
  const status=['INCOMPLETE','ISSUES','WAITING','CLEAN'].find(s=>results.some(r=>r.status===s));
  return {schema:'creditdiff/batch/1',status,scopes:results,summary:{scopes:results.length,deposits:results.reduce((a,r)=>a+(r.report?.summary.deposits??0),0),attention:results.reduce((a,r)=>a+(r.report?.summary.attention??0),0)}};
}
