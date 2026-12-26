# Operator interview kit

Twenty minutes, one person who handles deposits at an exchange, custodial wallet or payment app on Stellar.
Record answers anonymously in [LOG.md](LOG.md) (no company or person names unless they agree in writing).

## Before the call

- Ask for 20 minutes "about how you reconcile incoming Stellar deposits". Don't pitch first.
- Have the live demo open: https://creditdiff.hackathon-62b.workers.dev (Exchange hot wallet case).

## Questions

1. How do customers deposit to you on Stellar: memo ID, M… address, contract address, something else?
2. Walk me through the last time a deposit was missing or credited to the wrong person. How was it found?
   Who fixed it? How long did it take from report to fix?
3. Roughly how many "deposit missing / wrong memo" tickets per week or month?
4. How do you check today that the books match the chain: totals, per customer, per transaction? How often?
5. Where does the memo-ID → customer table live? Is it separate from the ledger that books the credit?
6. What does your credit journal export look like? (Ask for the header row only.)
7. If a tool listed every deposit that doesn't match, with the transaction and the journal row, what would you do
   with it on day one? What would stop you from using it?
8. *Show the demo (2 minutes): Exchange hot wallet case, then "Use the demo's corrected journal".*
   What is missing for you to run it on a real day?
9. Would you run it on one real batch this month if it stays on your machine? Who else would need to say yes?

## After the call

Fill one entry in LOG.md within the day. The strongest signals, in order: a concrete past incident with a cost;
an agreed real-batch run; a shared journal header; a second contact introduced.
