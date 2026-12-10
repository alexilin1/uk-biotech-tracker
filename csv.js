// Reading and writing CSV (RFC 4180: commas, double quotes, CRLF rows).

// A cell starting with = + - @ could run as a formula in a spreadsheet, so it
// gets a leading apostrophe on export; parseCsv takes it off again.
const FORMULA_START = /^[=+\-@\t\r]/;

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// rows: arrays of cells. The byte-order mark makes Excel read it as UTF-8.
export function toCsv(rows) {
  return '﻿' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// Returns an array of rows, each an array of strings. Blank lines are skipped.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows
    .map(cells => cells.map(value => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value)))
    .filter(cells => cells.some(value => value.trim()));
}

// Rows as objects keyed by the header row (lower-cased, spaces to underscores).
export function parseCsvRecords(text) {
  const [header = [], ...rows] = parseCsv(text);
  const keys = header.map(key => key.trim().toLowerCase().replace(/\s+/g, '_'));
  return rows.map(cells => Object.fromEntries(keys.map((key, i) => [key, (cells[i] ?? '').trim()])));
}

// Starts a download of a CSV file in the browser.
export function downloadCsv(filename, rows) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
