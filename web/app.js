/**
 * CreditDiff browser app. The same core as the CLI; files stay in this tab and the only
 * audit network traffic is the read-only RPC query for the scope's ledger window.
 * The optional demo film loads only when the viewer opens it.
 */
import './style.css';
import { choose as showJournal, setFilmMode } from './flow.js';
import { parseScope, checkSnapshot, runAudit, redact, reportToCsv, readCsv, REGISTRY_COLUMNS, JOURNAL_COLUMNS } from '../src/core/index.js';
import { readSnapshot, RPC_URLS } from '../src/reader/rpc.js';
import { SCENARIOS, DEMO_SCOPE } from './demo.js';
import { html, CODE_INFO } from './format.js';
import * as view from './view.js';
import { setupJudge } from './judge.js';
import { setupLab } from './lab.js';

const $ = (selector) => document.querySelector(selector);
const form = $('#scopeForm');
const resultsEl = $('#results');
const dialog = $('#detail');

// Hosted pages use YouTube; file:// pages use the local MP4 instead.
// YouTube rejects file:// embeds without an HTTP Referer (error 153).
const demoFilm = /** @type {HTMLDialogElement} */ ($('#demoFilm'));
const watchFilm = /** @type {HTMLButtonElement} */ ($('#watch'));
const filmPlayer = $('#filmPlayer');
const filmExternal = /** @type {HTMLAnchorElement} */ ($('#filmExternal'));
filmExternal.href = 'https://youtu.be/' + encodeURIComponent(watchFilm.dataset.videoId);
const motionObserver = new IntersectionObserver(entries => {
  for (const entry of entries) entry.target.classList.toggle('motion-offscreen', !entry.isIntersecting);
}, { rootMargin: '150px' });
for (const section of document.querySelectorAll('#stellar,#judge,#benchmark')) motionObserver.observe(section);
const localFilmName = '20_CreditDiff_v2.4_Judge_Cut_720p60.mp4';
let localFilmObjectUrl = '';
function clearFilm() {
  const current = filmPlayer.querySelector('video');
  if (current) {
    current.pause();
    current.removeAttribute('src');
    current.load();
  }
  filmPlayer.replaceChildren();
  if (localFilmObjectUrl) {
    URL.revokeObjectURL(localFilmObjectUrl);
    localFilmObjectUrl = '';
  }
}
function chooseLocalFilm() {
  clearFilm();
  const panel = document.createElement('div');
  panel.className = 'demo-film-fallback';
  panel.innerHTML = '<h3>Choose the demo video</h3><p>The local MP4 could not be found. Select the CreditDiff demo from your Video folder. It will play here without being uploaded.</p><label class="demo-film-select">Choose MP4<input type="file" accept="video/mp4,.mp4" aria-label="Choose CreditDiff MP4"></label>';
  const input = panel.querySelector('input');
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    clearFilm();
    localFilmObjectUrl = URL.createObjectURL(file);
    playLocalFilm(localFilmObjectUrl);
  });
  filmPlayer.replaceChildren(panel);
}
function playLocalFilm(src) {
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.autoplay = true;
  video.preload = 'metadata';
  video.setAttribute('aria-label', 'CreditDiff product demo');
  video.addEventListener('error', () => {
    if (filmPlayer.contains(video)) chooseLocalFilm();
  }, { once: true });
  video.src = src;
  filmPlayer.replaceChildren(video);
  video.play().catch(() => { /* Native controls remain available. */ });
}
watchFilm.addEventListener('click', () => {
  if (demoFilm.open) return;
  demoFilm.showModal();
  setFilmMode(true);
  document.body.classList.add('film-open');
  filmExternal.hidden = location.protocol === 'file:';
  filmExternal.parentElement.hidden = filmExternal.hidden;
  if (location.protocol === 'file:') {
    // HTML/*.html and the repository's dist/index.html share the same build.
    const prefix = /\/dist\/[^/]+$/i.test(location.pathname) ? '../../../Video/' : '../Video/';
    playLocalFilm(new URL(prefix + localFilmName, location.href).href);
    return;
  }
  const frame = document.createElement('iframe');
  frame.title = 'CreditDiff product demo';
  frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(watchFilm.dataset.videoId) + '?autoplay=1&playsinline=1&rel=0';
  frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen; web-share';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  filmPlayer.replaceChildren(frame);
});
$('#closeFilm').addEventListener('click', () => demoFilm.close());
demoFilm.addEventListener('click', (event) => {
  if (event.target === demoFilm) demoFilm.close();
});
demoFilm.addEventListener('close', () => {
  clearFilm();
  document.body.classList.remove('film-open');
  setFilmMode(false);
  watchFilm.focus({ preventScroll: true });
});

