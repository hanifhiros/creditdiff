# Stress benchmark

Synthetic, seeded inputs. Measured on this machine, not production performance. RSS delta is end-minus-start (not peak memory).

| Deposits | Seed | Classified / planted | FP | Audit ms | RSS delta MiB |
|---:|---:|---:|---:|---:|---:|
| 10000 | 42 | 225/225 | 0 | 569 | 143 |
| 25000 | 99 | 225/225 | 0 | 1075 | 132 |
| 49975 | 7 | 225/225 | 0 | 2136 | 148 |
| 50000 | 7 | 250/250 | 0 | 2828 | 187 |
| 50000 | 42 | 250/250 | 0 | 2520 | 70 |

Reproduce: `node scripts/stress.mjs`. The boundary runs audit exactly 50,000 deposits and 50,000 registry/journal rows. At the cap, 25 extra missing credits offset orphan and duplicate rows; 250 anomalies are planted instead of 225. See unit tests for incomplete coverage, conflicts, invalid CSV, tampering and overlapping batch scopes.
