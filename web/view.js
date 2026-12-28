/** Pure render functions: state in, escaped HTML out. */
import { html, raw, units, assetCode, short, explorerTx, explorerContract, CODE_INFO, STATUS_INFO, icon, pill } from './format.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const PREVIEW_ROWS = 5;

/** One import card body: summary line, first rows, and every row the parser refused. */
export function importBody(file) {
  if (!file) return html`<p class="empty">No file yet.</p>`;
  if (file.error) return html`<p class="file-line"><b>${file.name}</b></p><p class="error">${file.error}</p>`;
  const { header, rows, issues } = file.csv;
  return html`
    <p class="file-line"><b>${file.name}</b> <span class="muted">${plural(rows.length, 'row')}${issues.length ? '' : ' · all readable'}</span></p>
    <div class="preview"><table>
      <thead><tr><th>line</th>${header.map((h) => html`<th>${h}</th>`)}</tr></thead>
      <tbody>${rows.slice(0, PREVIEW_ROWS).map((r) => html`<tr><td>${r.line}</td>${header.map((h) => html`<td title="${r.data[h]}">${r.data[h]}</td>`)}</tr>`)}</tbody>
    </table></div>
    ${rows.length > PREVIEW_ROWS ? html`<p class="muted small">…and ${rows.length - PREVIEW_ROWS} more</p>` : ''}
    ${issues.length ? html`<ul class="issues">${issues.map((i) => html`<li>Line ${i.line}: ${i.reason}</li>`)}</ul>` : ''}`;
}

function headline(r) {
  const { summary: s, counts } = r;
  if (r.status === 'CLEAN' && !s.deposits) return 'No deposits or posted credits in this ledger window.';
  if (r.status === 'CLEAN') return `All ${plural(s.deposits, 'deposit')} matched owner, asset and amount.`;
  if (r.status === 'WAITING') return `${plural(counts.PENDING, 'deposit')} still inside the ${r.scope.sla_seconds / 60}-minute posting deadline; nothing wrong so far.`;
  if (r.status === 'INCOMPLETE') return STATUS_INFO.INCOMPLETE.text;
  return `${plural(s.attention, 'finding')} need${s.attention === 1 ? 's' : ''} attention; ${s.matched} of ${plural(s.deposits, 'deposit')} matched.`;
}

const sourceLabel = (ctx, r) => ({
  live: `Live read of ${r.scope.network} ledgers ${r.coverage.ledgers}`,
  demo: `Demo · recorded ${r.scope.network} ledgers ${r.coverage.ledgers}`,
  snapshot: `Saved snapshot of ${r.scope.network} ledgers ${r.coverage.ledgers}`,
}[ctx.source]);

const FILTERS = {
  attention: { label: 'Needs attention', test: (f) => CODE_INFO[f.code].tone !== 'ok' },
  all: { label: 'All', test: () => true },
};

