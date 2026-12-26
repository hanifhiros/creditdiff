/**
 * strkey.js — Stellar strkey encoding/decoding for the address kinds CreditDiff reads.
 *
 *   contractId(text, { muxed })  canonical C… for a C…/hex id (or a W… with muxed: true)
 *   depositAddress(text)         canonical base address a deposit lands on: C… for C/W/hex, G… for G/M
 *   muxedContractAddress(c, id)  the W… deposit address of mux id `id` on contract `c`
 *
 * Zero dependency. Supports:
 *   G…  account addresses (32-byte ed25519 public key)
 *   C…  contract addresses (32-byte hash)
 *   M…  muxed account addresses (G payload + uint64 id)
 *   W…  muxed contract addresses (C payload + uint64 id, CAP-84 / Protocol 30)
 *
 * Layout: version byte | payload (+ 8-byte id for muxed kinds) | CRC16/XMODEM, base32.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const VERSION = { account: 0x30, muxedAccount: 0x60, contract: 0x10, muxedContract: 0xb0 };
const CRC16_POLY = 0x1021;

/** CRC16/XMODEM of a byte array, returned as [high byte, low byte]. */
export function crc16Xmodem(bytes) {
  let crc = 0x0000;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ CRC16_POLY) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return [(crc >> 8) & 0xff, crc & 0xff];
}

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const out = [];
  let bits = 0;
  let value = 0;
  for (const ch of str) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error(`Invalid character '${ch}' in strkey`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (bits >= 5 || ((value << (5 - bits)) & 31) !== 0) {
    throw new Error('Invalid padding in strkey');
  }
  return Uint8Array.from(out);
}

/** Encodes a kind ('account' | 'muxedAccount' | 'contract' | 'muxedContract'). */
export function strkeyEncode(kind, payload, muxedId = 0n) {
  const version = VERSION[kind];
  if (version === undefined) throw new Error(`Unknown strkey kind: ${kind}`);
  if (!(payload instanceof Uint8Array) || payload.length !== 32) {
    throw new Error(`${kind} payload must be 32 bytes`);
  }
  if (muxedId < 0n || muxedId > 0xffffffffffffffffn) {
    throw new Error('Muxed id must fit in u64');
  }
  const idBytes = new Uint8Array(8);
  for (let i = 0; i < 8; i++) idBytes[7 - i] = Number((muxedId >> BigInt(8 * i)) & 0xffn);
  const body = kind.startsWith('muxed') ? [...payload, ...idBytes] : [...payload];
  const withVersion = new Uint8Array([version, ...body]);
  const [crcHi, crcLo] = crc16Xmodem(withVersion);
  return base32Encode(new Uint8Array([...withVersion, crcLo, crcHi]));
}

const PREFIX_TO_KIND = { G: 'account', M: 'muxedAccount', C: 'contract', W: 'muxedContract' };

/** Decodes a strkey into { kind, payload (Uint8Array, 32 bytes), muxedId (BigInt|null) }. */
export function strkeyDecode(strkey) {
  if (typeof strkey !== 'string' || strkey.length < 5) throw new Error('strkey too short');
  const kind = PREFIX_TO_KIND[strkey[0]];
  if (!kind) throw new Error(`Unknown strkey prefix '${strkey[0]}'`);
  const bytes = base32Decode(strkey);
  const totalLen = kind.startsWith('muxed') ? 43 : 35;
  if (bytes.length !== totalLen) throw new Error(`Wrong byte length for ${kind} strkey: got ${bytes.length}, want ${totalLen}`);
  const version = bytes[0];
  if (version !== VERSION[kind]) throw new Error(`Version byte does not match prefix '${strkey[0]}'`);
  const body = bytes.subarray(0, totalLen - 2);
  const [crcHi, crcLo] = crc16Xmodem(body);
  if (bytes[totalLen - 2] !== crcLo || bytes[totalLen - 1] !== crcHi) {
    throw new Error('strkey checksum mismatch');
  }
  const payload = bytes.subarray(1, 33);
  let muxedId = null;
  if (kind.startsWith('muxed')) {
    muxedId = 0n;
    for (let i = 33; i < 41; i++) muxedId = (muxedId << 8n) | BigInt(bytes[i]);
  }
  return { kind, payload, muxedId };
}

const HEX64 = /^[0-9a-fA-F]{64}$/;

function hexBytes(hex) {
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

/**
 * Canonical C… form of a contract id given as a C… strkey or 64-char hex.
 * With `{ muxed: true }` a W… muxed contract address is accepted too and collapses
 * to its base contract. Throws on anything else.
 */
const contractCache = new Map(); // CSV columns repeat the same few ids on every row

export function contractId(text, { muxed = false } = {}) {
  const key = `${muxed}:${text}`;
  if (!contractCache.has(key)) {
    let value;
    try { value = { id: toContractId(text, muxed) }; } catch (err) { value = { err }; }
    if (contractCache.size > 1000) contractCache.clear();
    contractCache.set(key, value);
  }
  const { id, err } = contractCache.get(key);
  if (err) throw err;
  return id;
}

function toContractId(text, muxed) {
  const s = String(text ?? '').trim();
  if (HEX64.test(s)) return strkeyEncode('contract', hexBytes(s));
  let decoded = null;
  try { decoded = strkeyDecode(s.toUpperCase()); } catch { /* reported below */ }
  if (decoded?.kind === 'contract' || (muxed && decoded?.kind === 'muxedContract')) return strkeyEncode('contract', decoded.payload);
  throw new Error(`'${s}' is not a contract address (C…${muxed ? ' or W…' : ''})`);
}

/**
 * The base address deposits land on: a vault contract (C…, hex, or any of its W… addresses)
 * or a hot-wallet account (G…, or any of its M… addresses). Events always name this base
 * address; the customer id travels separately as `to_muxed_id` (W/M id or memo ID).
 */
export function depositAddress(text) {
  const s = String(text ?? '').trim();
  try { return contractId(s, { muxed: true }); } catch { /* not a contract; try an account */ }
  let decoded = null;
  try { decoded = strkeyDecode(s.toUpperCase()); } catch { /* reported below */ }
  if (decoded?.kind === 'account' || decoded?.kind === 'muxedAccount') return strkeyEncode('account', decoded.payload);
  throw new Error(`'${s}' is not a vault contract (C…/W…) or a deposit account (G…/M…)`);
}

/** Builds the W… address for a base contract (C… or hex) and a u64 mux id. */
export function muxedContractAddress(contract, muxedId) {
  return strkeyEncode('muxedContract', strkeyDecode(contractId(contract)).payload, BigInt(muxedId));
}
