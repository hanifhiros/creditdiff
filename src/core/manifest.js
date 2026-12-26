/**
 * manifest.js — input provenance. SHA-256 digests (WebCrypto, so the browser and
 * Node share one implementation) prove which bytes a report was computed from.
 *
 *   sha256Hex(bytes | string)  -> hex digest
 *   fileDigest(name, bytes)    -> { file, bytes, sha256 }
 */

export async function sha256Hex(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function fileDigest(name, bytes) {
  return { file: name, bytes: bytes.byteLength, sha256: await sha256Hex(bytes) };
}
