// The Outreach coach after the email is sent: what was sent, when the two
// follow-ups are due, their drafts, the LinkedIn note and the calendar
// reminders. Pure functions only (tests run them in Node); the record is kept
// on the tracker entry (bt-tracker or bt-applications, `outreach`), so it
// syncs with the account like the rest of the tracker.
//
// A record: { sentOn, role, name, variant, subject, subjectStyle, words, tone,
//   followUps: [dates], repliedOn, outcome, closedOn }. Dates are YYYY-MM-DD in
// the student's own calendar, so a time zone or a clock change never moves a
// due date.

import { FOLLOW_UPS, LINKEDIN_NOTE_MAX, VARIANTS, DEFAULT_VARIANT, TONES, SUBJECT_STYLE_LABELS, FOLLOW_UP_ANGLES, REPLY_OUTCOMES } from './outreach-rules.js';
import { splitName, greetingLine, offerWork, timingText, introPhrase } from './outreach.js';
import { icsText, foldLine, icsStamp } from './ics.js';
import { isIsoDate } from './format.js';

/* ---------- The record ---------- */

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const date = value => (isIsoDate(value) ? value : '');
const REPLY_KEYS = new Set(REPLY_OUTCOMES.map(outcome => outcome.key));

// Keeps only well-formed values (a hand-edited file or an old row can't break
// the page). Always builds the keys in the same order, so two records can be
// compared as JSON. null when there is no valid send date.
export function cleanSent(value) {
  if (!value || typeof value !== 'object' || !isIsoDate(value.sentOn)) return null;
  const words = Number(value.words);
  return {
    sentOn: value.sentOn,
    role: text(value.role, 60),
    name: text(value.name, 80),
    variant: VARIANTS[value.variant] ? value.variant : DEFAULT_VARIANT,
    subject: text(value.subject, 120),
    subjectStyle: SUBJECT_STYLE_LABELS[value.subjectStyle] ? value.subjectStyle : 'own',
    words: Number.isInteger(words) && words >= 0 && words <= 2000 ? words : 0,
    tone: TONES[value.tone] ? value.tone : 'warm',
    followUps: (Array.isArray(value.followUps) ? value.followUps : []).filter(isIsoDate).slice(0, FOLLOW_UPS.max),
    repliedOn: date(value.repliedOn),
    outcome: REPLY_KEYS.has(value.outcome) ? value.outcome : '',
    closedOn: date(value.closedOn),
  };
}

export const sameSent = (a, b) => JSON.stringify(cleanSent(a)) === JSON.stringify(cleanSent(b));

// What the builder records when the student says they've sent it.
export function sentRecord({ sentOn, recipient, variant, subject, subjectIndex, subjectEdited, words, tone }) {
  const styles = (VARIANTS[variant] || VARIANTS[DEFAULT_VARIANT]).subjectStyles || [];
  const role = !recipient ? 'team' : recipient.role || 'named contact';
  return cleanSent({
    sentOn, role, name: recipient?.display || recipient?.name || '', variant, subject,
    subjectStyle: subjectEdited ? 'own' : styles[subjectIndex] || 'own', words, tone, followUps: [],
  });
}

/* ---------- Dates ---------- */

// Calendar arithmetic on YYYY-MM-DD (in UTC, so no daylight saving shifts).
export function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  const ms = iso => Date.UTC(...iso.split('-').map((part, i) => Number(part) - (i === 1 ? 1 : 0)));
  return Math.round((ms(to) - ms(from)) / 86400000);
}

// When follow-up n (1 or 2) is due: #1 a week after the email, #2 two weeks
// after #1 (21 days after the email if #1 went on time).
export function followUpDue(record, n) {
  const first = addDays(record.sentOn, FOLLOW_UPS.firstAfterDays);
  if (n === 1) return first;
  return addDays(record.followUps[0] || first, FOLLOW_UPS.secondAfterDays);
}

// Where the sequence is on `today` (YYYY-MM-DD):
//   replied / closed: stopped.
//   waiting: the next follow-up (n) is due on dueOn.
//   due: follow-up n is due (dueOn is when it became due).
//   switch: both follow-ups sent, no reply: time for LinkedIn or an event.
export function outreachState(record, today) {
  if (!record) return { stage: 'none' };
  if (record.repliedOn) return { stage: 'replied' };
  if (record.closedOn) return { stage: 'closed' };
  const sent = record.followUps.length;
  if (sent < FOLLOW_UPS.max) {
    const n = sent + 1;
    const dueOn = followUpDue(record, n);
    return { stage: today >= dueOn ? 'due' : 'waiting', n, dueOn };
  }
  const dueOn = addDays(record.followUps[FOLLOW_UPS.max - 1], FOLLOW_UPS.switchAfterDays);
  return { stage: today >= dueOn ? 'switch' : 'waiting', n: 0, dueOn };
}

