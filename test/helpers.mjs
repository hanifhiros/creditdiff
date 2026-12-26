/** Shared fixtures for the test suite. */
import { readFileSync } from 'node:fs';
import { parseScope, runAudit } from '../src/core/index.js';

export const fixture = (name) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
export const fixtureText = (name) => new TextDecoder().decode(fixture(name));
export const csvFile = (name, text) => ({ name, bytes: new TextEncoder().encode(text) });

const demo = JSON.parse(fixtureText('demo_scope.json'));
export const SCOPE = parseScope(demo);
export const SNAPSHOT = demo.snapshot;
export const DEPOSITS = SNAPSHOT.deposits;
export const CAPTURE = JSON.parse(fixtureText('events_testnet.json')).events;

const exchange = JSON.parse(fixtureText('exchange_scope.json'));
/** The exchange hot-wallet demo: XLM deposits by memo ID to a G… account. */
export const EXCHANGE = { scope: parseScope(exchange), snapshot: exchange.snapshot, events: JSON.parse(fixtureText('events_exchange.json')).events };

export const JOURNAL_HEADER = 'row_id,event_ref,customer_ref,asset_id,amount_raw,booked_at,status';
export const REGISTRY_HEADER = 'vault,mux_id,valid_from,valid_until,customer_ref,revision';

/**
 * Audits the demo snapshot; journal/registry are fixture names or { name, bytes } files.
 * @param {{ journal?: string | { name: string, bytes: Uint8Array }, registry?: string | { name: string, bytes: Uint8Array },
 *   snapshot?: any, scope?: any, previous?: any }} [options]
 */
export function run({ journal = 'credits_correct.csv', registry = 'assignments.csv', snapshot = SNAPSHOT, scope = SCOPE, previous } = {}) {
  const file = (f) => (typeof f === 'string' ? { name: f, bytes: fixture(f) } : f);
  return runAudit({ scope, snapshot, registry: file(registry), journal: file(journal), previous });
}

export const finding = (report, ref) => report.findings.find((f) => f.ref === ref);