$('#ownAudit').addEventListener('click', () => { /** @type {HTMLDetailsElement} */ ($('#setupPanel')).open = true; });
const COLUMNS = { registry: REGISTRY_COLUMNS, journal: JOURNAL_COLUMNS };

const state = {
  snapshot: null,        // recorded chain data from a scope file or demo, used instead of a live read
  snapshotSource: null,  // 'demo' | 'snapshot'
  files: { registry: null, journal: null }, // { name, bytes, csv } or { name, error }
  report: null,
  source: null,          // where the shown report's chain data came from: 'live' | 'demo' | 'snapshot'
  filter: 'attention',
  anonymize: true,
  controller: null,
  busy: false,
  scenario: null,        // the demo case last loaded, for its corrected journal
};

// ---------------------------------------------------------------- scope

const SCOPE_FIELDS = ['network', 'vault', 'sac', 'ledger_start', 'ledger_end', 'cutoff'];

function fillScope(scope) {
  for (const k of SCOPE_FIELDS) form.elements[k].value = scope[k] ?? '';
  form.elements.sla_minutes.value = String((scope.sla_seconds ?? 900) / 60);
}

function readScope() {
  const f = /** @type {Record<string, string>} */ (Object.fromEntries([...SCOPE_FIELDS, 'sla_minutes'].map(k => [k, form.elements[k].value])));
  const num = (v) => (v.trim() === '' ? NaN : Number(v));
  return parseScope({
    network: f.network,
    vault: f.vault.trim(),
    sac: f.sac.trim(),
    ledger_start: num(f.ledger_start),
    ledger_end: num(f.ledger_end),
    cutoff: f.cutoff.trim() || null,
    sla_seconds: f.sla_minutes.trim() === '' ? undefined : Math.round(Number(f.sla_minutes) * 60),
  });
}

function usableSnapshot() {
  if (!state.snapshot) return null;
  checkSnapshot(readScope(), state.snapshot);
  return state.snapshot;
}

function renderSourceNote() {
  let snap;
  try { snap = usableSnapshot(); } catch (err) {
    $('#sourceNote').innerHTML = html`<span class="error">${err.message}</span> <button type="button" class="linklike" data-action="forget">Discard snapshot and read live</button>`;
    return;
  }
  const network = form.elements.network.value;
  $('#sourceNote').innerHTML = snap
    ? html`Chain data: <b>recorded snapshot</b> — ${snap.deposits.length} deposits${state.snapshotSource === 'demo' ? ' from the demo' : ''}, no network needed.
        <button type="button" class="linklike" data-action="forget">Read live instead</button>`
    : html`Chain data: <b>live read</b> from <span class="mono">${RPC_URLS[network]}</span> when you run the audit.`;
}

form.addEventListener('input', () => { state.scenario = null; clearDisplayedReport(); renderSourceNote(); });
form.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="forget"]')) { state.snapshot = null; state.scenario = null; clearDisplayedReport(); renderSourceNote(); }
});

$('#scopeFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const scope = parseScope(json);
    if (json.snapshot) checkSnapshot(scope, json.snapshot);
    fillScope(scope);
    state.scenario = null;
    clearDisplayedReport();
    state.snapshot = json.snapshot ?? null;
    state.snapshotSource = 'snapshot';
    showError(null);
  } catch (err) {
    showError(`${file.name}: ${err.message}`);
  }
  renderSourceNote();
});

// ---------------------------------------------------------------- imports

