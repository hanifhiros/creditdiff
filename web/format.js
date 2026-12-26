/** Display helpers and the plain-language meaning of every finding code and run status. */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class Safe {
  constructor(text) { this.safe = text; }
  toString() { return this.safe; }
}
export const raw = (text) => new Safe(text);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
const part = (v) => (v instanceof Safe ? v.safe : Array.isArray(v) ? v.map(part).join('') : v == null || v === false ? '' : esc(v));

/** Tagged template that HTML-escapes every interpolated value; CSV content is untrusted (spec A10). */
export function html(strings, ...values) {
  return raw(strings.reduce((out, s, i) => out + part(values[i - 1]) + s));
}

const DECIMALS = 7n; // every Stellar Asset Contract uses 7 decimals
const group = new Intl.NumberFormat('en-US');

/** Base units -> "1,300" / "0.0000001" / "-300". */
export function units(rawValue) {
  const v = BigInt(rawValue);
  const mag = v < 0n ? -v : v;
  const scale = 10n ** DECIMALS;
  const frac = (mag % scale).toString().padStart(Number(DECIMALS), '0').replace(/0+$/, '');
  return `${v < 0n ? '−' : ''}${group.format(mag / scale)}${frac ? `.${frac}` : ''}`;
}

/** "CRED:G…" -> "CRED", "native" -> "XLM", contract ids shortened. */
export function assetCode(asset) {
  if (asset === 'native') return 'XLM';
  const [code, issuer] = String(asset).split(':');
  return issuer ? code : short(code);
}

export const short = (id, head = 6, tail = 6) => {
  const s = String(id ?? '');
  return s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s;
};

export const explorerTx = (network, hash) =>
  `https://stellar.expert/explorer/${network === 'mainnet' ? 'public' : 'testnet'}/tx/${hash}`;
export const explorerContract = (network, id) =>
  `https://stellar.expert/explorer/${network === 'mainnet' ? 'public' : 'testnet'}/contract/${id}`;

/** tone: bad (needs action) · wait · ok · muted (no conclusion possible). */
export const CODE_INFO = {
  WRONG_CUSTOMER: { label: 'Wrong customer', tone: 'bad', next: 'Check withdrawals on both accounts, then reverse the credit from the booked customer and post it to the registry owner.' },
  WRONG_AMOUNT: { label: 'Wrong amount', tone: 'bad', next: 'Compare the booked amount with the on-chain amount; look for decimal conversion errors or fees taken at booking.' },
  WRONG_ASSET: { label: 'Wrong asset', tone: 'bad', next: 'The journal names a different asset — often the same code from another issuer. Re-book in the asset that arrived.' },
  DUPLICATE: { label: 'Duplicate', tone: 'bad', next: 'Confirm whether the rows are a split payment; if not, reverse the extra postings.' },
  MISSING: { label: 'Missing', tone: 'bad', next: 'No final credit after the posting deadline. Post the deposit to the registry owner, or document why it is held.' },
  ORPHAN_CREDIT: { label: 'Orphan credit', tone: 'bad', next: 'A posted credit with no deposit in the audited window. Check where it came from and the journal export filter.' },
  AMBIGUOUS_REF: { label: 'Ambiguous ref', tone: 'bad', next: 'The journal points at a transaction holding several deposits. Export event ids instead of transaction hashes.' },
  UNMAPPED: { label: 'Unmapped', tone: 'bad', next: 'No owner for this mux id at deposit time. Load the registry version that was in force; never guess the owner.' },
  CONFLICT: { label: 'Registry conflict', tone: 'bad', next: 'Several registry intervals claim this mux id. Fix the registry at its source, then re-run.' },
  OUT_OF_SCOPE: { label: 'No memo / mux id', tone: 'bad', next: 'The deposit arrived without a memo ID or muxed id, so the chain does not say whose it is. Attribute it manually (often a support ticket), then book it.' },
  PENDING: { label: 'Pending', tone: 'wait', next: 'Still inside the posting deadline. Re-run once the deadline has passed.' },
  UNVERIFIED: { label: 'Unverified', tone: 'muted', next: 'Part of the evidence is missing. Re-read the missing ledgers or fix the rejected rows; no conclusion is drawn until then.' },
  MATCH: { label: 'Match', tone: 'ok', next: 'Nothing to do.' },
};

export const STATUS_INFO = {
  CLEAN: { title: 'Clean', tone: 'ok', text: 'Every deposit in the window was credited to the right customer, in the right asset and amount.' },
  ISSUES: { title: 'Issues found', tone: 'bad', text: 'Some deposits were not credited as the chain and the registry say they should have been.' },
  WAITING: { title: 'Waiting', tone: 'wait', text: 'Nothing is wrong yet, but some deposits are still inside the posting deadline.' },
  INCOMPLETE: { title: 'Incomplete', tone: 'muted', text: 'Some evidence could not be read, so this run draws no conclusions. Fix the items below and run again.' },
};

const ICONS = {
  ok: '<path d="M5 10.5l3.2 3L15 7"/>',
  bad: '<path d="M10 6v5M10 14h.01"/>',
  wait: '<path d="M10 6v4l2.5 2"/>',
  muted: '<path d="M6.5 10h7"/>',
};
export const icon = (tone) => raw(`<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.25"/>${ICONS[tone]}</svg>`);

export const pill = (code) => {
  const info = CODE_INFO[code];
  return html`<span class="pill tone-${info.tone}">${icon(info.tone)}${info.label}</span>`;
};
