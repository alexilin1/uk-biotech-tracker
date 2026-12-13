// The Outreach coach after sending: follow-up dates (and time zones), stopping
// on a reply, the follow-up drafts, the LinkedIn note, calendar reminders and
// the record's trip through the tracker and sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { COMPANIES } from '../../data.js';
import { PROGRAMMES } from '../../programmes.js';
import {
  addDays, daysBetween, followUpDue, outreachState, pendingFollowUps, followUpLists, cleanSent, sameSent, sentRecord,
  markFollowUpSent, markReplied, markClosed, undoLast, followUpEmail, linkedinNote, linkedinSearch, reSubject, anglesFor,
  matchingEvents, reminderIcs,
} from '../../outreach-followups.js';
import { senderDefaults, wordCount, parseLeaders } from '../../outreach.js';
import { LENGTH, LINKEDIN_NOTE_MAX, VARIANTS } from '../../outreach-rules.js';
import { cleanEntry, needsFollowUp, todayIso } from '../../tracker.js';
import { cleanApplication } from '../../applications.js';
import { mergeTracker, changedKeys } from '../../tracker-sync.js';

const SENDER = senderDefaults({ name: 'Alex', course: 'Biochemistry', year: 'second', uni: 'UCL', offer: 'lab', timing: 'summer' });
const record = (overrides = {}) => cleanSent({ sentOn: '2026-12-13', name: 'Prof Dimitri Kullmann', role: 'scientific founder and CSO', variant: 'spinout', subject: 'EpilepsyGTx + a biochemistry student', subjectStyle: 'intro', words: 104, tone: 'warm', ...overrides });
const company = slug => COMPANIES.find(item => item.slug === slug);

test('dates: plain calendar arithmetic across months, years, leap days and clock changes', () => {
  assert.equal(addDays('2026-12-13', 7), '2026-12-20');
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
  assert.equal(addDays('2028-02-25', 7), '2028-03-03');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  // UK clocks go forward on 28 Mar 2027 and back on 31 Oct 2027: no day is lost or doubled.
  assert.equal(addDays('2027-03-25', 7), '2027-04-01');
  assert.equal(addDays('2027-10-28', 7), '2027-11-04');
  assert.equal(daysBetween('2027-03-25', '2027-04-15'), 21);
});

test('follow-up #1 a week after the email, #2 two weeks after #1 (21 days on time)', () => {
  const sent = record();
  assert.equal(followUpDue(sent, 1), '2026-12-20');
  assert.equal(followUpDue(sent, 2), '2027-01-03');
  assert.equal(daysBetween(sent.sentOn, followUpDue(sent, 2)), 21);
  // #1 went three days late: #2 is still two weeks after it.
  const late = markFollowUpSent(sent, '2026-12-23');
  assert.equal(followUpDue(late, 2), '2027-01-06');
  assert.deepEqual(pendingFollowUps(sent), [{ n: 1, on: '2026-12-20' }, { n: 2, on: '2027-01-03' }]);
});

test('the sequence: waiting, due, then the second, then another channel; never a third email', () => {
  let sent = record();
  assert.deepEqual(outreachState(sent, '2026-12-19'), { stage: 'waiting', n: 1, dueOn: '2026-12-20' });
  assert.deepEqual(outreachState(sent, '2026-12-20'), { stage: 'due', n: 1, dueOn: '2026-12-20' });
  assert.equal(outreachState(sent, '2027-02-01').stage, 'due', 'still #1 if never sent');
  sent = markFollowUpSent(sent, '2026-12-20');
  assert.deepEqual(outreachState(sent, '2026-12-21'), { stage: 'waiting', n: 2, dueOn: '2027-01-03' });
  assert.equal(outreachState(sent, '2027-01-03').stage, 'due');
  sent = markFollowUpSent(sent, '2027-01-03');
  assert.equal(outreachState(sent, '2027-01-04').stage, 'waiting');
  assert.equal(outreachState(sent, '2027-01-04').n, 0);
  assert.equal(outreachState(sent, '2027-01-10').stage, 'switch');
  // A third "sent" is ignored: at most two follow-ups.
  assert.equal(markFollowUpSent(sent, '2027-01-11').followUps.length, 2);
  assert.deepEqual(pendingFollowUps(sent), []);
});

