#!/usr/bin/env node
// Writes approved founder corrections into data.js. Run by the "Apply company
// updates" GitHub Action, which then runs the data check and opens a pull
// request, so a person still reviews every change before it goes live.
//
//   node scripts/apply-updates.mjs updates.json
//
// updates.json is what GET /api/updates returns: { updates: [{ id, company_slug,
// changes: [{ field, to, sourceUrl }] }] }. Only fields in company-fields.js
// are touched. A link change also sets its source field; any other change adds
// its source to moreSources. Prints the ids it applied, one per line, to
// applied-ids.txt, and a summary for the pull request to pr-body.md.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FOUNDER_FIELDS } from '../company-fields.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const DATA = `${root}data.js`;

const quote = value => JSON.stringify(String(value));

// The text span of one company's object in data.js.
function recordSpan(text, slug) {
  const at = text.indexOf(`    slug: ${quote(slug)},\n`);
  if (at < 0) return null;
  const start = text.lastIndexOf('\n  {\n', at) + 1;
  const end = text.indexOf('\n  },\n', at) + 5;
  return start > 0 && end > 4 ? { start, end } : null;
}

function setField(record, field, value) {
  const line = new RegExp(`^    ${field}: (".*"|\\[.*\\]),$`, 'm');
  const replacement = `    ${field}: ${quote(value)},`;
  if (line.test(record)) return record.replace(line, () => replacement);
  // Not there yet: add it before the closing brace.
  return record.replace(/\n  },$/, `\n${replacement}\n  },`);
}

function addSource(record, url) {
  if (record.includes(quote(url))) return record;
  const line = /^    moreSources: \[(.*)\],$/m;
  if (line.test(record)) return record.replace(line, (_, inner) => `    moreSources: [${inner ? `${inner}, ` : ''}${quote(url)}],`);
  return record.replace(/\n  },$/, `\n    moreSources: [${quote(url)}],\n  },`);
}

export function applyUpdates(text, updates, today = new Date().toISOString().slice(0, 10)) {
  const applied = [];
  const skipped = [];
  const summary = [];
  for (const update of updates) {
    const span = recordSpan(text, update.company_slug);
    if (!span) {
      skipped.push({ id: update.id, reason: `no company ${update.company_slug}` });
      continue;
    }
    let record = text.slice(span.start, span.end);
    const lines = [];
    for (const change of update.changes || []) {
      const rule = FOUNDER_FIELDS[change.field];
      if (!rule || typeof change.to !== 'string' || !/^https?:\/\//.test(change.sourceUrl || '')) {
        lines.push(`- skipped \`${change.field}\` (not allowed or no source)`);
        continue;
      }
      record = setField(record, change.field, change.to);
      if (rule.sourceField) record = setField(record, rule.sourceField, change.sourceUrl);
      else record = addSource(record, change.sourceUrl);
      lines.push(`- \`${change.field}\` → ${change.to.replace(/[\r\n]+/g, ' ')} ([source](${change.sourceUrl}))`);
    }
    record = setField(record, 'lastVerified', today);
    text = text.slice(0, span.start) + record + text.slice(span.end);
    applied.push(update.id);
    summary.push(`### ${update.company_slug}\n${lines.join('\n')}`);
  }
  return { text, applied, skipped, summary };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const { text, applied, skipped, summary } = applyUpdates(readFileSync(DATA, 'utf8'), input.updates || []);
  writeFileSync(DATA, text);
  writeFileSync('applied-ids.txt', applied.join('\n'));
  writeFileSync('pr-body.md', [
    'Corrections from verified founders, approved in the admin queue. Check each source before merging.',
    '',
    ...summary,
    skipped.length ? `\nSkipped: ${skipped.map(item => `${item.id} (${item.reason})`).join(', ')}` : '',
  ].join('\n'));
  console.log(`Applied ${applied.length}, skipped ${skipped.length}.`);
}
