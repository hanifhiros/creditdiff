/**
 * csv.js — strict CSV import and spreadsheet-safe export (spec A6, A10).
 *
 *   readCsv(bytes|string, requiredColumns) -> { header, rows: [{ line, data }], issues: [{ line, reason }] }
 *   toCsv(header, rows)                    -> RFC 4180 text with formula cells neutralized
 *
 * Imports must be UTF-8 with a unique header row. Files over 10 MB or 50,000 rows,
 * and cells over 4,096 characters, fail with a message naming the limit. Rows with
 * the wrong column count or control characters are reported in `issues`, not dropped
 * silently.
 */

export const CSV_LIMITS = { maxBytes: 10 * 1024 * 1024, maxRows: 50_000, maxCell: 4096 };

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** RFC 4180 tokenizer: quoted fields, doubled quotes, LF or CRLF line ends. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const endField = () => {
    if (field.length > CSV_LIMITS.maxCell) throw new Error(`Line ${rows.length + 1} has a cell over ${CSV_LIMITS.maxCell} characters`);
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    if (rows.length > CSV_LIMITS.maxRows + 1) throw new Error(`More than ${CSV_LIMITS.maxRows} rows; export a narrower range or split the file`);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') endField();
    else if (ch === '\n') endRow();
    else if (ch === '\r') { if (text[i + 1] === '\n') i++; endRow(); } else field += ch;
  }
  if (quoted) throw new Error('File ends inside a quoted field');
  endRow();
  return rows;
}

export function readCsv(input, requiredColumns) {
  let text = input;
  if (typeof input !== 'string') {
    if (input.byteLength > CSV_LIMITS.maxBytes) throw new Error(`File is over ${CSV_LIMITS.maxBytes / 1024 / 1024} MB; split it by ledger range`);
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(input); } catch { throw new Error('File is not valid UTF-8'); }
  }
  const table = parseCsv(text.replace(/^\uFEFF/, ''));
  if (!table.length) throw new Error('File is empty; a header row is required');
  const header = table[0].map((h) => h.trim());
  const dup = header.find((h, i) => header.indexOf(h) !== i);
  if (dup !== undefined) throw new Error(`Header column '${dup}' appears twice`);
  const absent = requiredColumns.filter((c) => !header.includes(c));
  if (absent.length) throw new Error(`Missing column${absent.length > 1 ? 's' : ''} ${absent.join(', ')} (found: ${header.join(', ')})`);

  const rows = [];
  const issues = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    if (cells.length !== header.length) issues.push({ line, reason: `expected ${header.length} columns, found ${cells.length}` });
    else if (cells.some((c) => CONTROL.test(c))) issues.push({ line, reason: 'contains a control character' });
    else rows.push({ line, data: Object.fromEntries(header.map((h, c) => [h, cells[c]])) });
  });
  return { header, rows, issues };
}

/** Cells a spreadsheet would evaluate get a leading apostrophe; plain numbers are left alone. */
function neutralize(value) {
  const s = String(value ?? '');
  return /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
}

export function toCsv(header, rows) {
  const cell = (v) => {
    const s = neutralize(v);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
