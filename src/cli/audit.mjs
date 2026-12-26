#!/usr/bin/env node
/**
 * audit.mjs — CreditDiff command line. Same core as the browser app.
 *
 *   creditdiff --scope scope.json   --registry a.csv --journal b.csv   audit (live read, or the scope's embedded snapshot)
 *   creditdiff --replay report.json --registry a.csv --journal b.csv   re-audit the report's frozen snapshot, offline
 *
 * Exit codes (spec A9): 0 CLEAN, 1 ISSUES, 2 INCOMPLETE or invalid input, 3 WAITING.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { parseScope, runAudit, redact, reportToCsv, CODES } from '../core/index.js';
import { readSnapshot, RPC_URLS } from '../reader/rpc.js';

const USAGE = `CreditDiff — deposit attribution audit for muxed (W…) Stellar transfers

Usage:
  creditdiff --scope scope.json   --registry assignments.csv --journal credits.csv [options]
  creditdiff --replay report.json --registry assignments.csv --journal credits.csv [options]

  --scope FILE    audit scope (JSON). If it embeds a "snapshot", no network is used;
                  otherwise the ledger window is read live from Stellar RPC.
  --replay FILE   re-audit the frozen snapshot inside an earlier report (e.g. after the
                  journal was corrected) and list what changed. Never touches the network.
  --rpc URL       RPC endpoint (default: $RPC_URL, else the public ${Object.keys(RPC_URLS).join('/')} RPC)
  --out FILE      report path (default: creditdiff-report.json); findings CSV is written alongside
  --no-redact     keep real customer references in the exported files (default: P001… pseudonyms)

Exit codes: 0 CLEAN · 1 ISSUES · 2 INCOMPLETE or invalid input · 3 WAITING`;

const EXIT = { CLEAN: 0, ISSUES: 1, INCOMPLETE: 2, WAITING: 3 };

let args;
try {
  ({ values: args } = parseArgs({
    options: {
      scope: { type: 'string' }, replay: { type: 'string' }, registry: { type: 'string' }, journal: { type: 'string' },
      rpc: { type: 'string' }, out: { type: 'string', default: 'creditdiff-report.json' },
      'no-redact': { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h' },
    },
  }));
} catch (err) {
  console.error(`${err.message}\n\n${USAGE}`);
  process.exit(2);
}
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!(args.scope || args.replay) || !args.registry || !args.journal || (args.scope && args.replay)) {
  console.error(USAGE);
  process.exit(2);
}

const file = async (path) => ({ name: basename(path), bytes: new Uint8Array(await readFile(path)) });

try {
  let scope;
  let snapshot;
  let previous = null;
  let live = false;
  if (args.replay) {
    previous = JSON.parse(await readFile(args.replay, 'utf8'));
    if (!previous.snapshot) throw new Error(`${args.replay} has no embedded snapshot to replay`);
    scope = parseScope(previous.scope);
    snapshot = previous.snapshot;
    console.log(`Replaying ${previous.run_id} on its frozen snapshot (${snapshot.deposits.length} deposits, no network)`);
  } else {
    const input = JSON.parse(await readFile(args.scope, 'utf8'));
    scope = parseScope(input);
    if (input.snapshot) {
      snapshot = input.snapshot;
      console.log(`Using the snapshot embedded in ${args.scope} (${snapshot.deposits.length} deposits, no network)`);
    } else {
      const rpcUrl = args.rpc ?? process.env.RPC_URL ?? scope.rpc_url ?? RPC_URLS[scope.network];
      console.log(`Reading ledgers ${scope.ledger_start}–${scope.ledger_end} from ${rpcUrl}`);
      snapshot = await readSnapshot(scope, { rpcUrl });
      live = true;
      console.log(`Read ${snapshot.deposits.length} deposits in ${snapshot.pages} page(s); coverage ${snapshot.complete ? 'complete' : 'INCOMPLETE'}`);
    }
  }

  const report = await runAudit({
    scope, snapshot, live, previous,
    registry: await file(args.registry),
    journal: await file(args.journal),
  });
  const exported = args['no-redact'] ? report : redact(report);
  await writeFile(args.out, `${JSON.stringify(exported, null, 2)}\n`);
  const csvOut = args.out.replace(/(\.json)?$/, '.csv');
  await writeFile(csvOut, reportToCsv(exported));

  console.log(`\nAudit ${report.run_id}: ${report.status}`);
  for (const reason of report.status_reasons) console.log(`  ! ${reason}`);
  for (const code of CODES) if (report.counts[code]) console.log(`  ${code.padEnd(15)} ${report.counts[code]}`);
  for (const t of report.totals) console.log(`  ${t.asset} on-chain ${t.chain}, booked ${t.posted} (base units)`);
  if (report.changes) {
    console.log(`\nChanges since ${previous.run_id}:${report.changes.length ? '' : ' none'}`);
    for (const c of report.changes) console.log(`  ${c.ref}: ${c.from ?? '—'} → ${c.to ?? '—'}`);
  }
  console.log(`\nReport ${args.out} and ${csvOut}${args['no-redact'] ? '' : ' (customers pseudonymized)'}`);
  process.exit(EXIT[report.status]);
} catch (err) {
  console.error(`Audit failed: ${err.message}`);
  process.exit(2);
}