// The follow-ups still to send, with their dates (for reminders).
export function pendingFollowUps(record) {
  if (!record || record.repliedOn || record.closedOn) return [];
  const pending = [];
  for (let n = record.followUps.length + 1; n <= FOLLOW_UPS.max; n++) pending.push({ n, on: followUpDue(record, n) });
  return pending;
}

// items: [{ key, name, href, record }]. Splits them into what needs doing
// today (follow-ups due and channel switches, oldest first) and what's coming.
export function followUpLists(items, today) {
  const due = [];
  const upcoming = [];
  for (const item of items) {
    if (!item.record) continue;
    const state = outreachState(item.record, today);
    if (state.stage === 'due' || state.stage === 'switch') due.push({ ...item, state });
    else if (state.stage === 'waiting') upcoming.push({ ...item, state });
  }
  const byDate = (a, b) => a.state.dueOn.localeCompare(b.state.dueOn) || a.name.localeCompare(b.name);
  return { due: due.sort(byDate), upcoming: upcoming.sort(byDate) };
}

/* ---------- Actions (each returns a new record) ---------- */

export const markFollowUpSent = (record, on) => cleanSent({ ...record, followUps: [...record.followUps, on].slice(0, FOLLOW_UPS.max) });
export const markReplied = (record, on, outcome) => cleanSent({ ...record, repliedOn: on, outcome });
export const markClosed = (record, on) => cleanSent({ ...record, closedOn: on });
export const undoLast = record => {
  if (record.repliedOn || record.closedOn) return cleanSent({ ...record, repliedOn: '', outcome: '', closedOn: '' });
  return cleanSent({ ...record, followUps: record.followUps.slice(0, -1) });
};

export const replyOutcome = key => REPLY_OUTCOMES.find(outcome => outcome.key === key) || null;

/* ---------- Drafts ---------- */

export const reSubject = subject => {
  const clean = (subject || '').trim();
  if (!clean) return 'Re: my email';
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
};

// The angles on offer for follow-up #1 at this company, the first being the default.
export function anglesFor(target = {}) {
  const keys = Object.keys(FOLLOW_UP_ANGLES).filter(key => !FOLLOW_UP_ANGLES[key].needs || target[FOLLOW_UP_ANGLES[key].needs]);
  return keys.sort((a, b) => Number(Boolean(FOLLOW_UP_ANGLES[b].needs)) - Number(Boolean(FOLLOW_UP_ANGLES[a].needs)));
}

const recipientOf = record => (record.name ? splitName(record.name.replace(/\s*\(.*\)$/, '')) : null);

// Follow-up n in the same voice as the email: same greeting and sign-off,
// a "Re:" subject so it stays in the thread, under 60 words.
// target: { name, field, programme, hiringSignal }. sender: senderDefaults().
export function followUpEmail({ n, record, target, sender, angle }) {
  const tone = TONES[record.tone] ? record.tone : 'warm';
  const greeting = greetingLine(tone, recipientOf(record), record.variant === 'bigco' && !record.name ? `${target.name} early careers` : target.name);
  const close = `${TONES[tone].signOff}\n${sender.name || '[your name]'}`;
  const work = offerWork(sender.offer, target.field) || '[what you could help with]';
  const timing = timingText(sender.timing);
  let paragraphs;
  if (n === 1) {
    const angleKey = FOLLOW_UP_ANGLES[angle] ? angle : anglesFor(target)[0];
    const angleText = FOLLOW_UP_ANGLES[angleKey].text;
    if (record.variant === 'bigco') {
      paragraphs = [`A quick follow-up on my question about the ${target.programme || 'programme'}, below. I know it’s a busy time, so even a one-line answer would help.`];
    } else if (record.variant === 'advice') {
      paragraphs = ['A quick follow-up on my note last week, below.', `${angleText.startsWith('[') ? angleText : `One more thought: ${angleText}`}`, 'Even a short reply by email would help a lot.'];
    } else {
      const lead = angleText.startsWith('[') ? `A quick follow-up on my email last week, with one new thought. ${angleText}` : `A quick follow-up on my email last week, with one new thought: ${angleText}`;
      paragraphs = [lead, `I’d still love to help with ${work}, ${timing}.`];
    }
  } else {
    const offer = ['founder', 'spinout', 'event'].includes(record.variant)
      ? 'If a small student project isn’t a fit right now, no problem at all, and thank you for reading.'
      : 'If now isn’t a good time, no problem at all, and thank you for reading.';
    paragraphs = [`I know inboxes get busy, so this is my last note. ${offer}`, 'And if it is, I’d be glad to hear from you.'];
  }
  return { subject: reSubject(record.subject), body: [greeting, ...paragraphs, close].join('\n\n') };
}

