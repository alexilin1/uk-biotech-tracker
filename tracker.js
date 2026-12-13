// The outreach tracker: for each shortlisted company, where the student is
// with it (status), when that last changed, and a free-text note.
// Pure functions only; storage.js keeps it in localStorage (bt-tracker).

import { parseCsvRecords } from './csv.js';
import { daysSince, isIsoDate } from './format.js';
import { cleanSent, outreachState } from './outreach-followups.js';

export { daysSince };

export const STATUSES = [
  { key: 'none', label: 'Not contacted' },
  { key: 'emailed', label: 'Emailed' },
  { key: 'replied', label: 'Replied' },
  { key: 'call', label: 'Call / interview' },
  { key: 'offer', label: 'Offer' },
  { key: 'no', label: 'No' },
];

export const STATUS_LABELS = Object.fromEntries(STATUSES.map(status => [status.key, status.label]));
const STATUS_RANK = Object.fromEntries(STATUSES.map((status, i) => [status.key, i]));

// "Emailed" with no change for this many days earns a "Follow up" badge.
export const FOLLOW_UP_DAYS = 7;

export const blankEntry = (changed = '') => ({ status: 'none', changed, note: '' });

// Today in the browser's time zone, as YYYY-MM-DD.
export function todayIso(now = new Date()) {
  const pad = number => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}


// With the Outreach coach's record: when a follow-up (or a switch of channel)
// is due. Without one: "Emailed" with no change for a week.
export function needsFollowUp(entry, now = new Date()) {
  if (entry?.outreach) return ['due', 'switch'].includes(outreachState(entry.outreach, todayIso(now)).stage);
  const days = entry && entry.status === 'emailed' ? daysSince(entry.changed, now) : null;
  return days != null && days >= FOLLOW_UP_DAYS;
}

// "3 Dec 2026"
export function formatDay(isoDate) {
  if (!isIsoDate(isoDate)) return '';
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Keeps only well-formed values, so a hand-edited file can't break the page.
export function cleanEntry(entry) {
  const status = STATUS_RANK[entry?.status] != null ? entry.status : 'none';
  return {
    status,
    changed: isIsoDate(entry?.changed) ? entry.changed : '',
    note: typeof entry?.note === 'string' ? entry.note.slice(0, 2000) : '',
    ...withOutreach(entry),
  };
}

// The Outreach coach's record of the email sent, if there is one.
function withOutreach(entry) {
  const outreach = cleanSent(entry?.outreach);
  return outreach ? { outreach } : {};
}

// Follow-ups first, then by how far along, then by name.
export function trackerOrder(companies, tracker, now = new Date()) {
  const entry = company => tracker[company.slug] || blankEntry();
  return [...companies].sort((a, b) =>
    Number(needsFollowUp(entry(b), now)) - Number(needsFollowUp(entry(a), now))
    || STATUS_RANK[entry(a).status] - STATUS_RANK[entry(b).status]
    || a.name.localeCompare(b.name));
}

/* ---------- CSV export and import ---------- */

export const TRACKER_COLUMNS = ['slug', 'name', 'status', 'last_changed', 'note', 'internship_chance', 'source_url'];

export function trackerRows(companies, tracker) {
  return [
    TRACKER_COLUMNS,
    ...companies.map(company => {
      const entry = tracker[company.slug] || blankEntry();
      return [company.slug, company.name, STATUS_LABELS[entry.status], entry.changed, entry.note,
        `${company.estimate.internChance}%`, company.sourceUrl || ''];
    }),
  ];
}

const statusFromText = text => {
  const value = text.trim().toLowerCase();
  const match = STATUSES.find(status => status.key === value || status.label.toLowerCase() === value);
  return match ? match.key : 'none';
};

// Reads an exported file back. Rows are matched by slug, then by name.
// Returns { entries: [[slug, entry]], skipped: [names of rows not in the tracker] }.
export function trackerFromCsv(text, companiesBySlug) {
  const byName = new Map([...companiesBySlug.values()].map(company => [company.name.toLowerCase(), company.slug]));
  const entries = [];
  const skipped = [];
  for (const record of parseCsvRecords(text)) {
    const slug = companiesBySlug.has(record.slug) ? record.slug : byName.get((record.name || '').toLowerCase());
    if (!slug) {
      skipped.push(record.name || record.slug || '(blank row)');
      continue;
    }
    entries.push([slug, cleanEntry({ status: statusFromText(record.status || ''), changed: record.last_changed, note: record.note })]);
  }
  return { entries, skipped };
}
