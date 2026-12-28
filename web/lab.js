import { FAULTS, injectFault } from '../src/core/faults.js';
import { runAudit, redact } from '../src/core/index.js';
import { issueCertificate } from '../src/core/evidence.js';
import { SCENARIOS } from './demo.js';
import { html, units, explorerTx } from './format.js';
import { choose } from './flow.js';

export function setupLab({download}) {
  const $=s=>document.querySelector(s);
  const panel=$('#judge'), result=$('#labResult'), runBtn=/** @type {HTMLButtonElement} */($('#labRun'));
  const fixBtn=/** @type {HTMLButtonElement} */($('#labFix')), exportBtn=/** @type {HTMLButtonElement} */($('#labExport'));
  const selector=/** @type {HTMLSelectElement} */($('#labFault'));
  const status=$('#labStatus'), route=$('#labRoute');
  const correct=SCENARIOS.find(s=>s.id==='correct'), handover=SCENARIOS.find(s=>s.id==='handover');
  let report=null, busy=false, chosen='swap', baseline=null;
  selector.innerHTML=FAULTS.map(f=>html`<option value="${f.id}">${f.label}</option>`).join('');
  const name=ref=>ref?ref.replace('acct_','').replace(/^./,x=>x.toUpperCase()):'—';
  function clear(){
    report=null; baseline=null; chosen=selector.value;
    status.textContent=FAULTS.find(f=>f.id===chosen).explanation;
    result.replaceChildren(); result.hidden=true; fixBtn.disabled=true;exportBtn.disabled=true;
    route.hidden=chosen!=='swap'; route.setAttribute('data-state','idle');
    $('#labSteps').setAttribute('data-step','0');
  }
  function draw(r, fixed){
    const same=r.totals.every(t=>t.chain===t.posted), ownerBalanced=r.customer_delta.every(d=>d.delta==='0');
    const findings=r.findings.filter(f=>f.code!=='MATCH');
    const isSwap=chosen==='swap' && !fixed;
    route.hidden=chosen!=='swap';
    route.setAttribute('data-state',fixed||r.status==='CLEAN'?'clean':isSwap?'swap':'issue');
    $('#labRouteA').textContent='Delta'; $('#labRouteB').textContent='Echo';
    $('#labRouteDestA').textContent='Delta'; $('#labRouteDestB').textContent='Echo';
    $('#labSteps').setAttribute('data-step',fixed?'2':'1');
    result.hidden=false;
    result.innerHTML=String(html`<div class="lab-verdict ${r.status==='CLEAN'?'is-clean':'is-issue'}"><div><span class="lab-label">Audit result</span><strong>${r.status==='CLEAN'?'All deposits match':'Review required'}</strong><p>${r.status} · ${r.summary.matched} of ${r.summary.deposits} matched</p></div><div class="lab-number">${r.summary.attention}<small> findings</small></div></div>
    <div class="lab-checks"><div><span>Asset totals</span><b>${same?'Balanced':'Different'}</b></div><div><span>Customer balances</span><b>${ownerBalanced?'Balanced':'Different'}</b></div><div><span>Chain deposits</span><b>${units(r.totals[0].chain)} CRED</b></div></div>
    ${!fixed&&same&&ownerBalanced&&findings.length?html`<p class="lab-insight">Balances agree. CreditDiff still found incorrect attribution.</p>`:''}
    <div class="lab-findings">${(findings.length?findings:r.findings).map(f=>html`<details><summary><span>${f.actual[0]?.row_id??'Deposit'} · ${name(f.expected?.customer_ref)}</span><b class="${f.code==='MATCH'?'good':'bad'}">${f.code.replaceAll('_',' ')}</b></summary><p>${f.reasons.join(' ')}</p><div class="lab-evidence-line"><span>Expected: <b>${name(f.expected?.customer_ref)}</b></span><span>Credited: <b>${f.actual.map(a=>name(a.customer_ref)).join(', ')||'—'}</b></span></div>${f.event?html`<a href="${explorerTx(r.scope.network,f.event.tx_hash)}" target="_blank" rel="noopener noreferrer">View Stellar transaction ↗</a>`:''}</details>`)}</div>`);
    fixBtn.disabled=fixed||r.status==='CLEAN';exportBtn.disabled=false;
    status.textContent=fixed?'Same chain snapshot, corrected synthetic journal. No funds or real records changed.':'Computed by the CreditDiff audit engine from recorded Testnet events and a synthetic journal.';
    if(chosen==='swap')choose(fixed);
  }
  async function execute(fixed=false){
    if(busy)return;busy=true;runBtn.disabled=true;fixBtn.disabled=true;exportBtn.disabled=true;selector.disabled=true;
    try{
      const source=chosen==='handover'?handover:correct;
      const journal=fixed?correct.fixed:injectFault(chosen,correct.fixed,handover.journal);
      report=await runAudit({scope:source.scope,snapshot:source.snapshot,registry:source.registry,journal,previous:fixed?baseline:null});
      if(!fixed)baseline=report;
      draw(report,fixed);
    }catch(err){status.textContent='Audit could not finish: '+err.message;result.hidden=true;report=null;}
    finally{busy=false;runBtn.disabled=false;selector.disabled=false;fixBtn.disabled=!report||fixed||report.status==='CLEAN';exportBtn.disabled=!report;}
  }
  selector.addEventListener('change',clear);
  runBtn.addEventListener('click',()=>execute());
  fixBtn.addEventListener('click',()=>{if(report&&report.status!=='CLEAN')execute(true);});
  exportBtn.addEventListener('click',async()=>{if(report){const cert=await issueCertificate(redact(report));download('creditdiff-lab-'+report.run_id+'.json',JSON.stringify(cert,null,2),'application/json');status.textContent='Evidence JSON exported. Integrity only; not a signed assurance.';}});
  $('#quickDemo').addEventListener('click',()=>{panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});if(!busy){selector.value='swap';clear();execute();}});
  clear();
}
