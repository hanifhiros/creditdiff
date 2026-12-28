# Stress benchmark

Synthetic, seeded inputs. Measured on this machine, not production performance. RSS delta is end-minus-start (not peak memory).

| Deposits | Seed | Classified / planted | FP | Audit ms | RSS delta MiB |
|---:|---:|---:|---:|---:|---:|
| 10000 | 42 | 225/225 | 0 | 627 | 143 |
| 25000 | 99 | 225/225 | 0 | 1360 | 131 |
| 49975 | 7 | 225/225 | 0 | 2998 | 162 |
| 49975 | 42 | 225/225 | 0 | 2904 | 47 |

Reproduce: `node scripts/stress.mjs`. The upper limit is 49,975 deposits because planted orphan and duplicate rows consume the 50,000 CSV-row budget. See unit tests for incomplete coverage, conflicts, invalid CSV, tampering and overlapping batch scopes.