// A LinkedIn connection note, at most 300 characters (LinkedIn's limit for a
// note), dropping the least useful part first if the details are long.
export function linkedinNote({ record, target, sender }) {
  const who = recipientOf(record);
  const hi = who?.first ? `Hi ${who.first}, ` : 'Hi, ';
  const name = sender.name || '[your name]';
  const about = `${introPhrase(sender)} at ${sender.uni || '[your university]'}`;
  const work = offerWork(sender.offer, target.field);
  const emailed = record.variant === 'bigco'
    ? `I applied for the ${target.programme || 'programme'} and emailed with a question.`
    : `I emailed about helping with ${work || 'a small project'} at ${target.name}.`;
  const close = 'I’d be glad to connect and follow your work.';
  const options = [
    `${hi}I’m ${name}, ${about}. ${emailed} ${close}`,
    `${hi}I’m ${name}, ${about}. ${emailed}`,
    `${hi}I’m ${name}. ${emailed} ${close}`,
    `${hi}I’m ${name}. ${emailed}`,
  ];
  return options.find(note => [...note].length <= LINKEDIN_NOTE_MAX) || [...options[3]].slice(0, LINKEDIN_NOTE_MAX).join('');
}

// A LinkedIn people search for the person and company: a public route, never a guess at an address.
export function linkedinSearch(record, target) {
  const who = recipientOf(record);
  const keywords = [who?.name, target.name].filter(Boolean).join(' ');
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

// Upcoming events to meet them in person: ones the company is linked to,
// then student-friendly ones in the same city, then any student-friendly one.
export function matchingEvents(events, { slug, city } = {}, today, limit = 3) {
  const upcoming = (events || []).filter(event => (event.endDate || event.startDate) >= today);
  const picked = [];
  const add = list => list.forEach(event => { if (picked.length < limit && !picked.includes(event)) picked.push(event); });
  add(upcoming.filter(event => slug && (event.companySlugs || []).includes(slug)));
  add(upcoming.filter(event => event.studentFriendly && city && event.city === city));
  add(upcoming.filter(event => event.studentFriendly));
  return picked.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/* ---------- Calendar reminders (.ics) ---------- */

const compact = isoDate => isoDate.replace(/-/g, '');

// items: [{ key, name, record }]. One all-day event per follow-up still to send.
export function reminderIcs(items, { now = new Date(), link = '' } = {}) {
  const events = [];
  for (const item of items) {
    for (const { n, on } of pendingFollowUps(item.record)) {
      const what = n === 1 ? 'a new angle, under 60 words' : 'closing the loop politely';
      events.push([
        'BEGIN:VEVENT',
        `UID:${item.key.replace(/[^a-z0-9-]/gi, '-')}-${item.record.sentOn}-follow-up-${n}@uk-biotech-tracker`,
        `DTSTAMP:${icsStamp(now)}`,
        `DTSTART;VALUE=DATE:${compact(on)}`,
        `DTEND;VALUE=DATE:${compact(addDays(on, 1))}`,
        `SUMMARY:${icsText(`Follow up #${n}: ${item.name}`)}`,
        `DESCRIPTION:${icsText(`Follow-up #${n} to your email of ${item.record.sentOn} (“${item.record.subject}”): ${what}. Reply in the same thread. Your draft is ready in My list${link ? `: ${link}` : '.'} If they’ve replied, mark it there and skip this.`)}`,
        link ? `URL:${link}` : '',
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      ].filter(Boolean));
    }
  }
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UK Biotech Tracker//Outreach follow-ups//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Outreach follow-ups',
    ...events.flat(),
    'END:VCALENDAR',
  ];
  return { text: `${lines.map(foldLine).join('\r\n')}\r\n`, count: events.length };
}
