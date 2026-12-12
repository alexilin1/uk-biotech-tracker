// The weekly "What's new" email. The daily cron (api/cron.js) calls sendDigest:
// from Monday to Wednesday (UK time) it sends last week's changes (Monday to
// Sunday) to confirmed subscribers who haven't had this week's email yet, at
// most DAILY_CAP a day so the free email quota is never exceeded. Nothing is
// sent in a week with no changes.

import { settings } from './env.js';
import { select, update, eq } from './db.js';
import { sendEmail, emailReady, layout, escapeHtml } from './email.js';
import { groupByWeek, weekLabel, itemHref, recentItems, weekOf } from '../../changes-model.js';

export const DAILY_CAP = 250; // Brevo's free plan allows 300 a day; leave room for sign-up emails.
const SEND_DAYS = 3; // Monday, Tuesday, Wednesday.
const PER_GROUP = 10;

export const londonToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
const addDays = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

// The week to send on `today`, or null outside the sending days.
export function digestWeek(today) {
  const monday = weekOf(today);
  if (today > addDays(monday, SEND_DAYS - 1)) return null;
  const lastMonday = addDays(monday, -7);
  return { sendWeek: monday, from: lastMonday, to: addDays(monday, -1) };
}

export function buildDigest(items, week, site, unsubscribe) {
  const title = `What’s new: ${weekLabel(week.from).replace('Week of', 'week of')}`;
  const groups = groupByWeek(items).flatMap(entry => entry.groups);
  const htmlGroups = groups.map(group => {
    const list = group.items.slice(0, PER_GROUP).map(item => `<li style="margin-bottom:6px"><a href="${escapeHtml(site + '/' + itemHref(item))}" style="color:#5b21b6;font-weight:600">${escapeHtml(item.title)}</a>${item.detail ? `<br><span style="color:#55556a;font-size:14px">${escapeHtml(item.detail)}</span>` : ''}</li>`).join('');
    const more = group.items.length > PER_GROUP ? `<p style="margin:4px 0 0"><a href="${escapeHtml(site)}/#/new">And ${group.items.length - PER_GROUP} more on the site</a></p>` : '';
    return `<h2 style="font-size:16px;margin:20px 0 8px">${escapeHtml(group.label)} (${group.items.length})</h2><ul style="padding-left:20px;margin:0">${list}</ul>${more}`;
  }).join('');
  const textGroups = groups.map(group => {
    const lines = group.items.slice(0, PER_GROUP).map(item => `- ${item.title}${item.detail ? `: ${item.detail}` : ''}\n  ${site}/${itemHref(item)}`);
    if (group.items.length > PER_GROUP) lines.push(`- And ${group.items.length - PER_GROUP} more: ${site}/#/new`);
    return `${group.label} (${group.items.length})\n${lines.join('\n')}`;
  }).join('\n\n');
  const footer = `You get this because you subscribed on UK Biotech Tracker. <a href="${escapeHtml(unsubscribe)}">Unsubscribe</a> (this deletes your address). <a href="${escapeHtml(site)}/#/privacy">Privacy</a>`;
  return {
    subject: `UK Biotech Tracker: ${title}`,
    html: layout(title, `<p>Here’s what changed on <a href="${escapeHtml(site)}/#/new">UK Biotech Tracker</a> last week.</p>${htmlGroups}`, footer),
    text: `${title}\n\nWhat changed on UK Biotech Tracker last week (${site}/#/new):\n\n${textGroups}\n\n--\nUnsubscribe (deletes your address): ${unsubscribe}\nPrivacy: ${site}/#/privacy\n`,
  };
}

async function loadChanges(site) {
  const response = await fetch(`${site}/data/changes.json`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`changes.json: ${response.status}`);
  return response.json();
}

export async function sendDigest({ today = londonToday(), changes } = {}) {
  const s = settings();
  if (!emailReady(s)) return 'email not set up';
  const week = digestWeek(today);
  if (!week) return 'not a sending day';
  const data = changes || await loadChanges(s.siteUrl);
  const items = recentItems(data.items || [], week.to, 7);
  if (!items.length) return 'nothing new last week';
  const due = await select('subscribers', 'id,email,unsubscribe_token', {
    confirmed: 'is.true',
    or: `(last_sent_at.is.null,last_sent_at.lt.${week.sendWeek}T00:00:00Z)`,
  }, { order: 'confirmed_at.asc', limit: DAILY_CAP });
  let sent = 0;
  for (const subscriber of due) {
    const unsubscribe = `${s.siteUrl}/api/subscribe?unsubscribe=${subscriber.unsubscribe_token}`;
    const email = buildDigest(items, week, s.siteUrl, unsubscribe);
    try {
      await sendEmail({
        to: subscriber.email, ...email,
        headers: { 'List-Unsubscribe': `<${unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
    } catch {
      break; // Probably the provider's daily limit: the rest go tomorrow.
    }
    // Never earlier than the start of the sending week (only differs when tests set the date).
    const sentAt = new Date(Math.max(Date.now(), Date.parse(`${week.sendWeek}T00:00:00Z`)));
    await update('subscribers', { id: eq(subscriber.id) }, { last_sent_at: sentAt.toISOString() });
    sent += 1;
  }
  return `sent ${sent} of ${due.length}`;
}
