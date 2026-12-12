// "My applications": programmes the student has saved, with the stage they've
// reached, when that changed and a note. Kept apart from the startup tracker
// (bt-tracker): storage.js saves this under bt-applications.
// Also builds the CSV export and the calendar (.ics) files. Pure functions.

import { isIsoDate } from './format.js';
import { formatDay, todayIso } from './tracker.js';
import { applicationWindow, applyTarget, expectedLabel, formatProgrammeDate, parseProgrammeDate, isMonthOnly } from './programmes-model.js';

export const STAGES = [
  { key: 'interested', label: 'Interested' },
  { key: 'applied', label: 'Applied' },
  { key: 'test', label: 'Online test' },
  { key: 'interview', label: 'Interview' },
  { key: 'assessment', label: 'Assessment centre' },
  { key: 'offer', label: 'Offer' },
  { key: 'rejected', label: 'Rejected' },
];

export const STAGE_LABELS = Object.fromEntries(STAGES.map(stage => [stage.key, stage.label]));
const STAGE_RANK = Object.fromEntries(STAGES.map((stage, i) => [stage.key, i]));

export const newApplication = (today = todayIso()) => ({ stage: 'interested', changed: today, note: '', added: today });

// Keeps only well-formed values, so a hand-edited store can't break the page.
export function cleanApplication(entry) {
  return {
    stage: STAGE_RANK[entry?.stage] != null ? entry.stage : 'interested',
    changed: isIsoDate(entry?.changed) ? entry.changed : '',
    note: typeof entry?.note === 'string' ? entry.note.slice(0, 2000) : '',
    added: isIsoDate(entry?.added) ? entry.added : '',
  };
}

export const changedText = entry => (entry.changed ? `Stage set ${formatDay(entry.changed)}` : 'Stage not changed yet');

/* ---------- CSV ---------- */

export const APPLICATION_COLUMNS = ['id', 'company', 'programme', 'type', 'cycle', 'stage', 'stage_changed', 'opens', 'closes', 'date_status', 'note', 'apply_url', 'source_url'];

export function applicationRows(programmes, applications) {
  return [
    APPLICATION_COLUMNS,
    ...programmes.map(programme => {
      const entry = applications[programme.id] || newApplication('');
      const window = applicationWindow(programme);
      return [programme.id, programme.company, programme.programmeName, programme.type, programme.cycle,
        STAGE_LABELS[entry.stage], entry.changed, window.opens, window.closes, programme.dateStatus,
        entry.note, applyTarget(programme), programme.sourceUrl];
    }),
  ];
}

/* ---------- Calendar (.ics) ---------- */

// RFC 5545 text: escape \ ; , and newlines, then fold lines at 75 octets.
export const icsText = value => String(value).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function foldLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts = [];
  let current = '';
  for (const char of line) {
    if (new TextEncoder().encode(current + char).length > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = char;
    } else current += char;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const icsDate = time => new Date(time).toISOString().slice(0, 10).replace(/-/g, '');
export const icsStamp = now => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// One all-day event. A month-only date ("2027-03") becomes the 1st of the
// month for an opening and the last day for a closing, and says so.
function icsEvent({ uid, time, summary, description, url, now }) {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsStamp(now)}`,
    `DTSTART;VALUE=DATE:${icsDate(time)}`,
    `DTEND;VALUE=DATE:${icsDate(time + 86400000)}`,
    `SUMMARY:${icsText(summary)}`,
    `DESCRIPTION:${icsText(description)}`,
    url ? `URL:${url}` : '',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ].filter(Boolean);
}

// The events for one programme: when applications open and when they close,
// only from dates the company has confirmed. Expected dates are left out.
export function programmeEvents(programme, now = new Date()) {
  if (programme.dateStatus !== 'confirmed' && programme.dateStatus !== 'rolling') return [];
  const events = [];
  const name = `${programme.company}: ${programme.programmeName}`;
  const apply = applyTarget(programme);
  const base = `${name}\nCycle: ${programme.cycle}${apply ? `\nApply: ${apply}` : ''}\nSource: ${programme.sourceUrl}`;
  const opens = parseProgrammeDate(programme.opensDate, 'start');
  const closes = parseProgrammeDate(programme.closesDate, 'end');
  if (opens != null) {
    const note = isMonthOnly(programme.opensDate) ? `\nThe company gives the month only (${formatProgrammeDate(programme.opensDate)}): check its page from the 1st.` : '';
    events.push(icsEvent({ uid: `${programme.id}-opens@uk-biotech-tracker`, time: opens, summary: `Opens: ${name}`, description: base + note, url: apply, now }));
  }
  if (closes != null) {
    const note = isMonthOnly(programme.closesDate) ? `\nThe company gives the month only (${formatProgrammeDate(programme.closesDate)}): this is the last day of that month, so apply earlier.` : '';
    const early = programme.closesEarly ? `\n${programme.closesEarly}` : '';
    events.push(icsEvent({ uid: `${programme.id}-closes@uk-biotech-tracker`, time: closes, summary: `Deadline: ${name}`, description: base + note + early, url: apply, now }));
  }
  return events;
}

export function hasCalendarDates(programme) {
  return programmeEvents(programme).length > 0;
}

// A whole calendar file for one or more programmes.
export function buildIcs(programmes, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UK Biotech Tracker//Internships and placements//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Internship and placement deadlines',
    ...programmes.flatMap(programme => programmeEvents(programme, now).flat()),
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

// Programmes whose dates aren't confirmed can't go in a calendar: say why.
export function calendarNote(programme) {
  if (programme.dateStatus === 'expected') return `${expectedLabel(programme)}. Only confirmed dates go in your calendar.`;
  if (!hasCalendarDates(programme)) return 'No dates published yet, so there is nothing to add to a calendar.';
  return '';
}

export function downloadIcs(filename, programmes, now = new Date()) {
  const url = URL.createObjectURL(new Blob([buildIcs(programmes, now)], { type: 'text/calendar;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Saved programmes in the order to act on them: earliest deadline first, then by stage.
export function applicationOrder(programmes, applications, compare) {
  return [...programmes].sort((a, b) => {
    const rank = programme => STAGE_RANK[(applications[programme.id] || {}).stage] ?? 0;
    const finished = programme => ['offer', 'rejected'].includes((applications[programme.id] || {}).stage);
    return Number(finished(a)) - Number(finished(b)) || compare(a, b) || rank(a) - rank(b);
  });
}
