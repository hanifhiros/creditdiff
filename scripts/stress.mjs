import { runBenchmark } from './benchmark.mjs';
import { writeFile } from 'node:fs/promises';
const runs=[];
for(const [deposits,seed] of [[10000,42],[25000,99],[49975,7],[50000,7],[50000,42]]){
 const start=process.memoryUsage().rss;
 const r=await runBenchmark({deposits,seed});
 const row={deposits,seed,ms:Math.round(r.ms),rssDeltaMiB:Math.round((process.memoryUsage().rss-start)/1048576),planted:r.kinds.reduce((a,k)=>a+k.planted,0),classified:r.correctlyClassified,falsePositives:r.falsePositives,status:r.status};
 runs.push(row);console.log(row);
 if(row.planted!==row.classified||row.falsePositives||row.status!=='ISSUES')throw new Error('Stress regression');
}
if(process.argv.includes('--write')){
 const lines=['# Stress benchmark','', 'Synthetic, seeded inputs. Measured on this machine, not production performance. RSS delta is end-minus-start (not peak memory).','', '| Deposits | Seed | Classified / planted | FP | Audit ms | RSS delta MiB |','|---:|---:|---:|---:|---:|---:|',...runs.map(r=>'| '+[r.deposits,r.seed,r.classified+'/'+r.planted,r.falsePositives,r.ms,r.rssDeltaMiB].join(' | ')+' |'),'','Reproduce: `node scripts/stress.mjs`. The boundary runs audit exactly 50,000 deposits and 50,000 registry/journal rows. At the cap, 25 extra missing credits offset orphan and duplicate rows; 250 anomalies are planted instead of 225. See unit tests for incomplete coverage, conflicts, invalid CSV, tampering and overlapping batch scopes.'];
 await writeFile(new URL('../docs/STRESS.md',import.meta.url),lines.join('\n')+'\n');
}
