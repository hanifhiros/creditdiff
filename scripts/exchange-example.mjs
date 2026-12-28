/** Reproducible exchange adapter: mock independent registry and journal exports into each scope. */
import { readFile, writeFile } from 'node:fs/promises';
const read=async n=>readFile(new URL('../fixtures/'+n,import.meta.url),'utf8');
const scopes=await Promise.all([
 ['Soroban vault / CRED','demo_scope.json','assignments.csv','credits_equal_swap.csv'],
 ['Exchange hot wallet / XLM','exchange_scope.json','exchange_registry.csv','exchange_journal.csv'],
].map(async ([label,name,reg,journal])=>{
 const {snapshot,...scope}=JSON.parse(await read(name));
 return {label,scope,snapshot,registry_csv:await read(reg),journal_csv:await read(journal)};
}));
await writeFile(process.argv[2]??'exchange-batch.json',JSON.stringify(scopes,null,2)+'\n');
console.log('Created two-scope exchange adapter sample (recorded Testnet events, synthetic books).');
