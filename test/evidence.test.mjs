import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { parseScope, runAudit } from '../src/core/index.js';
import { issueCertificate, verifyCertificate, compareLive, runBatch } from '../src/core/evidence.js';
const read=(name)=>readFileSync(new URL('../fixtures/'+name,import.meta.url),'utf8');
const scope=JSON.parse(read('demo_scope.json'));
const exchange=JSON.parse(read('exchange_scope.json'));
const item=(label,s,reg,journal)=>({label,scope:s,snapshot:s.snapshot,registry_csv:read(reg),journal_csv:read(journal)});
const a=item('Vault / CRED',scope,'assignments.csv','credits_equal_swap.csv');
const b=item('Exchange / XLM',exchange,'exchange_registry.csv','exchange_journal.csv');
const reader=()=>{throw new Error('Unexpected RPC')};
test('portfolio audits two vaults and assets without mixing sums',async()=>{
 const batch=await runBatch([a,b],reader);assert.equal(batch.status,'ISSUES');assert.equal(batch.summary.deposits,10);assert.equal(batch.scopes.length,2);assert.notEqual(batch.scopes[0].scope.sac,batch.scopes[1].scope.sac);
});
test('reject duplicate overlapping scope, preserve errors as incomplete',async()=>{
 await assert.rejects(runBatch([a,a],reader),/Overlapping/);
 const incomplete=await runBatch([a,{...b,snapshot:null}],reader);assert.equal(incomplete.status,'INCOMPLETE');assert.equal(incomplete.scopes[0].status,'ISSUES');
});
test('live compare distinguishes matched, missing and changed data',async()=>{
 const s=parseScope(scope);const snap=scope.snapshot;
 assert.equal((await compareLive(s,snap,structuredClone(snap))).status,'VERIFIED');
 const changed=structuredClone(snap);changed.deposits[0].amount_raw='10000000';
 assert.equal((await compareLive(s,snap,changed)).status,'MISMATCH');
 changed.complete=false;assert.equal((await compareLive(s,snap,changed)).status,'INCOMPLETE');
});
test('certificate verifies and rejects edited findings or snapshot',async()=>{
 const file=(name)=>({name,bytes:new TextEncoder().encode(read(name))});
 const report=await runAudit({scope:parseScope(scope),snapshot:scope.snapshot,registry:file('assignments.csv'),journal:file('credits_equal_swap.csv')});
 const cert=await issueCertificate(report);assert.equal(await verifyCertificate(cert),true);
 const modified=structuredClone(cert);modified.report.status='CLEAN';assert.equal(await verifyCertificate(modified),false);
 const altered=structuredClone(cert);altered.report.snapshot.deposits[0].amount_raw='1';assert.equal(await verifyCertificate(altered),false);
});
