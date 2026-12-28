/** Deterministic single-fault injection into the bundled synthetic journal only. */
export const FAULTS = [
  {id:'swap', label:'Equal-amount swap', code:'WRONG_CUSTOMER', explanation:'Two equal credits exchange owners; all balances still agree.'},
  {id:'duplicate', label:'Duplicate credit', code:'DUPLICATE', explanation:'One posting is repeated under a new row ID.'},
  {id:'missing', label:'Missing credit', code:'MISSING', explanation:'A deposit has no posted journal row after the SLA.'},
  {id:'amount', label:'Wrong amount', code:'WRONG_AMOUNT', explanation:'One journal amount is reduced by one CRED.'},
  {id:'asset', label:'Wrong asset', code:'WRONG_ASSET', explanation:'One credit uses the same asset code with a different issuer.'},
  {id:'handover', label:'Stale owner', code:'WRONG_CUSTOMER', explanation:'A reassigned deposit ID is credited to its previous owner.'},
  {id:'clean', label:'No fault', code:'MATCH', explanation:'The original synthetic journal is unchanged.'},
];

export function injectFault(id, clean, stale) {
  if(!FAULTS.some(f=>f.id===id)) throw new Error('Unknown fault');
  if(id==='handover') return {...stale, name:'fault-stale-owner.csv'};
  const [header,...lines] = new TextDecoder().decode(clean.bytes).trimEnd().split(/\r?\n/);
  const rows=lines.map(line=>line.split(','));
  if(rows.length!==5 || rows[3][4]!==rows[4][4]) throw new Error('Unexpected lab fixture');
  if(id==='swap') [rows[3][2],rows[4][2]]=[rows[4][2],rows[3][2]];
  if(id==='duplicate') rows.push(['J004B',...rows[3].slice(1)]);
  if(id==='missing') rows.splice(3,1);
  if(id==='amount') rows[3][4]=(BigInt(rows[3][4])-10000000n).toString();
  if(id==='asset') rows[3][3]='CRED:GADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOZPI';
  return {name:'lab-'+id+'.csv',bytes:new TextEncoder().encode([header,...rows.map(r=>r.join(','))].join('\n')+'\n')};
}