function setFile(kind, file) {
  const entry = { name: file.name, bytes: file.bytes };
  try { entry.csv = readCsv(file.bytes, COLUMNS[kind]); } catch (err) { entry.error = err.message; }
  state.files[kind] = entry;
  const card = $(`#${kind}Card`);
  card.classList.toggle('has-file', !entry.error);
  card.classList.toggle('has-error', Boolean(entry.error));
  card.querySelector('.import-body').innerHTML = view.importBody(entry);
}

async function loadFile(kind, file, { correction = false } = {}) {
  if (state.busy) return;
  if (!correction) { state.scenario = null; clearDisplayedReport(); }
  setFile(kind, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
}

for (const card of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.import'))) {
  const { kind } = card.dataset;
  card.querySelector('input[type=file]').addEventListener('change', (e) => {
    const input = /** @type {HTMLInputElement} */ (e.target);
    if (input.files[0]) loadFile(kind, input.files[0]);
    input.value = '';
  });
  card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('drag'); });
  card.addEventListener('dragleave', () => card.classList.remove('drag'));
  card.addEventListener('drop', (/** @type {DragEvent} */ e) => {
    e.preventDefault();
    card.classList.remove('drag');
    if (e.dataTransfer.files[0]) loadFile(kind, e.dataTransfer.files[0]);
  });
  card.querySelector('.import-body').innerHTML = String(view.importBody(null));
}

// ---------------------------------------------------------------- run

function clearDisplayedReport() {
  state.report = null;
  resultsEl.hidden = true;
  resultsEl.replaceChildren();
}
function showError(message) {
  for (const el of [$('#runError'), $('#globalError')]) {
    el.hidden = !message;
    el.textContent = message ?? '';
  }
}
function setBusy(busy) {
  state.busy = busy;
  for (const el of /** @type {NodeListOf<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>} */ (document.querySelectorAll('main button, main input, main select, #inspectDemo'))) {
    if (el.id !== 'cancelBtn' && el.id !== 'cancelLive') el.disabled = busy;
  }
}

function showProgress(fraction, text) {
  $('#progress').hidden = fraction === null;
  $('#progressBar').style.width = `${Math.round((fraction ?? 0) * 100)}%`;
  $('#progressText').textContent = text ?? '';
  const banner = $('#liveProgress');
  banner.hidden = fraction === null;
  banner.querySelector('span').textContent = text ?? '';
}

async function readLive(scope) {
  state.controller = new AbortController();
  const rpcUrl = scope.rpc_url ?? RPC_URLS[scope.network];
  showProgress(0, `Connecting to ${new URL(rpcUrl).host}…`);
  $('#liveProgress').scrollIntoView({ block: 'center' });
  try {
    return await readSnapshot(scope, {
      rpcUrl,
      signal: state.controller.signal,
      onProgress: ({ read, total, events }) => showProgress(read / total, `${read.toLocaleString()} of ${total.toLocaleString()} ledgers · ${events} asset events`),
    });
  } finally {
    state.controller = null;
    showProgress(null);
  }
}

for (const id of ['#cancelBtn', '#cancelLive']) $(id).addEventListener('click', () => state.controller?.abort(new DOMException('Read cancelled', 'AbortError')));

/**
 * Runs an audit. With `previous`, the journal is re-checked against that report's frozen
 * snapshot and the result lists what changed; with `live`, the chain is always re-read.
 */
async function run({ previous = null, live = false, showAll = false } = {}) {
  if (state.busy) return;
  showError(null);
  setBusy(true);
  try {
    const missing = ['registry', 'journal'].filter((k) => !state.files[k]);
    if (missing.length) throw new Error(`Load the ${missing.join(' and ')} CSV first.`);
    for (const k of ['registry', 'journal']) if (state.files[k].error) throw new Error(`Fix the ${k} file first: ${state.files[k].error}`);

    const scope = previous ? parseScope(previous.scope) : readScope();
    let snapshot = previous?.snapshot ?? (live ? null : usableSnapshot());
    let source = previous ? (state.source === 'demo' ? 'demo' : 'snapshot') : state.snapshotSource;
    if (!snapshot) {
      snapshot = await readLive(scope);
      source = 'live';
    }
    state.report = await runAudit({
      scope, snapshot, previous, live: source === 'live',
      registry: state.files.registry,
      journal: state.files.journal,
    });
    state.source = source;
    state.filter = !showAll && state.report.findings.some((f) => CODE_INFO[f.code].tone !== 'ok') ? 'attention' : 'all';
    renderResults();
    resultsEl.scrollIntoView({ behavior: 'instant', block: 'start' });
  } catch (err) {
    clearDisplayedReport();
    showError(err.name === 'AbortError' ? 'Read cancelled. Nothing was audited.' : err.message);
    $('#globalError').scrollIntoView({ block: 'center' });
  } finally {
    setBusy(false);
  }
}