export function results(r, ctx) {
  const info = STATUS_INFO[r.status];
  const asset = r.totals[0] ? assetCode(r.totals[0].asset) : '';
  const main = r.totals[0];
  const balanced = main && main.chain === main.posted && r.totals.length === 1;
  const visible = r.findings.filter((f) => (FILTERS[ctx.filter] ?? { test: (x) => x.code === ctx.filter }).test(f));
  const codes = Object.keys(CODE_INFO).filter((c) => r.counts[c]);
  const chip = (id, label, n) => html`<button type="button" class="chip" data-filter="${id}" aria-pressed="${ctx.filter === id}">${label} <span>${n}</span></button>`;

  return html`
    <div class="status tone-${info.tone}">
      ${icon(info.tone)}
      <div class="status-body">
        <p class="eyebrow">${sourceLabel(ctx, r)} · audit <span class="mono">${r.run_id}</span></p>
        <h2>${info.title}</h2>
        <p>${headline(r)}</p>
        ${r.status_reasons.length ? html`<ul class="status-reasons">${r.status_reasons.map((x) => html`<li>${x}</li>`)}</ul>` : ''}
      </div>
      ${ctx.source !== 'live' ? html`<button type="button" class="button ghost small" data-action="live">Re-read from ${r.scope.network}</button>` : ''}
    </div>

    ${r.changes ? changes(r) : ''}
    <div class="kpis">
      <div class="kpi"><span class="kpi-label">${r.status === 'INCOMPLETE' ? 'Deposits read' : 'Deposits audited'}</span><span class="kpi-value">${r.summary.deposits}</span><span class="kpi-sub">${main ? `${units(main.chain)} ${asset} on-chain` : ''}</span></div>
      <div class="kpi"><span class="kpi-label">Matched</span><span class="kpi-value">${r.summary.matched}</span><span class="kpi-sub">owner, asset and amount agree</span></div>
      <div class="kpi ${r.summary.attention ? 'tone-bad' : ''}"><span class="kpi-label">${r.status === 'INCOMPLETE' ? 'Unverified findings' : 'Need attention'}</span><span class="kpi-value">${r.status === 'INCOMPLETE' ? r.counts.UNVERIFIED : r.summary.attention}</span><span class="kpi-sub">${r.status === 'INCOMPLETE' ? 're-read or fix inputs before sign-off' : r.counts.PENDING ? `${r.counts.PENDING} more pending` : 'findings to resolve'}</span></div>
      <div class="kpi ${r.summary.affected_raw !== '0' ? 'tone-bad' : ''}"><span class="kpi-label">Credited to the wrong customer</span><span class="kpi-value">${r.status === 'INCOMPLETE' ? 'Unknown' : units(r.summary.affected_raw)} <small>${r.status === 'INCOMPLETE' ? '' : asset}</small></span><span class="kpi-sub">${r.status === 'INCOMPLETE' ? 'coverage or inputs incomplete' : 'value of mis-attributed deposits'}</span></div>
    </div>

    ${balanced && r.summary.attention ? html`
      <div class="callout">
        <b>Totals agree.</b> ${units(main.chain)} ${asset} arrived on-chain and ${units(main.posted)} ${asset} was booked —
        yet ${plural(r.summary.attention, 'finding')} appeared in the owner-level audit.
        ${!r.delta_partial && r.customer_delta.length && r.customer_delta.every(d => d.delta === '0') ? html` <b>Every customer balance also agrees.</b>` : ''}
      </div>` : ''}

    <section class="card">
      <div class="card-head">
        <h2>Findings</h2>
        <div class="chips" role="group" aria-label="Filter findings">
          ${r.summary.attention || r.counts.PENDING || r.counts.UNVERIFIED ? chip('attention', 'Needs attention', r.findings.filter(FILTERS.attention.test).length) : ''}
          ${chip('all', 'All', r.findings.length)}
          ${codes.length > 1 ? codes.map((c) => chip(c, CODE_INFO[c].label, r.counts[c])) : ''}
        </div>
      </div>
      <div class="table-wrap">
        <table class="findings">
          <thead><tr><th>Finding</th><th>Deposit</th><th class="num">Amount</th><th>Registry owner</th><th>Booked to</th><th>Why</th><th><span class="visually-hidden">Details</span></th></tr></thead>
          <tbody>${visible.length ? visible.map(findingRow) : html`<tr><td colspan="7" class="empty">Nothing in this filter.</td></tr>`}</tbody>
        </table>
      </div>
    </section>

    ${ctx.source === 'demo' && ctx.scenario && r.status === 'ISSUES' && ctx.scenario.id === 'equal' ? html`
      <div class="guided-next"><div><b>Ready to verify the fix?</b><p>Re-audit the corrected synthetic journal against the same chain snapshot.</p></div><button type="button" class="button primary" data-action="fixed">Re-audit corrected demo</button></div>` : ''}

    <div class="grid2">
      <section class="card">
        <div class="card-head"><h2>Per-customer balance</h2>${r.delta_partial ? html`<span class="tag">partial</span>` : ''}</div>
        <p class="muted small">What each customer is owed by the registry, against what the journal booked to them.</p>
        <div class="table-wrap"><table class="compact">
          <thead><tr><th>Customer</th><th class="num">Owed</th><th class="num">Booked</th><th class="num">Difference</th></tr></thead>
          <tbody>${r.customer_delta.map((d) => html`<tr>
            <td data-label="Customer" class="mono">${d.customer_ref}${d.asset !== r.totals[0].asset ? html` <span class="muted small" title="${d.asset}">${assetCode(d.asset)} ${short(d.asset.split(':')[1] ?? d.asset, 4, 4)}</span>` : ''}</td>
            <td data-label="Owed" class="num">${units(d.entitled)}</td>
            <td data-label="Booked" class="num">${units(d.posted)}</td>
            <td data-label="Difference" class="num ${d.delta === '0' ? 'muted' : 'delta'}">${delta(d.delta)}</td>
          </tr>`)}</tbody>
        </table></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Totals</h2></div>
        <p class="muted small">The check most reconciliations stop at.</p>
        <div class="table-wrap"><table class="compact">
          <thead><tr><th>Asset</th><th class="num">On-chain</th><th class="num">Booked</th><th class="num">Difference</th></tr></thead>
          <tbody>${r.totals.map((t) => html`<tr>
            <td data-label="Asset" title="${t.asset}">${assetCode(t.asset)}${t.asset.includes(':') ? html` <span class="muted small mono">${short(t.asset.split(':')[1], 4, 4)}</span>` : ''}</td>
            <td data-label="On-chain" class="num">${units(t.chain)}</td>
            <td data-label="Booked" class="num">${units(t.posted)}</td>
            <td data-label="Difference" class="num ${t.chain === t.posted ? 'muted' : 'delta'}">${delta((BigInt(t.chain) - BigInt(t.posted)).toString())}</td>
          </tr>`)}</tbody>
        </table></div>
      </section>
    </div>

    ${coverage(r)}

    <section class="card export">
      <div>
        <h2>Export</h2>
        <p class="muted small">Reports record input hashes and a frozen snapshot. Saved snapshots are checked for consistency, but only a live read independently verifies the chain.</p>
        <label class="check"><input type="checkbox" id="anonymize" ${raw(ctx.anonymize ? 'checked' : '')}> Replace customer references in structured fields with pseudonyms (P001...). Review row IDs and free text before sharing.</label>
        <div class="button-row">
          <button type="button" class="button" data-action="json">Download report (JSON)</button>
          <button type="button" class="button" data-action="csv">Download findings (CSV)</button>
        </div>
      </div>
      <div>
        <h2>Re-audit after a fix</h2>
        <p class="muted small">Load the corrected journal. It is checked against this exact snapshot — no new chain read — and the changes are listed against audit <span class="mono">${r.run_id}</span>.</p>
        <div class="button-row">
          <label class="button"><input type="file" id="rerunFile" accept=".csv,text/csv" class="visually-hidden">Choose corrected journal</label>
          ${ctx.source === 'demo' && ctx.scenario && r.status !== 'CLEAN' ? html`<button type="button" class="button ghost" data-action="fixed">Use the demo’s corrected journal</button>` : ''}
        </div>
      </div>
    </section>`;
}

