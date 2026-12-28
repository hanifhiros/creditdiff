import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FAULTS, injectFault } from '../src/core/faults.js';
import { runAudit, parseScope } from '../src/core/index.js';

const file=async name=>({name,bytes:new Uint8Array(await readFile(new URL('../fixtures/'+name,import.meta.url)))});
const input=JSON.parse(await readFile(new URL('../fixtures/demo_scope.json',import.meta.url),'utf8'));
const scope=parseScope(input),snapshot=input.snapshot;
const clean=await file('credits_correct.csv'),registry=await file('assignments.csv');
const boundary=snapshot.deposits[0].ledger;
const history={name:'history.csv',bytes:new TextEncoder().encode(new TextDecoder().decode(registry.bytes).replace(/,1001,[^,]+,,acct_alpha,R7/, ',1001,'+boundary+',,acct_alpha,R8').trimEnd()+'\n'+[scope.vault,'1001',boundary-1,boundary,'acct_former','R7'].join(',')+'\n')};
const stale={name:'stale.csv',bytes:new TextEncoder().encode(new TextDecoder().decode(clean.bytes).replace(',acct_alpha,',',acct_former,'))};
for(const fault of FAULTS)test('Interactive lab: '+fault.id,async()=>{
  const r=await runAudit({scope,snapshot,registry:fault.id==='handover'?history:registry,journal:injectFault(fault.id,clean,stale)});
  assert.equal(r.status,fault.id==='clean'?'CLEAN':'ISSUES');
  assert.equal(r.counts[fault.code],fault.id==='clean'?5:fault.id==='swap'?2:1);
  if(fault.id==='swap'){assert.ok(r.totals.every(t=>t.chain===t.posted));assert.ok(r.customer_delta.every(d=>d.delta==='0'));}
  const fixed=await runAudit({scope,snapshot,registry:fault.id==='handover'?history:registry,journal:clean,previous:r});
  assert.equal(fixed.status,'CLEAN');assert.equal(fixed.summary.matched,5);assert.equal(fixed.inputs.snapshot_sha256,r.inputs.snapshot_sha256);
});
test('Fault injection rejects an unknown selection',()=>assert.throws(()=>injectFault('other',clean,stale),/Unknown fault/));