$('#runBtn').addEventListener('click', () => run());

// ---------------------------------------------------------------- results

function renderResults() {
  resultsEl.hidden = false;
  resultsEl.innerHTML = view.results(state.report, state);
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function openDetail(ref) {
  const finding = state.report.findings.find((f) => f.ref === ref);
  dialog.innerHTML = view.detail(finding, state.report);
  dialog.showModal();
}

resultsEl.addEventListener('click', (e) => {
  const target = e.target.closest('[data-filter], [data-open], [data-action], tr[data-ref]');
  if (!target || state.busy || !state.report) return;
  const exported = () => (state.anonymize ? redact(state.report) : state.report);
  const name = `creditdiff-${state.report.run_id}`;
  if (target.dataset.filter) { state.filter = target.dataset.filter; renderResults(); }
  else if (target.dataset.open || target.dataset.ref) openDetail(target.dataset.open ?? target.dataset.ref);
  else if (target.dataset.action === 'json') download(`${name}.json`, `${JSON.stringify(exported(), null, 2)}\n`, 'application/json');
  else if (target.dataset.action === 'csv') download(`${name}.csv`, reportToCsv(exported()), 'text/csv');
  else if (target.dataset.action === 'live') run({ live: true });
  else if (target.dataset.action === 'fixed' && state.scenario) {
    if (state.scenario.id === 'equal') showJournal(true);
    setFile('journal', state.scenario.fixed);
    run({ previous: state.report });
  }
});

resultsEl.addEventListener('change', async (e) => {
  if (e.target.id === 'anonymize') state.anonymize = e.target.checked;
  if (e.target.id === 'rerunFile' && e.target.files[0]) {
    if (state.busy || !state.report) return;
    await loadFile('journal', e.target.files[0], { correction: true });
    if (state.files.journal.error) showError(`Corrected journal: ${state.files.journal.error}`);
    else { state.scenario = null; run({ previous: state.report }); }
  }
});

dialog.addEventListener('click', async (e) => {
  if (e.target === dialog) dialog.close(); // backdrop
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Select and copy manually';
    }
  }
});

// ---------------------------------------------------------------- demo

$('#demoList').innerHTML = SCENARIOS.map((s) => html`
  <button type="button" class="demo-item" data-demo="${s.id}">
    <span class="demo-title">${s.title}<span class="demo-expect status-${s.expect.toLowerCase()}">${s.expect}</span></span>
    <span class="demo-blurb">${s.blurb}</span>
  </button>`).join('');

function launchScenario(id, corrected = false, showAll = false) {
  if (state.busy) return;
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) return;
  fillScope(scenario.scope);
  state.scenario = scenario;
  if (id === 'equal') showJournal(corrected);
  state.snapshot = scenario.snapshot;
  state.snapshotSource = 'demo';
  setFile('registry', scenario.registry);
  setFile('journal', corrected && scenario.fixed ? scenario.fixed : scenario.journal);
  renderSourceNote();
  return run({ showAll });
}
$('#demoList').addEventListener('click', (e) => launchScenario(e.target.closest('[data-demo]')?.dataset.demo));

$('#inspectDemo').addEventListener('click', () => {
  launchScenario('equal', $('#corrected').getAttribute('aria-pressed') === 'true', true);
});

fillScope(DEMO_SCOPE);
renderSourceNote();

setupJudge({download});
setupLab({download});