test('a reply stops the sequence at once, whatever is due', () => {
  const due = record();
  const replied = markReplied(due, '2026-12-22', 'call');
  assert.equal(outreachState(replied, '2026-12-22').stage, 'replied');
  assert.equal(outreachState(replied, '2027-06-01').stage, 'replied');
  assert.deepEqual(pendingFollowUps(replied), []);
  const lists = followUpLists([{ key: 'a', name: 'A', record: replied }, { key: 'b', name: 'B', record: due }], '2026-12-22');
  assert.deepEqual(lists.due.map(item => item.key), ['b']);
  assert.equal(lists.upcoming.length, 0);
  assert.equal(reminderIcs([{ key: 'a', name: 'A', record: replied }]).count, 0);
  // Closing with no reply stops it too, and undo brings it back.
  const closed = markClosed(due, '2027-01-10');
  assert.equal(outreachState(closed, '2027-01-10').stage, 'closed');
  assert.equal(outreachState(undoLast(closed), '2027-01-10').stage, 'due');
  assert.equal(undoLast(markFollowUpSent(due, '2026-12-20')).followUps.length, 0);
});

test('time zones: due dates are the same everywhere; "today" is the student’s own day', () => {
  const script = `import('./outreach-followups.js').then(async m => {
    const { todayIso } = await import('./tracker.js');
    const r = m.cleanSent({ sentOn: '2027-03-21', subject: 's' });
    const at = new Date('2027-03-27T23:30:00Z');
    console.log(JSON.stringify([m.followUpDue(r, 1), m.followUpDue(r, 2), todayIso(at), m.outreachState(r, todayIso(at)).stage]));
  })`;
  const run = tz => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: tz }, cwd: new URL('../../', import.meta.url) }).toString());
  const london = run('Europe/London');
  const auckland = run('Pacific/Auckland');
  const losAngeles = run('America/Los_Angeles');
  assert.deepEqual(london.slice(0, 2), ['2027-03-28', '2027-04-11']);
  assert.deepEqual(auckland.slice(0, 2), london.slice(0, 2));
  assert.deepEqual(losAngeles.slice(0, 2), london.slice(0, 2));
  // 23:30 UTC on 27 Mar is still the 27th in London and LA, but the 28th in Auckland.
  assert.deepEqual(london.slice(2), ['2027-03-27', 'waiting']);
  assert.deepEqual(losAngeles.slice(2), ['2027-03-27', 'waiting']);
  assert.deepEqual(auckland.slice(2), ['2027-03-28', 'due']);
});

test('the record: what is kept, cleaned and compared', () => {
  assert.equal(cleanSent(null), null);
  assert.equal(cleanSent({ sentOn: 'yesterday' }), null);
  const messy = cleanSent({ sentOn: '2026-12-13', variant: 'spam', subjectStyle: 'x', words: -4, tone: 'shouty', followUps: ['2026-12-20', 'nope', '2027-01-03', '2027-01-04'], outcome: 'maybe', subject: 'a'.repeat(300) });
  assert.equal(messy.variant, 'founder');
  assert.equal(messy.subjectStyle, 'own');
  assert.equal(messy.words, 0);
  assert.equal(messy.tone, 'warm');
  assert.deepEqual(messy.followUps, ['2026-12-20', '2027-01-03']);
  assert.equal(messy.outcome, '');
  assert.equal(messy.subject.length, 120);
  // Same record with keys in another order (as Postgres jsonb returns them): equal.
  const shuffled = Object.fromEntries(Object.entries(record()).reverse());
  assert.ok(sameSent(record(), shuffled));
  assert.ok(!sameSent(record(), markFollowUpSent(record(), '2026-12-20')));
  // No email address is ever part of the record.
  assert.ok(!('to' in sentRecord({ sentOn: '2026-12-13', recipient: null, variant: 'founder', subject: 's', subjectIndex: 0, words: 90, to: 'a@b.com' })));
});

test('sentRecord: role, name, subject style and word count from the builder', () => {
  const [ceo, cso] = parseLeaders(company('epilepsygtx').leaders).people;
  const r = sentRecord({ sentOn: '2026-12-13', recipient: cso, variant: 'spinout', subject: 'help with your gene therapy?', subjectIndex: 1, subjectEdited: false, words: 98, tone: 'formal' });
  assert.equal(r.name, cso.display);
  assert.equal(r.role, 'scientific founder and CSO');
  assert.equal(r.subjectStyle, 'offer');
  assert.equal(r.words, 98);
  assert.equal(sentRecord({ sentOn: '2026-12-13', recipient: ceo, variant: 'founder', subject: 'x', subjectIndex: 2, subjectEdited: true, words: 80 }).subjectStyle, 'own');
  assert.equal(sentRecord({ sentOn: '2026-12-13', recipient: null, variant: 'founder', subject: 'x', subjectIndex: 0, words: 80 }).role, 'team');
  for (const variant of Object.values(VARIANTS)) assert.equal(variant.subjectStyles.length, variant.subjects.length);
});

