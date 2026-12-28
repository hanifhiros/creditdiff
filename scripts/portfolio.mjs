import { readFile, writeFile } from 'node:fs/promises';
import { runBatch, issueCertificate, verifyCertificate } from '../src/core/evidence.js';
import { readSnapshot } from '../src/reader/rpc.js';
import { redact } from '../src/core/index.js';
const [command, source, dest] = process.argv.slice(2);
if (!source) throw new Error('Usage: node scripts/portfolio.mjs batch|certificate|verify input.json [output.json]');
const input=JSON.parse(await readFile(source,'utf8'));
let result;
if(command==='batch'){
 result=await runBatch(input,scope=>readSnapshot(scope,{signal:AbortSignal.timeout(25000)}));
 result.scopes=result.scopes.map(s=>({...s,report:s.report?redact(s.report):undefined}));
 process.exitCode=result.status==='CLEAN'?0:result.status==='INCOMPLETE'?2:1;
}else if(command==='certificate'){
 result=await issueCertificate(redact(input));
}else if(command==='verify'){
 result={integrity:await verifyCertificate(input)};
 process.exitCode=result.integrity?0:2;
}else throw new Error('Unknown command');
if(dest)await writeFile(dest,JSON.stringify(result,null,2)+'\n');
console.log(command==='batch'&&'summary' in result?JSON.stringify({status:result.status,summary:result.summary},null,2):command==='verify'?JSON.stringify(result):'Certificate written: '+(dest??'stdout'));
if(!dest&&command==='certificate')console.log(JSON.stringify(result,null,2));
