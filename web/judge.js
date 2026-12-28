import { issueCertificate, verifyCertificate, compareLive, runBatch } from '../src/core/evidence.js';
import { parseScope, redact } from '../src/core/index.js';
import { readSnapshot } from '../src/reader/rpc.js';
import { SCENARIOS } from './demo.js';
import { html } from './format.js';

export function setupJudge({ launch, getReport, getExport, download, rerun, inspect }) {
  const $ = (s) => document.querySelector(s);
  const status=$('#judgeStatus'), live=$('#liveEvidence'), batch=$('#batchEvidence');
  const btn=$('#verifyChain');
  const demo=SCENARIOS.find(s=>s.id==='equal');
  const show=(msg)=>{status.textContent=msg;};
  $('#judgeStart').addEventListener('click',async()=>{await launch('equal');show('Step 1: compare the findings with the on-chain event and the owner registry.');});
  $('#judgeInspect').addEventListener('click',()=>{const r=getReport();if(!r){show('Run the swapped audit first.');return;}inspect(r.findings.find(f=>f.code==='WRONG_CUSTOMER')?.ref ?? r.findings[0]?.ref);show('Step 2: inspect the original transaction, expected owner and journal credit.');});
  $('#judgeFix').addEventListener('click',async()=>{if(!getReport()){show('Run the swapped audit first.');return;}await rerun();show('Step 3: check the corrected result; the underlying snapshot does not change.');});
  $('#judgeCert').addEventListener('click',async()=>{
    const report=getExport();
    if(!report){show('Run an audit first.');return;}
    const cert=await issueCertificate(report);
    download('creditdiff-evidence-'+report.run_id+'.json',JSON.stringify(cert,null,2),'application/json');
    show('Certificate exported. It binds the report and snapshot by SHA-256; it is not a signature.');
  });
  $('#verifyCert').addEventListener('change',async(e)=>{
    const input=/** @type {HTMLInputElement} */(e.target);
    try{const file=input.files[0];if(!file)return;if(file.size>40_000_000)throw new Error('Certificate too large');const cert=JSON.parse(await file.text());show(await verifyCertificate(cert)?'Integrity checks passed. Independent on-chain verification is still required.':'Certificate invalid or changed.');}catch(err){show('Cannot verify: '+err.message);}finally{input.value='';}
  });
  btn.addEventListener('click',async()=>{
    btn.disabled=true;live.textContent='Reading the original ledger window from Stellar Testnet…';
    try{
      const scope=parseScope(demo.scope);
      const fresh=await readSnapshot(scope,{signal:AbortSignal.timeout(25000)});
      const result=await compareLive(scope,demo.snapshot,fresh);
      live.innerHTML=html`<strong>${result.status}</strong> · ${result.observedCount}/${result.expectedCount} deposits. ${result.status==='VERIFIED'?'Live data matches the recorded deposits.':result.status==='INCOMPLETE'?'Coverage incomplete (retention, RPC or decoding); use snapshot replay, not a live verification claim.':'Live deposits differ; investigate before relying on the snapshot.'}<br>Recorded SHA-256: <code>${result.expected}</code><br>Live SHA-256: <code>${result.observed}</code>`;
    }catch(err){live.textContent='LIVE UNAVAILABLE — '+err.message+'. Recorded demo remains available; no verification is claimed.';}finally{btn.disabled=false;}
  });
  const example=()=>['equal','exchange'].map(id=>{
    const s=SCENARIOS.find(x=>x.id===id);
    return {label:s.title,scope:s.scope,snapshot:s.snapshot,registry_csv:new TextDecoder().decode(s.registry.bytes),journal_csv:new TextDecoder().decode(s.journal.bytes)};
  });
  let lastBatch=null;let busy=false;
  async function execute(items){
    if(busy)return;busy=true;batch.textContent='Auditing independent scopes…';lastBatch=null;$('#batchExport').disabled=true;
    try {
      const r=await runBatch(items,scope=>readSnapshot(scope,{signal:AbortSignal.timeout(25000)}));
      lastBatch=r;
      // Render each escaped row without double escaping the generated markup.
      batch.replaceChildren();
      const headline=document.createElement('strong');headline.textContent=r.status+' · '+r.summary.scopes+' scopes · '+r.summary.deposits+' deposits · '+r.summary.attention+' findings';batch.append(headline);
      for(const s of r.scopes){const p=document.createElement('p');p.textContent=s.label+' — '+s.status+' | '+(s.report?.summary.deposits??0)+' deposits | '+(s.error??s.scope.sac);batch.append(p);}
      $('#batchExport').disabled=false;
    }catch(err){batch.textContent='Batch rejected: '+err.message;}finally{busy=false;}
  }
  $('#batchDemo').addEventListener('click',()=>execute(example()));
  $('#batchTemplate').addEventListener('click',()=>download('creditdiff-batch-example.json',JSON.stringify(example(),null,2),'application/json'));
  $('#batchFile').addEventListener('change',async(e)=>{
    const input=/** @type {HTMLInputElement} */(e.target);
    try{const f=input.files[0];if(!f)return;if(f.size>40_000_000)throw new Error('Batch too large');await execute(JSON.parse(await f.text()));}catch(err){batch.textContent='Batch rejected: '+err.message;}finally{input.value='';}
  });
  $('#batchExport').addEventListener('click',()=>{if(lastBatch){const safe={...lastBatch,scopes:lastBatch.scopes.map(s=>({...s,report:s.report?redact(s.report):undefined}))};download('creditdiff-batch-report.json',JSON.stringify(safe,null,2),'application/json');}});
}
