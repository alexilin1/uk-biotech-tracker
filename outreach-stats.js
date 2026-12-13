// The Outreach coach's plan and personal stats: a weekly goal, the streak,
// the funnel (researched → sent → followed up → replies → calls → offers) and
// reply rates by situation and subject style once there are enough emails to
// say anything. Pure functions only; everything stays in this browser.
//
// items: [{ record, status }], one per tracked company or saved programme.
// `status` is the tracker status (none, emailed, replied, call, offer, no);
// programme stages are mapped onto it by the caller.

import { addDays } from './outreach-followups.js';
import { VARIANTS, SUBJECT_STYLE_LABELS } from './outreach-rules.js';

export const PLAN = {
  defaultGoal: 5,
  maxGoal: 50,
  // A situation or subject style gets its own reply rate from this many emails.
  minForStats: 5,
};

export const cleanGoal = value => {
  const goal = Math.round(Number(value));
  return Number.isFinite(goal) && goal >= 1 && goal <= PLAN.maxGoal ? goal : PLAN.defaultGoal;
};

// Monday of the week holding isoDate (weeks run Monday to Sunday, as in the UK).
export function weekStart(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(isoDate, -weekday);
}

const sentDates = items => items.map(item => item.record?.sentOn).filter(Boolean);

// Emails sent this week (follow-ups don't count: they're not new outreach).
export function thisWeek(items, goal, today) {
  const start = weekStart(today);
  const end = addDays(start, 6);
  const sent = sentDates(items).filter(date => date >= start && date <= end).length;
  return { sent, goal, start, end, left: Math.max(0, goal - sent), met: sent >= goal };
}

// Weeks in a row the goal was met, counting this week only once it's met.
export function streak(items, goal, today) {
  const perWeek = new Map();
  for (const date of sentDates(items)) {
    const week = weekStart(date);
    perWeek.set(week, (perWeek.get(week) || 0) + 1);
  }
  let week = weekStart(today);
  if ((perWeek.get(week) || 0) < goal) week = addDays(week, -7);
  let weeks = 0;
  while ((perWeek.get(week) || 0) >= goal) {
    weeks += 1;
    week = addDays(week, -7);
  }
  return weeks;
}

const SENT_STATUSES = new Set(['emailed', 'replied', 'call', 'offer', 'no']);
const replied = ({ record, status }) => Boolean(record?.repliedOn) || ['replied', 'call', 'offer'].includes(status) || (status === 'no' && !record?.closedOn && Boolean(record?.outcome));
const called = ({ record, status }) => ['call', 'offer'].includes(status) || ['call', 'offer'].includes(record?.outcome);
const offered = ({ record, status }) => status === 'offer' || record?.outcome === 'offer';

// Each stage counts the items that reached it. Old tracker entries without a
// sent record still count from their status.
export function funnel(items) {
  const sent = items.filter(item => item.record || SENT_STATUSES.has(item.status));
  return [
    { key: 'researched', label: 'Researched', count: items.length },
    { key: 'sent', label: 'Emailed', count: sent.length },
    { key: 'followed', label: 'Followed up', count: sent.filter(item => item.record?.followUps.length).length },
    { key: 'replies', label: 'Replies', count: sent.filter(replied).length },
    { key: 'calls', label: 'Calls', count: sent.filter(called).length },
    { key: 'offers', label: 'Offers', count: sent.filter(offered).length },
  ];
}

// Reply rates by situation (variant) or subject style. Only groups with at
// least PLAN.minForStats emails are shown; the rest are counted as "too few".
export function groupStats(items, by) {
  const labels = by === 'variant'
    ? Object.fromEntries(Object.entries(VARIANTS).map(([key, variant]) => [key, variant.label]))
    : SUBJECT_STYLE_LABELS;
  const groups = new Map();
  for (const item of items) {
    if (!item.record) continue;
    const key = item.record[by === 'variant' ? 'variant' : 'subjectStyle'];
    const group = groups.get(key) || { key, label: labels[key] || key, sent: 0, replies: 0 };
    group.sent += 1;
    if (replied(item)) group.replies += 1;
    groups.set(key, group);
  }
  const all = [...groups.values()];
  const shown = all.filter(group => group.sent >= PLAN.minForStats)
    .map(group => ({ ...group, rate: Math.round((group.replies / group.sent) * 100) }))
    .sort((a, b) => b.sent - a.sent || a.label.localeCompare(b.label));
  return { shown, tooFew: all.filter(group => group.sent < PLAN.minForStats).reduce((sum, group) => sum + group.sent, 0) };
}

// What to share with an outcome report, if the student opts in: the
// situation, the word count and how many follow-ups went before the outcome.
// Nothing that could identify the student or the person they wrote to.
export function reportExtras(record) {
  if (!record) return null;
  return { variant: record.variant, wordCount: record.words || null, followUp: record.followUps.length };
}
