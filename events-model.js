// Events (#/events): the researched list in data/events.json plus events that
// students suggested and an admin approved (public_events, via /api/live).
// Pure functions: normalising, filtering, grouping by month and the .ics file.

import { icsText, foldLine, icsStamp } from './applications.js';

export const EVENT_TYPES = ['Networking', 'Careers fair', 'Talk', 'Hackathon', 'Demo day', 'Open day', 'Conference'];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = value => (typeof value === 'string' ? value.trim() : '');

// One shape for both sources (data/events.json uses camelCase, the database snake_case).
export function normaliseEvent(raw) {
  const pick = (camel, snake) => raw[camel] ?? raw[snake];
  const event = {
    id: str(raw.id),
    title: str(raw.title),
    organiser: str(raw.organiser),
    type: EVENT_TYPES.includes(raw.type) ? raw.type : 'Talk',
    startDate: str(pick('startDate', 'start_date')),
    endDate: str(pick('endDate', 'end_date')),
    time: str(raw.time),
    city: str(raw.city),
    venue: str(raw.venue),
    online: Boolean(raw.online),
    cost: str(raw.cost),
    studentFriendly: Boolean(pick('studentFriendly', 'student_friendly')),
    studentFriendlyWhy: str(pick('studentFriendlyWhy', 'student_friendly_why')),
    registrationUrl: str(pick('registrationUrl', 'registration_url')),
    sourceUrl: str(pick('sourceUrl', 'source_url')),
    lastVerified: str(pick('lastVerified', 'last_verified')),
    notes: str(raw.notes),
    companySlugs: Array.isArray(pick('companySlugs', 'company_slugs')) ? pick('companySlugs', 'company_slugs').filter(slug => typeof slug === 'string') : [],
  };
  if (!event.id || !event.title || !DATE.test(event.startDate) || !/^https?:\/\//.test(event.sourceUrl)) return null;
  if (!DATE.test(event.endDate) || event.endDate < event.startDate) event.endDate = '';
  for (const key of ['registrationUrl']) if (event[key] && !/^https?:\/\//.test(event[key])) event[key] = '';
  return event;
}

// The researched events first; an approved suggestion with the same id doesn't duplicate one.
export function mergeEvents(researched = [], live = []) {
  const byId = new Map();
  for (const raw of [...live, ...researched]) {
    const event = normaliseEvent(raw);
    if (event) byId.set(event.id, event);
  }
  return [...byId.values()].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
}

export const lastDay = event => event.endDate || event.startDate;
export const isPast = (event, today) => lastDay(event) < today;
export const isFree = event => /^free\b/i.test(event.cost);

export const EMPTY_EVENT_FILTERS = { type: '', city: '', free: false, online: false, past: false, students: false };

export function filterEvents(events, filters, today) {
  return events.filter(event => (filters.past || !isPast(event, today))
    && (!filters.type || event.type === filters.type)
    && (!filters.city || event.city === filters.city)
    && (!filters.free || isFree(event))
    && (!filters.online || event.online)
    && (!filters.students || event.studentFriendly));
}

// [{ month: '2027-01', label: 'January 2027', events }]
export function groupByMonth(events) {
  const months = new Map();
  for (const event of events) {
    const month = event.startDate.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(event);
  }
  return [...months.entries()].map(([month, list]) => ({
    month,
    label: new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    events: list,
  }));
}

const fmt = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

// "Wed, 27 Jan 2027" or "27–28 Jan 2027" or "30 Jan – 2 Feb 2027"
export function eventDateText(event) {
  if (!event.endDate || event.endDate === event.startDate) return fmt(event.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const sameMonth = event.startDate.slice(0, 7) === event.endDate.slice(0, 7);
  const sameYear = event.startDate.slice(0, 4) === event.endDate.slice(0, 4);
  const start = fmt(event.startDate, sameMonth ? { day: 'numeric' } : sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  return `${start}–${fmt(event.endDate, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export const placeText = event => [event.online ? 'Online' : '', event.venue, event.city].filter(Boolean).join(', ');

/* ---------- Calendar ---------- */

const icsDay = iso => iso.replace(/-/g, '');
const nextDay = iso => new Date(Date.parse(`${iso}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

// All-day events (times are free text, so they go in the description).
export function eventIcs(events, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UK Biotech Tracker//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:UK biotech events',
  ];
  for (const event of events) {
    const description = [
      event.organiser && `Organiser: ${event.organiser}`,
      event.time && `Time: ${event.time}`,
      event.cost && `Cost: ${event.cost}`,
      event.registrationUrl && `Register: ${event.registrationUrl}`,
      `Source: ${event.sourceUrl}`,
      event.notes,
    ].filter(Boolean).join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@uk-biotech-tracker`,
      `DTSTAMP:${icsStamp(now)}`,
      `DTSTART;VALUE=DATE:${icsDay(event.startDate)}`,
      `DTEND;VALUE=DATE:${icsDay(nextDay(lastDay(event)))}`,
      `SUMMARY:${icsText(event.title)}`,
      `DESCRIPTION:${icsText(description)}`,
      ...(placeText(event) ? [`LOCATION:${icsText(placeText(event))}`] : []),
      `URL:${event.registrationUrl || event.sourceUrl}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

// Events a startup's page should show: only where the source names the company.
export const eventsForCompany = (events, slug, today) => events.filter(event => event.companySlugs.includes(slug) && !isPast(event, today));
