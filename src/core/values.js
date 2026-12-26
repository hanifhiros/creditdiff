/**
 * values.js — strict parsers for the scalar formats in CreditDiff inputs (spec A6).
 * Ids and amounts stay exact (BigInt); nothing is converted silently.
 */

export const U64_MAX = 2n ** 64n - 1n;
const I128_MAX = 2n ** 127n - 1n;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Muxed id as plain decimal u64 text (0 is valid) -> BigInt. */
export function parseMuxId(text) {
  const s = String(text ?? '').trim();
  if (!/^(0|[1-9][0-9]*)$/.test(s)) throw new Error(`mux id '${s}' must be a plain decimal integer`);
  const v = BigInt(s);
  if (v > U64_MAX) throw new Error(`mux id ${s} exceeds u64 (max ${U64_MAX})`);
  return v;
}

/** Amount in base units as plain decimal text -> BigInt. */
export function parseAmount(text) {
  const s = String(text ?? '').trim();
  if (!/^[0-9]+$/.test(s)) throw new Error(`amount '${s}' must be a whole number of base units`);
  const v = BigInt(s);
  if (v > I128_MAX) throw new Error(`amount ${s} exceeds the token's i128 range`);
  return v;
}

/** UTC ISO-8601 timestamp -> epoch ms. */
export function parseIsoUtc(text, what) {
  const s = String(text ?? '').trim();
  const t = ISO_UTC.test(s) ? Date.parse(s) : NaN;
  if (Number.isNaN(t)) throw new Error(`${what} '${s}' must be a UTC timestamp like 2026-12-24T02:01:00Z`);
  return t;
}