const delta = (d) => {
  const v = BigInt(d);
  if (v === 0n) return '0';
  return v > 0n ? `short ${units(d)}` : `over ${units((-v).toString())}`;
};

function findingRow(f) {
  const e = f.event;
  const booked = f.actual.map((a) => a.customer_ref).join(', ');
  return html`<tr data-ref="${f.ref}" class="tone-${CODE_INFO[f.code].tone}">
    <td data-label="Finding">${pill(f.code)}${f.flags.map((c) => html` <span class="flag">+ ${CODE_INFO[c].label.toLowerCase()}</span>`)}</td>
    <td data-label="Deposit" class="deposit"><div>${e ? html`<span class="mono">mux ${e.mux_id ?? '—'}</span><span class="muted small">ledger ${e.ledger}</span>` : html`<span class="muted">no deposit</span><span class="mono small muted" title="${f.ref}">${short(f.ref, 8, 4)}</span>`}</div></td>
    <td data-label="Amount" class="num"><div>${e ? html`${units(e.amount_raw)} <span class="muted">${assetCode(e.asset)}</span>` : f.actual[0] ? html`${units(f.actual[0].amount_raw)} <span class="muted">booked</span>` : '—'}</div></td>
    <td data-label="Registry owner" class="mono">${f.expected?.customer_ref ?? (f.conflicting.length ? f.conflicting.map((o) => o.customer_ref).join(' / ') : '—')}</td>
    <td data-label="Booked to" class="mono ${f.expected && booked && booked !== f.expected.customer_ref ? 'mismatch' : ''}">${booked || '—'}</td>
    <td data-label="Why" class="why"><div>${f.reasons[0]}</div></td>
    <td class="row-action"><button type="button" class="button ghost small" data-open="${f.ref}">Details</button></td>
  </tr>`;
}