test('follow-up drafts: same voice, "Re:" subject, under 60 words, for every company and situation', () => {
  assert.equal(reSubject('EpilepsyGTx + a student'), 'Re: EpilepsyGTx + a student');
  assert.equal(reSubject('Re: hello'), 'Re: hello');
  for (const companyRecord of COMPANIES) {
    const leaders = parseLeaders(companyRecord.leaders).people;
    const target = { name: companyRecord.name, field: companyRecord.field, hiringSignal: companyRecord.hiringSignal };
    for (const variant of ['founder', 'spinout', 'event', 'advice']) {
      for (const tone of ['warm', 'formal']) {
        const sent = record({ variant, tone, name: leaders[0]?.display || '', subject: `${companyRecord.name} + a biochemistry student` });
        for (const n of [1, 2]) {
          for (const angle of anglesFor(target)) {
            const email = followUpEmail({ n, record: sent, target, sender: SENDER, angle });
            const words = wordCount(email.body);
            assert.ok(words < LENGTH.followUpMax, `${companyRecord.slug} ${variant} #${n} ${angle}: ${words} words`);
            assert.ok(email.subject.startsWith('Re: '));
            assert.ok(email.body.endsWith('\nAlex'));
            if (n === 2) break;
          }
        }
      }
    }
  }
  const warm = followUpEmail({ n: 1, record: record(), target: { name: 'EpilepsyGTx', field: 'gene' }, sender: SENDER });
  assert.match(warm.body, /^Hi Dimitri,/);
  assert.match(warm.body, /Best wishes,\nAlex$/);
  const formal = followUpEmail({ n: 2, record: record({ tone: 'formal' }), target: { name: 'EpilepsyGTx', field: 'gene' }, sender: SENDER });
  assert.match(formal.body, /^Dear Professor Kullmann,/);
  assert.match(formal.body, /last note/);
  // A hiring signal gives a ready angle; without one the student fills in their own.
  assert.deepEqual(anglesFor({ hiringSignal: 'Hiring' }), ['hiring', 'idea', 'update']);
  assert.deepEqual(anglesFor({}), ['idea', 'update']);
  assert.match(warm.body, /\[One concrete idea/);
  for (const programme of PROGRAMMES) {
    const email = followUpEmail({ n: 1, record: record({ variant: 'bigco', name: '', subject: `question about ${programme.programmeName}` }), target: { name: programme.company, programme: programme.programmeName, field: 'other' }, sender: SENDER });
    assert.ok(wordCount(email.body) < LENGTH.followUpMax, programme.id);
  }
});

test('the LinkedIn note always fits in 300 characters', () => {
  const long = senderDefaults({ name: 'Maximiliana-Alexandria', course: 'Molecular and Cellular Biochemistry with a Year in Industry', year: 'masters', uni: 'the London School of Hygiene and Tropical Medicine' });
  for (const companyRecord of COMPANIES) {
    const leader = parseLeaders(companyRecord.leaders).people[0];
    for (const sender of [SENDER, long]) {
      const note = linkedinNote({ record: record({ name: leader?.display || '' }), target: { name: companyRecord.name, field: companyRecord.field }, sender });
      assert.ok([...note].length <= LINKEDIN_NOTE_MAX, `${companyRecord.slug}: ${[...note].length}`);
      assert.match(note, /^Hi/);
    }
  }
  const note = linkedinNote({ record: record(), target: { name: 'EpilepsyGTx', field: 'gene' }, sender: SENDER });
  assert.match(note, /^Hi Dimitri, I’m Alex/);
  assert.equal(linkedinSearch(record(), { name: 'EpilepsyGTx' }), 'https://www.linkedin.com/search/results/people/?keywords=Dimitri%20Kullmann%20EpilepsyGTx');
});

test('matching events: the company’s own first, then the same city, upcoming only', () => {
  const events = [
    { id: 'past', title: 'Past', startDate: '2026-11-01', studentFriendly: true, city: 'London' },
    { id: 'any', title: 'Any', startDate: '2027-01-20', studentFriendly: true, city: 'York' },
    { id: 'city', title: 'City', startDate: '2027-02-01', studentFriendly: true, city: 'London' },
    { id: 'own', title: 'Own', startDate: '2027-03-01', studentFriendly: false, companySlugs: ['epilepsygtx'] },
    { id: 'closed', title: 'Not for students', startDate: '2027-01-10', studentFriendly: false, city: 'London' },
  ];
  assert.deepEqual(matchingEvents(events, { slug: 'epilepsygtx', city: 'London' }, '2026-12-13', 2).map(event => event.id), ['city', 'own']);
  assert.deepEqual(matchingEvents(events, { slug: 'other', city: 'London' }, '2026-12-13').map(event => event.id), ['any', 'city']);
});

test('calendar reminders: one all-day event per follow-up still to send', () => {
  const items = [
    { key: 'company:epilepsygtx', name: 'EpilepsyGTx', record: record({ subject: 'gene therapy, a question; and more' }) },
    { key: 'company:other', name: 'Other', record: markFollowUpSent(record({ sentOn: '2026-12-01' }), '2026-12-08') },
  ];
  const { text, count } = reminderIcs(items, { now: new Date('2026-12-13T10:00:00Z'), link: 'https://example.org/#/tracker' });
  assert.equal(count, 3);
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(text), 'every line ends in CRLF');
  assert.ok(text.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75), 'lines folded at 75 octets');
  const unfolded = text.replace(/\r\n /g, '');
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20270103/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261222/);
  assert.match(unfolded, /SUMMARY:Follow up #1: EpilepsyGTx/);
  assert.match(unfolded, /gene therapy\\, a question\\; and more/);
  assert.equal(new Set(unfolded.match(/UID:[^\r]+/g)).size, 3);
});

