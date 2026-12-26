/**
 * Demo cases: real testnet deposits (recorded in fixtures/demo_scope.json for the vault and
 * fixtures/exchange_scope.json for the exchange hot wallet) audited against synthetic registries
 * and journals that each break one rule. Bundled at build time, so the demo works offline.
 */
import demoScope from '../fixtures/demo_scope.json';
import exchangeScope from '../fixtures/exchange_scope.json';
import exchangeRegistry from '../fixtures/exchange_registry.csv';
import exchangeJournal from '../fixtures/exchange_journal.csv';
import exchangeFixed from '../fixtures/exchange_journal_fixed.csv';
import assignments from '../fixtures/assignments.csv';
import assignmentsConflict from '../fixtures/assignments_conflict.csv';
import correct from '../fixtures/credits_correct.csv';
import swapped from '../fixtures/credits_swapped.csv';
import equalSwap from '../fixtures/credits_equal_swap.csv';
import duplicate from '../fixtures/credits_duplicate.csv';
import mixed from '../fixtures/credits_mixed.csv';

const { snapshot, ...scope } = demoScope;

/** From the fourth deposit on, the ledgers "fail to read", as during an RPC outage. */
const outageFrom = snapshot.deposits[3].ledger;
const outage = {
  ...snapshot,
  complete: false,
  missing: [{ from: outageFrom, to: snapshot.ledger_end, reason: 'simulated RPC outage in the demo' }],
  deposits: snapshot.deposits.filter((d) => d.ledger < outageFrom),
};

const file = (name, text) => ({ name, bytes: new TextEncoder().encode(text) });

export const DEMO_SCOPE = scope;
const fixed = file('credits_correct.csv', correct);
const { snapshot: exchangeSnapshot, ...exchange } = exchangeScope;

const boundary = snapshot.deposits[0].ledger;
const handoverRegistry = assignments.replace(/,1001,[^,]+,,acct_alpha,R7/, ',1001,' + boundary + ',,acct_alpha,R8').trimEnd() + '\n' +
  [scope.vault, '1001', boundary - 1, boundary, 'acct_former', 'R7'].join(',') + '\n';
const staleJournal = correct.replace(',acct_alpha,', ',acct_former,');
export const SCENARIOS = [
  {
    id: 'exchange', title: 'Exchange hot wallet · XLM by memo ID', expect: 'ISSUES', scope: exchange, snapshot: exchangeSnapshot,
    blurb: 'How most exchanges take deposits today: one G… account, a memo ID per customer. Two 40 XLM deposits credited to each other, and one sent without a memo.',
    registry: file('exchange_registry.csv', exchangeRegistry), journal: file('exchange_journal.csv', exchangeJournal),
    fixed: file('exchange_journal_fixed.csv', exchangeFixed),
  },
  {
    id: 'swapped', title: 'Swapped customers', expect: 'ISSUES',
    blurb: 'Alpha’s 500 CRED and Bravo’s 200 CRED were credited to each other. The day’s totals still balance.',
    registry: file('assignments.csv', assignments), journal: file('credits_swapped.csv', swapped),
  },
  {
    id: 'equal', title: 'Equal-amount swap', expect: 'ISSUES',
    blurb: 'Two 200 CRED deposits swapped. Every balance — total and per customer — still checks out.',
    registry: file('assignments.csv', assignments), journal: file('credits_equal_swap.csv', equalSwap),
  },
  {
    id: 'handover', title: 'Owner changed at ledger boundary', expect: 'ISSUES',
    blurb: 'A recorded transfer lands in the first ledger of a new assignment interval; a stale journal credits the former owner.',
    registry: file('handover_registry.csv', handoverRegistry), journal: file('handover_stale_journal.csv', staleJournal),
  },
  {
    id: 'mixed', title: 'Mixed faults', expect: 'ISSUES',
    blurb: 'A credit stuck in “pending”, a short amount, a look-alike asset and a credit with no deposit.',
    registry: file('assignments.csv', assignments), journal: file('credits_mixed.csv', mixed),
  },
  {
    id: 'duplicate', title: 'Duplicate posting', expect: 'ISSUES',
    blurb: 'One deposit booked twice.',
    registry: file('assignments.csv', assignments), journal: file('credits_duplicate.csv', duplicate),
  },
  {
    id: 'conflict', title: 'Registry conflict', expect: 'ISSUES',
    blurb: 'The registry hands mux 1002 to a second owner without closing the first interval.',
    registry: file('assignments_conflict.csv', assignmentsConflict), journal: file('credits_correct.csv', correct),
  },
  {
    id: 'outage', title: 'RPC outage', expect: 'INCOMPLETE',
    blurb: `Ledgers ${outageFrom}–${snapshot.ledger_end} could not be read (simulated). The audit refuses to call anything clean.`,
    registry: file('assignments.csv', assignments), journal: file('credits_correct.csv', correct), snapshot: outage,
  },
  {
    id: 'correct', title: 'Correct journal', expect: 'CLEAN',
    blurb: 'Every deposit credited to its owner.',
    registry: file('assignments.csv', assignments), journal: file('credits_correct.csv', correct),
  },
].map((s) => ({ scope, snapshot, fixed, ...s }));