function changes(r) {
  const resolved = r.changes.filter((c) => c.to === 'MATCH').length;
  return html`<div class="callout neutral">
    <b>Compared with audit <span class="mono">${r.previous_run_id}</span>:</b>
    ${r.changes.length ? `${plural(r.changes.length, 'reference')} changed, ${resolved} now matching.` : 'no finding changed.'}
    ${r.changes.length ? html`<ul class="change-list">${r.changes.map((c) => html`<li>${c.from ? pill(c.from) : html`<span class="muted">new</span>`} → ${c.to ? pill(c.to) : html`<span class="muted">gone</span>`} <span class="mono muted">${short(c.ref, 10, 6)}</span></li>`)}</ul>` : ''}
  </div>`;
}

function coverage(r) {
  const c = r.coverage;
  const { registry: reg, journal: jr } = r.inputs;
  const SKIPPED = { other_destination: 'to other addresses', other_kind: 'other event types', failed_tx: 'in failed transactions' };
  const skipped = Object.entries(c.skipped).filter(([, n]) => n).map(([k, n]) => `${n} ${SKIPPED[k] ?? k}`).join(', ');
  const rowList = (rows) => (rows.length ? html`<ul class="issues">${rows.map((x) => html`<li>Line ${x.line}${x.row_id ? ` (${x.row_id})` : ''}: ${x.reason}</li>`)}</ul>` : '');
  return html`<section class="card">
    <details class="coverage" ${raw(r.status === 'INCOMPLETE' ? 'open' : '')}>
      <summary><h2>Coverage and inputs</h2><span class="muted small">what this run could and could not see</span></summary>
      <div class="coverage-grid">
        <div>
          <h3>Chain</h3>
          <dl>
            <dt>Vault</dt><dd><a class="mono small" href="${explorerContract(r.scope.network, r.scope.vault)}" target="_blank" rel="noopener" title="${r.scope.vault}">${short(r.scope.vault, 8, 6)} ↗</a></dd>
            <dt>Asset (SAC)</dt><dd><a class="mono small" href="${explorerContract(r.scope.network, r.scope.sac)}" target="_blank" rel="noopener" title="${r.scope.sac}">${short(r.scope.sac, 8, 6)} ↗</a></dd>
            <dt>Ledgers</dt><dd>${c.ledgers} ${c.complete ? html`<span class="tag tone-ok">complete</span>` : html`<span class="tag tone-bad">incomplete</span>`}</dd>
            <dt>Read</dt><dd>${c.read === 'live' ? 'live' : 'from snapshot'}${c.rpc_url ? html` · <span title="${c.rpc_url}">${new URL(c.rpc_url).host}</span>` : ''}${c.pages ? ` · ${plural(c.pages, 'page')}` : ''}</dd>
            <dt>Vault deposits</dt><dd>${c.deposits}</dd>
            <dt>Other asset events</dt><dd>${skipped || 'none'}</dd>
          </dl>
          ${c.missing.length ? html`<ul class="issues">${c.missing.map((m) => html`<li>Ledgers ${m.from}–${m.to}: ${m.reason}</li>`)}</ul>` : ''}
          ${c.decode_errors.length ? html`<ul class="issues">${c.decode_errors.map((d) => html`<li>Event ${d.event_id}: ${d.reason}</li>`)}</ul>` : ''}
        </div>
        <div>
          <h3>Registry <span class="muted small">${reg.file}</span></h3>
          <dl>
            <dt>Rows</dt><dd>${reg.rows}${reg.ignored ? ` · ${reg.ignored} for other vaults` : ''}</dd>
            <dt>Rejected</dt><dd>${reg.rejected.length}</dd>
            <dt>SHA-256</dt><dd class="mono small" title="${reg.sha256}">${short(reg.sha256, 12, 6)}</dd>
          </dl>
          ${rowList(reg.rejected)}
        </div>
        <div>
          <h3>Journal <span class="muted small">${jr.file}</span></h3>
          <dl>
            <dt>Rows</dt><dd>${jr.rows} · ${jr.posted} posted</dd>
            <dt>Held out</dt><dd>${jr.excluded.length} not final · ${jr.rejected.length} rejected</dd>
            <dt>SHA-256</dt><dd class="mono small" title="${jr.sha256}">${short(jr.sha256, 12, 6)}</dd>
          </dl>
          ${rowList([...jr.rejected, ...jr.excluded])}
        </div>
      </div>
      <p class="muted small">Engine ${r.engine} · snapshot SHA-256 <span class="mono">${short(r.inputs.snapshot_sha256, 12, 6)}</span> · cutoff ${r.scope.cutoff ?? 'none'} · deadline ${r.scope.sla_seconds / 60} min</p>
    </details>
  </section>`;
}

