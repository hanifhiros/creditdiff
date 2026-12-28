/** Executable example: fail CI for all non-CLEAN audit results; never publish operator exports. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const dir=mkdtempSync(join(tmpdir(),'creditdiff-gate-'));
const scenario=process.argv[2]??'clean';
const journal={clean:'credits_correct.csv',swap:'credits_equal_swap.csv'}[scenario];
try {
  if(!journal) throw new Error('Choose clean or swap.');
  const out=join(dir,'report.json');
  const proc=spawnSync(process.execPath,['src/cli/audit.mjs','--scope','fixtures/demo_scope.json','--registry','fixtures/assignments.csv','--journal','fixtures/'+journal,'--out',out],{cwd:root,encoding:'utf8'});
  if(proc.error)throw proc.error;
  const r=JSON.parse(readFileSync(out,'utf8'));
  const passed=proc.status===0&&r.status==='CLEAN'&&r.coverage.complete&&r.summary.matched===r.summary.deposits;
  console.log('CreditDiff gate: '+(passed?'PASS':'BLOCK')+' | '+r.status+' | '+r.summary.attention+' findings | '+r.run_id);
  process.exitCode=passed?0:1;
}catch(err){console.error('CreditDiff gate blocked: '+err.message);process.exitCode=2;}
finally{rmSync(dir,{recursive:true,force:true});}