test('tracker entries keep the record; the old badge rule still works without one', () => {
  const entry = cleanEntry({ status: 'emailed', changed: '2026-12-13', note: '', outreach: record() });
  assert.deepEqual(entry.outreach, record());
  assert.ok(!('outreach' in cleanEntry({ status: 'emailed', changed: '2026-12-13', outreach: { sentOn: 'bad' } })));
  assert.deepEqual(cleanApplication({ stage: 'applied', outreach: record({ variant: 'bigco' }) }).outreach.variant, 'bigco');
  const day = iso => new Date(`${iso}T12:00:00`);
  assert.equal(needsFollowUp(entry, day('2026-12-19')), false);
  assert.equal(needsFollowUp(entry, day('2026-12-20')), true);
  assert.equal(needsFollowUp({ ...entry, outreach: markReplied(record(), '2026-12-15', 'call') }, day('2026-12-20')), false);
  assert.equal(needsFollowUp({ status: 'emailed', changed: '2026-12-01', note: '' }, day('2026-12-08')), true);
  assert.equal(todayIso(day('2026-12-20')), '2026-12-20');
});

test('sync carries the record; a database without the column keeps this browser’s', () => {
  const lists = (tracker = {}) => ({ shortlist: new Set(['epilepsygtx']), tracker, applications: {} });
  const row = overrides => ({ item_type: 'startup', item_id: 'epilepsygtx', status: 'emailed', starred: true, status_changed_at: '2026-12-13', note: '', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', ...overrides });
  // Another device sent follow-up #1: it arrives here.
  const here = lists({ epilepsygtx: cleanEntry({ status: 'emailed', changed: '2026-12-13', outreach: record() }) });
  const remoteRecord = Object.fromEntries(Object.entries(markFollowUpSent(record(), '2026-12-20')).reverse());
  mergeTracker(here, { 'startup:epilepsygtx': { at: Date.parse('2026-12-14'), synced: Date.parse('2026-12-14') } }, [row({ outreach: remoteRecord })], Date.parse('2026-12-21'));
  assert.deepEqual(here.tracker.epilepsygtx.outreach.followUps, ['2026-12-20']);
  // A row from a database without the column (no field at all) leaves the local record alone.
  const old = lists({ epilepsygtx: cleanEntry({ status: 'emailed', changed: '2026-12-13', outreach: record() }) });
  mergeTracker(old, {}, [row({})], Date.parse('2026-12-21'));
  assert.deepEqual(old.tracker.epilepsygtx.outreach, record());
  // A newer change from a browser that never had the record keeps it.
  const other = lists({ epilepsygtx: cleanEntry({ status: 'emailed', changed: '2026-12-13', outreach: record() }) });
  const { push } = mergeTracker(other, { 'startup:epilepsygtx': { at: Date.parse('2026-12-14') } }, [row({ status: 'replied', outreach: null, updated_at: '2026-12-22T00:00:00Z' })], Date.parse('2026-12-23'));
  assert.equal(other.tracker.epilepsygtx.status, 'replied');
  assert.deepEqual(other.tracker.epilepsygtx.outreach, record());
  assert.ok(push.has('startup:epilepsygtx'));
  // Marking a follow-up as sent is a change to send.
  const before = lists({ epilepsygtx: cleanEntry({ status: 'emailed', outreach: record() }) });
  const after = lists({ epilepsygtx: cleanEntry({ status: 'emailed', outreach: markFollowUpSent(record(), '2026-12-20') }) });
  assert.deepEqual([...changedKeys(before, after)], ['startup:epilepsygtx']);
});
