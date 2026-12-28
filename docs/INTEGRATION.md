# Exchange integration: two independent scopes

This example uses actual captured Testnet events and **synthetic** operator exports, not a live exchange integration. The adapter does not hold keys or modify credit records.

1. Export the historical address-owner registry independently of the credit journal.
2. Partition exports by network, deposit vault, asset SAC and non-overlapping ledger window. Registry CSV uses vault, mux_id, validity interval, customer_ref and revision. Journal CSV uses row_id, event_ref, customer_ref, asset_id, amount_raw, booked_at and status. Amount is integer stroops; event_ref should be an unambiguous event ID.
3. Generate the example and run the portfolio:

```sh
node scripts/exchange-example.mjs exchange-batch.json
node scripts/portfolio.mjs batch exchange-batch.json exchange-report.json
```

Exit 0 = CLEAN, 1 = ISSUES/WAITING, 2 = INCOMPLETE. The example intentionally fails with issues; both scopes are reported independently. To read live instead of replaying the snapshot, remove the snapshot from each item; RPC retention and coverage apply. Batch limit 20 scopes; no overlapping windows for the same network/vault/asset. Asset values are never added together.

For scheduled runs, treat any non-zero exit as a review gate, store reports locally, and retain original registry/journal bytes to reproduce their hashes. Anonymized reports replace customer references but still include public transaction identifiers and potentially linkable metadata. Do not publish actual customer exports or share reports without authorization.

```sh
node scripts/portfolio.mjs certificate creditdiff-report.json certificate.json
node scripts/portfolio.mjs verify certificate.json
```

The certificate binds report content and snapshot digest only. Anyone can recompute a digest after modifying content; a trusted copy of the original digest or digitally signed external attestation is needed for authenticity. Verify the live chain and source exports independently.
