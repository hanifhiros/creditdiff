import { runBenchmark } from './benchmark.mjs';
import { writeFile } from 'node:fs/promises';
const runs=[];
for(const [deposits,seed] of [[10000,42],[25000,99],[49975,7],[49975,42]]){
 const start=process.memoryUsage().rss;
 const r=await runBenchmark({deposits,seed});
 const row={deposits,seed,ms:Math.round(r.ms),rssDeltaMiB:Math.round((process.memoryUsage().rss-start)/1048576),planted:r.kinds.reduce((a,k)=>a+k.planted,0),classified:r.correctlyClassified,falsePositives:r.falsePositives,status:r.status};
 runs.push(row);console.log(row);
 if(row.planted!==row.classified||row.falsePositives||row.status!=='ISSUES')throw new Error('Stress regression');
}
if(process.argv.includes('--write')){
 const lines=['# Stress benchmark','', 'Synthetic, seeded inputs. Measured on this machine, not production performance. RSS delta is end-minus-start (not peak memory).','', '| Deposits | Seed | Classified / planted | FP | Audit ms | RSS delta MiB |','|---:|---:|---:|---:|---:|---:|',...runs.map(r=>'| '+[r.deposits,r.seed,r.classified+'/'+r.planted,r.falsePositives,r.ms,r.rssDeltaMiB].join(' | ')+' |'),'','Reproduce: `node scripts/stress.mjs`. The upper limit is 49,975 deposits because planted orphan and duplicate rows consume the 50,000 CSV-row budget. See unit tests for incomplete coverage, conflicts, invalid CSV, tampering and overlapping batch scopes.'];
 await writeFile(new URL('../docs/STRESS.md',import.meta.url),lines.join('\n')+'\n');
}