/** Asset code plus its full id; a journal id naming the SAC is the same asset, anything else is flagged. */
function assetCell(id, depositAsset, sac) {
  const same = id === depositAsset || id === sac;
  const label = id === sac ? assetCode(depositAsset) : assetCode(id);
  return html`<span class="${depositAsset && !same ? 'mismatch' : ''}">${label}</span><br><span class="muted small mono break">${id === sac ? `SAC ${short(id)}` : id}</span>`;
}

/** The investigation panel (spec A9): what should have happened next to what was booked. */
export function detail(f, r) {
  const e = f.event;
  const info = CODE_INFO[f.code];
  const asset = e ? assetCode(e.asset) : '';
  const rows = f.actual;
  const cell = (fn) => (rows.length ? rows.map((a) => html`<div>${fn(a)}</div>`) : html`<span class="muted">no posted row</span>`);
  return html`
    <form method="dialog" class="detail-head">
      <div>
        ${pill(f.code)}
        <h2 id="detailTitle">${e ? (e.mux_id === null ? 'Deposit without a memo or mux id' : `Deposit to mux ${e.mux_id}`) : 'Journal reference'}</h2>
        <p class="mono muted small break">${f.ref}</p>
      </div>
      <button class="button ghost small" aria-label="Close">Close</button>
    </form>
    <div class="table-wrap"><table class="compare">
      <thead><tr><th></th><th>Should be <span class="muted">chain + registry</span></th><th>Booked <span class="muted">journal</span></th></tr></thead>
      <tbody>
        <tr><th>Evidence</th>
          <td>${e ? html`SAC ${e.kind}, ledger ${e.ledger}<br><span class="muted small">${e.closed_at}</span>` : f.candidates.length ? html`${plural(f.candidates.length, 'candidate deposit')}:<br>${f.candidates.map((c) => html`<span class="mono small">${short(c, 10, 6)}</span><br>`)}` : html`<span class="muted">no deposit in the audited window</span>`}</td>
          <td>${cell((a) => html`${r.inputs.journal.file}, row <b>${a.row_id}</b> (line ${a.line})<br><span class="muted small">posted ${a.booked_at}</span>`)}${f.held.map((h) => html`<div class="muted small">Row ${h.row_id ?? '?'} (line ${h.line}) held: ${h.reason}</div>`)}</td></tr>
        <tr><th>Customer</th>
          <td class="mono">${f.expected ? html`${f.expected.customer_ref}<br><span class="muted small">registry ${f.expected.revision ?? ''} line ${f.expected.line}</span>` : f.conflicting.length ? f.conflicting.map((o) => html`${o.customer_ref} <span class="muted small">line ${o.line}</span><br>`) : '—'}</td>
          <td class="mono">${cell((a) => html`<span class="${f.expected && a.customer_ref !== f.expected.customer_ref ? 'mismatch' : ''}">${a.customer_ref}</span>`)}</td></tr>
        <tr><th>Amount</th>
          <td>${e ? html`${units(e.amount_raw)} ${asset}<br><span class="muted small mono">${e.amount_raw} base units</span>` : '—'}</td>
          <td>${cell((a) => html`<span class="${e && a.amount_raw !== e.amount_raw ? 'mismatch' : ''}">${units(a.amount_raw)} ${asset}</span><br><span class="muted small mono">${a.amount_raw} base units</span>`)}</td></tr>
        <tr><th>Asset</th>
          <td>${e ? assetCell(e.asset, e.asset) : '—'}</td>
          <td>${cell((a) => assetCell(a.asset_id, e?.asset, r.scope.sac))}</td></tr>
      </tbody>
    </table></div>
    <h3>Why</h3>
    <ul class="reasons">${f.reasons.map((x) => html`<li>${x}</li>`)}</ul>
    <h3>Next step</h3>
    <p>${info.next}</p>
    <div class="button-row">
      <button type="button" class="button" data-copy="${f.ref}">Copy reference</button>
      ${e ? html`<a class="button ghost" href="${explorerTx(r.scope.network, e.tx_hash)}" target="_blank" rel="noopener">View transaction on StellarExpert ↗</a>` : ''}
    </div>`;
}
