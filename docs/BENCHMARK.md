# Benchmark: what each reconciliation method catches

Operators usually reconcile deposits by comparing totals, or at best each customer's balance. This benchmark
plants known booking errors into a synthetic month and asks how many each method finds on the same books.

```bash
npm run benchmark                          # 10,000 deposits, seed 42
node scripts/benchmark.mjs --deposits 49975 --seed 7
```

[`scripts/benchmark.mjs`](../scripts/benchmark.mjs) builds N deposits to the demo vault (amounts of 50–1,000 CRED,
about three deposits per customer), an owner registry and a correct journal, then plants 25 faults of every kind
below with a deterministic PRNG. A swap plants two faults, one per deposit involved.

- **Totals check:** on-chain total against booked total for the asset. It can only say *that* something is
  off, never *which* deposit.
- **Customers left unbalanced:** planted faults where at least one customer they touch ends up with
  owed ≠ booked. This is generous to balance checks: an unbalanced customer still has to be investigated by hand,
  and overlapping faults can also unbalance a customer by accident.
- **CreditDiff findings:** planted faults whose deposit (or journal reference) gets a non-MATCH finding, with
  the reason and the rows involved. The benchmark also checks exact primary classification against each planted fault.

## Results

<!-- results -->
| Planted fault | Planted | Totals check | Customers left unbalanced | CreditDiff findings |
| --- | ---: | :---: | ---: | ---: |
| two deposits of different amounts credited to each other’s customer | 50 | **passes** | 50 | 50 |
| two deposits of the same amount credited to each other’s customer | 50 | **passes** | 2 | 50 |
| right customer, amount off by a small fee | 25 | shows a gap | 25 | 25 |
| right customer and amount, same code from another issuer | 25 | shows a gap | 25 | 25 |
| one deposit booked twice | 25 | shows a gap | 25 | 25 |
| deposit never booked | 25 | shows a gap | 25 | 25 |
| credit booked for a deposit that does not exist | 25 | shows a gap | 25 | 25 |
| **All** | **225** | — | **177** | **225** |

10,000 deposits, seed 42: CreditDiff named 225 of 225 planted faults, with 225 correctly classified, 0 false positives, in 588 ms (including CSV parsing and hashing).
<!-- /results -->

## What it shows

- **Swaps are invisible to totals.** Every customer-swap passes a totals check, because the money is all there.
- **Equal-amount swaps are invisible to balances too.** When two equal deposits trade places, every customer's
  balance is still correct; only a per-deposit comparison against the registry catches them.
- **Balance gaps don't point anywhere.** Even when a balance check flags a customer, someone still has to find
  the deposit, the journal row and the right owner. CreditDiff hands over all three.

The data is synthetic: it measures detection on known faults, not how often each fault happens in production.
That needs operator data (see [MARKET.md](MARKET.md)).
