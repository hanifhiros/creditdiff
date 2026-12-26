/**
 * decode.js — turns one Stellar RPC contract event into a typed SAC token event.
 *
 * SAC events after CAP-0067 / CAP-0084 (Protocol 30):
 *   transfer  topics [ "transfer", from, to, asset ]   data  i128 | { amount: i128, to_muxed_id: u64 }
 *   mint      topics [ "mint", to, asset ]             data  i128 | { amount: i128, to_muxed_id: u64 }
 * `to` is always the bare contract or account; a W… destination shows up only as
 * `to_muxed_id`, so attribution relies entirely on that field. Legacy four-topic
 * mint events ([mint, admin, to, asset]) are accepted too. Other event kinds
 * (burn, clawback, approve, set_admin…) keep only their envelope.
 */

import { decodeScVal, mapToObject } from '../core/xdr.js';
import { contractId } from '../core/strkey.js';

/** Event kinds that move tokens *to* an address and can therefore be deposits. */
export const CREDIT_KINDS = new Set(['transfer', 'mint']);

/**
 * @returns {{ event_id, tx_hash, ledger, closed_at, op_index, contract, kind, successful,
 *             to?, asset?, amount?: bigint, mux_id?: bigint|null }}
 * @throws when a credit event does not have the SAC shape.
 */
export function decodeEvent(raw) {
  const topics = (raw.topic ?? []).map((t) => decodeScVal(t));
  const kind = topics[0]?.type === 'symbol' ? topics[0].value : null;
  const event = {
    event_id: raw.id,
    tx_hash: raw.txHash,
    ledger: raw.ledger,
    closed_at: raw.ledgerClosedAt ?? null,
    op_index: raw.operationIndex ?? null,
    contract: contractId(raw.contractId),
    kind,
    successful: raw.inSuccessfulContractCall !== false,
  };
  if (!CREDIT_KINDS.has(kind)) return event;

  const expected = kind === 'transfer' ? [4] : [3, 4];
  if (!expected.includes(topics.length)) throw new Error(`${kind} event ${raw.id} has ${topics.length} topics`);
  const to = topics[topics.length - 2];
  const asset = topics[topics.length - 1];
  if (to.type !== 'address') throw new Error(`${kind} event ${raw.id}: destination topic is ${to.type}, not an address`);
  if (asset.type !== 'string') throw new Error(`${kind} event ${raw.id}: asset topic is ${asset.type}, not a string`);

  const data = decodeScVal(raw.value);
  let amount = data;
  let muxId = null;
  if (data.type === 'map') {
    const fields = mapToObject(data);
    amount = fields.amount;
    if (fields.to_muxed_id?.type === 'u64') muxId = fields.to_muxed_id.value;
  }
  if (amount?.type !== 'i128') throw new Error(`${kind} event ${raw.id} has no i128 amount`);

  return { ...event, to: to.value.address, asset: asset.value, amount: amount.value, mux_id: muxId };
}
