import { verifyCertificate, compareLive, runBatch } from '../src/core/evidence.js';
import { parseScope, redact } from '../src/core/index.js';
import { readSnapshot } from '../src/reader/rpc.js';
import { SCENARIOS } from './demo.js';
import { html } from './format.js';

export function setupJudge({ download }) {
  const $ = (s) => document.querySelector(s);
  const status=$('#judgeStatus'), live=$('#liveEvidence'), batch=$('#batchEvidence');
  const btn=$('#verifyChain');
  const demo=SCENARIOS.find(s=>s.id==='equal');
  const show=(msg)=>{status.textContent=msg;};
  $('#verifyCert').addEventListener('change',async(e)=>{
    const input=/** @type {HTMLInputElement} */(e.target);
    try{const file=input.files[0];if(!file)return;if(file.size>40_000_000)throw new Error('Certificate too large');const cert=JSON.parse(await file.text());show(await verifyCertificate(cert)?'Integrity checks passed. Independent on-chain verification is still required.':'Certificate invalid or changed.');}catch(err){show('Cannot verify: '+err.message);}finally{input.value='';}
  });
  btn.addEventListener('click',async()=>{
    btn.disabled=true;btn.textContent='Verifying…';live.dataset.state='pending';live.textContent='Reading the original ledger window from Stellar Testnet…';
    try{
      const scope=parseScope(demo.scope);
      const fresh=await readSnapshot(scope,{signal:AbortSignal.timeout(25000)});
      const result=await compareLive(scope,demo.snapshot,fresh);
      live.dataset.state=result.status;
      const note=result.status==='VERIFIED'?'Live data matches the recorded deposits.'
        :result.status==='INCOMPLETE'?'The RPC did not return the entire ledger window. The recorded demo is still available.'
        :'The live deposits differ from the recorded sample.';
      live.innerHTML=html`<strong>${result.status}</strong> · ${result.observedCount}/${result.expectedCount} deposits. ${note}
        <details class="proof-digests"><summary>Show verification details</summary>
        Ledgers ${scope.ledger_start}–${scope.ledger_end}<br>
        Recorded SHA-256 <code>${result.expected}</code>Live SHA-256 <code>${result.observed}</code></details>`;
    }catch(err){
      live.dataset.state='unavailable';
      live.textContent='Live verification unavailable. '+(err.name==='TimeoutError'?'The request timed out.':err.message)+' You can still run the recorded demo.';
    }finally{
      btn.textContent=live.dataset.state==='VERIFIED'?'Verify again':'Retry verification';
      btn.disabled=false;
    }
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
