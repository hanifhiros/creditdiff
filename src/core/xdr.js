/**
 * xdr.js — a focused SCVal decoder for Stellar Asset Contract events.
 *
 * CreditDiff only reads contract events, so instead of shipping a full XDR toolkit
 * it decodes exactly the value shapes an SAC event can contain: symbols, strings,
 * bytes, integers up to 256 bits, vectors, maps and addresses (account, muxed
 * account, contract, muxed contract, claimable balance, liquidity pool).
 *
 * Layout follows stellar-xdr for Protocol 30: SCV_VEC / SCV_MAP are optional
 * pointers ([present u32][count u32][items…]) and SCAddress arm 5 is the CAP-0084
 * muxed contract { id u64, contractId }. test/reader.test.mjs checks the decoder
 * against real testnet captures.
 *
 *   decodeScVal(base64)  -> { type, value }
 *   addressScVal(G…|C…)  -> base64 SCV_ADDRESS, for getEvents topic filters
 *   mapToObject(mapVal)  -> { [symbol]: { type, value } }
 */

import { strkeyEncode, strkeyDecode } from './strkey.js';

const SCV = {
  BOOL: 0, VOID: 1, ERROR: 2, U32: 3, I32: 4, U64: 5, I64: 6, TIMEPOINT: 7,
  DURATION: 8, U128: 9, I128: 10, U256: 11, I256: 12, BYTES: 13, STRING: 14,
  SYMBOL: 15, VEC: 16, MAP: 17, ADDRESS: 18,
};

/** Minimal big-endian reader over a byte array with bounds checks. */
class XdrReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }
  read(n) {
    if (this.pos + n > this.bytes.length) {
      throw new Error(`XDR truncated: need ${n} bytes at offset ${this.pos}, have ${this.bytes.length - this.pos}`);
    }
    const out = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
  readU32() {
    const b = this.read(4);
    return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  }
  readBytesAsBig(n) {
    let v = 0n;
    const b = this.read(n);
    for (const byte of b) v = (v << 8n) | BigInt(byte);
    return v;
  }
  readOptionalBool() {
    const flag = this.readU32();
    if (flag === 0) return false;
    if (flag !== 1) throw new Error(`XDR optional flag is neither 0 nor 1 (${flag})`);
    return true;
  }
}

function pad4(n) { return (4 - (n % 4)) % 4; }

function toHex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

function tryStrkey(kind, payload, id) {
  try {
    const address = strkeyEncode(kind, payload, id);
    return { kind, address, muxedId: id };
  } catch {
    // Unknown strkey kind (e.g. future protocol additions): keep the raw hex so
    // the audit can still attribute and quarantine instead of crashing.
    const address = kind === 'muxedAccount' || kind === 'muxedContract'
      ? `${toHex(payload)}#${id}`
      : toHex(payload);
    return { kind: 'unknown', address, muxedId: id, raw_kind: kind };
  }
}

/** Decodes the SCAddress union payload at the reader's current position. */
function decodeAddress(reader) {
  const arm = reader.readU32();
  // arm 0: AccountID — itself a MuxedAccount union on CryptoKeyType.
  if (arm === 0) {
    const keyType = reader.readU32();
    if (keyType === 0) return tryStrkey('account', reader.read(32), 0n);
    if (keyType === 128) {
      const id = reader.readBytesAsBig(8);
      return tryStrkey('muxedAccount', reader.read(32), id);
    }
    if (keyType === 1 || keyType === 2) {
      // pre-auth tx / hash-x: 32-byte payload, not an account strkey.
      const payload = reader.read(32);
      return { kind: 'unknown', address: toHex(payload), raw_kind: keyType === 1 ? 'preAuth' : 'hashX' };
    }
    throw new Error(`Unsupported MuxedAccount key type ${keyType}`);
  }
  if (arm === 1) return tryStrkey('contract', reader.read(32), 0n);
  if (arm === 2) {
    const id = reader.readBytesAsBig(8);
    return tryStrkey('muxedAccount', reader.read(32), id);
  }
  if (arm === 3) {
    const cbType = reader.readU32();
    if (cbType !== 0) throw new Error(`Unsupported ClaimableBalanceID variant ${cbType}`);
    return { kind: 'claimableBalance', address: toHex(reader.read(32)) };
  }
  if (arm === 4) return { kind: 'liquidityPool', address: toHex(reader.read(32)) };
  if (arm === 5) {
    const id = reader.readBytesAsBig(8);
    return tryStrkey('muxedContract', reader.read(32), id);
  }
  throw new Error(`Unsupported SCAddress variant ${arm}`);
}

