// The Outreach coach's plan and stats: weeks, the goal, the streak, the
// funnel, reply rates only from 5 of a kind, and what an opted-in report shares.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAN, cleanGoal, weekStart, thisWeek, streak, funnel, groupStats, reportExtras } from '../../outreach-stats.js';
import { cleanSent, markReplied, markFollowUpSent, markClosed } from '../../outreach-followups.js';

const sent = (sentOn, extra = {}) => cleanSent({ sentOn, subject: 's', variant: 'founder', subjectStyle: 'intro', words: 100, ...extra });
const item = (record, status = record ? 'emailed' : 'none') => ({ record, status });

test('weeks run Monday to Sunday, across months and years', () => {
  assert.equal(weekStart('2026-12-13'), '2026-12-07'); // a Sunday
  assert.equal(weekStart('2026-12-14'), '2026-12-14'); // a Monday
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
  assert.equal(weekStart('2027-03-28'), '2027-03-22'); // the day the clocks change
});

test('the goal: default 5, whole numbers from 1 to 50', () => {
  assert.equal(cleanGoal(undefined), PLAN.defaultGoal);
  assert.equal(cleanGoal('8'), 8);
  assert.equal(cleanGoal(0), 5);
  assert.equal(cleanGoal(500), 5);
  assert.equal(cleanGoal('lots'), 5);
});

test('this week counts new emails only, Monday to Sunday', () => {
  const items = [item(sent('2026-12-14')), item(markFollowUpSent(sent('2026-12-07'), '2026-12-15')), item(sent('2026-12-16')), item(null)];
  const week = thisWeek(items, 5, '2026-12-17');
  assert.deepEqual(week, { sent: 2, goal: 5, start: '2026-12-14', end: '2026-12-20', left: 3, met: false });
  assert.equal(thisWeek(items, 2, '2026-12-20').met, true);
  assert.equal(thisWeek(items, 2, '2026-12-21').sent, 0);
});

test('the streak: weeks in a row at the goal; this week counts once met', () => {
  const weeks = { '2026-11-23': 2, '2026-11-30': 3, '2026-12-07': 2, '2026-12-14': 1 };
  const items = Object.entries(weeks).flatMap(([monday, count]) => Array.from({ length: count }, () => item(sent(monday))));
  assert.equal(streak(items, 2, '2026-12-16'), 3, 'this week not met yet: the 3 before it');
  items.push(item(sent('2026-12-15')));
  assert.equal(streak(items, 2, '2026-12-16'), 4, 'now this week counts too');
  assert.equal(streak(items, 3, '2026-12-16'), 0, 'last week missed a goal of 3');
  assert.equal(streak(items, 2, '2026-12-28'), 0, 'a missed week breaks it');
  assert.equal(streak([], 5, '2026-12-16'), 0);
});

test('the funnel: researched → emailed → followed up → replies → calls → offers', () => {
  const items = [
    item(null),
    item(null, 'emailed'), // old tracker data without a record still counts
    item(sent('2026-12-01')),
    item(markFollowUpSent(sent('2026-12-01'), '2026-12-08')),
    item(markReplied(markFollowUpSent(sent('2026-11-20'), '2026-11-27'), '2026-12-01', 'call'), 'call'),
    item(markReplied(sent('2026-11-10'), '2026-11-12', 'offer'), 'offer'),
    item(null, 'replied'),
    item(markClosed(sent('2026-10-01'), '2026-11-01'), 'no'),
  ];
  assert.deepEqual(Object.fromEntries(funnel(items).map(stage => [stage.key, stage.count])), {
    researched: 8, sent: 7, followed: 2, replies: 3, calls: 2, offers: 1,
  });
  const [researched, emailed, followed, replies, calls, offers] = funnel(items).map(stage => stage.count);
  assert.ok(emailed <= researched && followed <= emailed && replies <= emailed && calls <= replies && offers <= calls, 'each stage is a subset of an earlier one');
});

test('reply rates only for groups of 5 or more', () => {
  const items = [
    ...Array.from({ length: 5 }, (_, i) => item(i < 2 ? markReplied(sent('2026-11-01'), '2026-11-05', 'more') : sent('2026-11-01'))),
    ...Array.from({ length: 4 }, () => item(sent('2026-11-01', { variant: 'spinout', subjectStyle: 'question' }))),
  ];
  const byVariant = groupStats(items, 'variant');
  assert.deepEqual(byVariant.shown, [{ key: 'founder', label: 'Startup founder', sent: 5, replies: 2, rate: 40 }]);
  assert.equal(byVariant.tooFew, 4);
  const bySubject = groupStats(items, 'subjectStyle');
  assert.equal(bySubject.shown[0].key, 'intro');
  assert.equal(groupStats([], 'variant').shown.length, 0);
});

test('an opted-in report shares the situation, word count and follow-ups only', () => {
  const record = markFollowUpSent(sent('2026-12-01', { name: 'Dr Someone', role: 'CEO', subject: 'Secret subject' }), '2026-12-08');
  assert.deepEqual(reportExtras(record), { variant: 'founder', wordCount: 100, followUp: 1 });
  assert.equal(reportExtras(null), null);
  assert.deepEqual(reportExtras(sent('2026-12-01', { words: 0 })).wordCount, null);
});