/** Decodes one SCVal value at the reader's current position. */
function decodeScValFromReader(reader) {
  const disc = reader.readU32();
  switch (disc) {
    case SCV.BOOL: return { type: 'bool', value: reader.read(4)[3] === 1 };
    case SCV.VOID: return { type: 'void', value: null };
    case SCV.ERROR: {
      const kind = reader.readU32();
      const code = reader.readU32();
      return { type: 'error', value: code, errorKind: kind };
    }
    case SCV.U32: return { type: 'u32', value: reader.readU32() };
    case SCV.I32: {
      const raw = reader.readU32();
      return { type: 'i32', value: raw > 0x7fffffff ? raw - 0x100000000 : raw };
    }
    case SCV.U64: return { type: 'u64', value: reader.readBytesAsBig(8) };
    case SCV.I64: {
      const v = reader.readBytesAsBig(8);
      return { type: 'i64', value: v >= 0x8000000000000000n ? v - 0x10000000000000000n : v };
    }
    case SCV.TIMEPOINT:
    case SCV.DURATION:
      return { type: 'u64', value: reader.readBytesAsBig(8) };
    case SCV.U128: {
      const hi = reader.readBytesAsBig(8);
      const lo = reader.readBytesAsBig(8);
      return { type: 'u128', value: hi * 0x10000000000000000n + lo };
    }
    case SCV.I128: {
      const hi = reader.readBytesAsBig(8);
      const lo = reader.readBytesAsBig(8);
      const unsigned = hi * 0x10000000000000000n + lo;
      const value = hi >= 0x8000000000000000n ? unsigned - 0x20000000000000000000000000000000n : unsigned;
      return { type: 'i128', value };
    }
    case SCV.U256: {
      const v = reader.readBytesAsBig(32);
      return { type: 'u256', value: v };
    }
    case SCV.I256: {
      const v = reader.readBytesAsBig(32);
      const value = v >= 0x8000000000000000000000000000000000000000000000000000000000000000n
        ? v - 0x10000000000000000000000000000000000000000000000000000000000000000n : v;
      return { type: 'i256', value };
    }
    case SCV.BYTES:
    case SCV.STRING:
    case SCV.SYMBOL: {
      const len = reader.readU32();
      if (len > 4096) throw new Error(`String-like field too long (${len} bytes)`);
      const raw = reader.read(len);
      reader.read(pad4(len));
      return {
        type: disc === SCV.STRING ? 'string' : disc === SCV.SYMBOL ? 'symbol' : 'bytes',
        value: disc === SCV.BYTES ? toHex(raw) : new TextDecoder().decode(raw),
      };
    }
    case SCV.VEC: {
      if (!reader.readOptionalBool()) return { type: 'vec', value: null };
      const n = reader.readU32();
      const items = [];
      for (let i = 0; i < n; i++) items.push(decodeScValFromReader(reader));
      return { type: 'vec', value: items };
    }
    case SCV.MAP: {
      if (!reader.readOptionalBool()) return { type: 'map', value: null };
      const n = reader.readU32();
      const entries = [];
      for (let i = 0; i < n; i++) {
        const key = decodeScValFromReader(reader);
        const val = decodeScValFromReader(reader);
        entries.push([key, val]);
      }
      return { type: 'map', value: entries };
    }
    case SCV.ADDRESS:
      return { type: 'address', value: decodeAddress(reader) };
    default:
      throw new Error(`Unsupported SCVal discriminant ${disc}`);
  }
}

/** Decodes a base64 SCVal blob (event topic or event data). */
export function decodeScVal(base64) {
  const binary = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const reader = new XdrReader(binary);
  const value = decodeScValFromReader(reader);
  if (reader.pos !== binary.length) throw new Error(`XDR has ${binary.length - reader.pos} trailing bytes`);
  return value;
}

/** Flattens a decoded map into a plain object keyed by symbol/string names. */
export function mapToObject(decodedMap) {
  if (decodedMap.type !== 'map' || !decodedMap.value) throw new Error('Expected a map value');
  const out = {};
  for (const [key, val] of decodedMap.value) {
    const name = key.type === 'symbol' || key.type === 'string' ? key.value : `#${key.type}`;
    out[name] = val;
  }
  return out;
}

/** Base64 XDR of an SCV_ADDRESS for a G… account or C… contract (topic filters match exact bytes). */
export function addressScVal(address) {
  const { kind, payload } = strkeyDecode(address);
  if (kind !== 'account' && kind !== 'contract') throw new Error(`${address} is not a G… or C… address`);
  const head = kind === 'account' ? [0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 18, 0, 0, 0, 1];
  return btoa(String.fromCharCode(...head, ...payload));
}
