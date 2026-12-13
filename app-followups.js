// "Follow-ups due" at the top of My list (#/tracker): every email marked as
// sent whose next step is today or overdue, with the follow-up drafted in the
// same voice, reply and close buttons, and calendar reminders for the rest.
// outreach-followups.js holds the logic; app.js and app-programmes.js own the
// tracker entries and pass them in (setupFollowUps).

import {
  followUpLists, followUpEmail, linkedinNote, linkedinSearch, matchingEvents, reminderIcs, anglesFor,
  markFollowUpSent, markReplied, markClosed, replyOutcome, addDays, followUpDue,
} from './outreach-followups.js';
import { FOLLOW_UPS, FOLLOW_UP_ANGLES, LENGTH, LINKEDIN_NOTE_MAX, REPLY_OUTCOMES } from './outreach-rules.js';
import { wordCount, composeLinks } from './outreach.js';
import { loadSenderDefaults, savedTo } from './app-outreach.js';
import { escapeHtml, plural } from './format.js';
import { icon } from './icons.js';
import { formatDay, todayIso } from './tracker.js';

const byId = id => document.getElementById(id);

// items(): [{ key, kind, id, name, href, record, target }]. update(item, change):
// change is { outreach, status?, closed? } and the owner saves and redraws.
let source = { items: () => [], update: () => {} };
const edits = new Map(); // drafts edited by hand, until the page reloads
const angles = new Map();
const replying = new Set();
let events = null;
let wired = false;

async function loadEvents() {
  if (events) return events;
  try {
    const response = await fetch('data/events.json');
    events = (await response.json()).events || [];
  } catch {
    events = [];
  }
  return events;
}

const domId = key => key.replace(/[^a-z0-9-]/gi, '-');
const daysAgo = (from, today) => {
  const days = Math.round((Date.parse(today) - Date.parse(from)) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

/* ---------- Drafts ---------- */

function draftFor(item, n) {
  const sender = loadSenderDefaults(item.target);
  const built = followUpEmail({ n, record: item.record, target: item.target, sender, angle: angles.get(item.key) });
  const edited = edits.get(`${item.key}#${n}`);
  return { subject: edited?.subject ?? built.subject, body: edited?.body ?? built.body, built };
}

function meterText(words) {
  const fits = words < LENGTH.followUpMax;
  return { band: fits ? 'green' : 'red', text: `${words} words · ${fits ? 'short enough' : 'too long'} (keep it under ${LENGTH.followUpMax})` };
}

function renderDraft(item, n) {
  const id = domId(item.key);
  const { subject, body } = draftFor(item, n);
  const words = wordCount(body);
  const meter = meterText(words);
  const placeholder = /\[[^\]]*\]/.test(body);
  const links = composeLinks({ to: savedTo(item.target), subject, body });
  const angleChoice = n === 1 && !['bigco'].includes(item.record.variant)
    ? `<fieldset class="choice-row angle-row"><legend>New angle</legend>${anglesFor(item.target).map(key => `<label class="choice-chip"><input type="radio" name="angle-${id}" value="${key}" data-angle="${escapeHtml(item.key)}"${(angles.get(item.key) || anglesFor(item.target)[0]) === key ? ' checked' : ''}><span>${escapeHtml(FOLLOW_UP_ANGLES[key].label)}</span></label>`).join('')}</fieldset>`
    : '';
  return `<div class="follow-up-draft">
      ${angleChoice}
      <label class="builder-small-label" for="fu-subject-${id}">Subject (keeps it in the same thread)</label>
      <input class="input" id="fu-subject-${id}" value="${escapeHtml(subject)}" maxlength="140" data-fu-subject="${escapeHtml(item.key)}" data-n="${n}">
      <label class="builder-small-label" for="fu-body-${id}">Follow-up #${n}</label>
      <textarea class="email-draft follow-up-body" id="fu-body-${id}" rows="8" data-fu-body="${escapeHtml(item.key)}" data-n="${n}" aria-describedby="fu-words-${id}">${escapeHtml(body)}</textarea>
      <p class="word-count follow-up-words" id="fu-words-${id}" data-band="${meter.band}">${escapeHtml(meter.text)}${placeholder ? ' · <strong>replace the [bracketed] part</strong>' : ''}</p>
      <div class="send-row">
        <a class="button primary" href="${escapeHtml(links.gmail)}" target="_blank" rel="noopener" data-fu-send="gmail">${icon('external-link')}Gmail</a>
        <a class="button" href="${escapeHtml(links.outlook)}" target="_blank" rel="noopener" data-fu-send="outlook">${icon('external-link')}Outlook</a>
        <a class="button" href="${escapeHtml(links.mailto)}" data-fu-send="mailto">Email app</a>
        <button class="button" type="button" data-fu-copy="${escapeHtml(item.key)}" data-n="${n}">${icon('copy')}Copy</button>
      </div>
      <p class="fact-note">Best sent as a reply to your first email, so it stays in the same thread. If you open it here, the “Re:” subject keeps most inboxes threading it.</p>
    </div>`;
}

function renderSwitch(item, list) {
  const id = domId(item.key);
  const sender = loadSenderDefaults(item.target);
  const note = edits.get(`${item.key}#linkedin`)?.body ?? linkedinNote({ record: item.record, target: item.target, sender });
  const count = [...note].length;
  const eventList = list.length
    ? `<ul class="follow-up-events">${list.map(event => `<li><a href="${escapeHtml(event.registrationUrl || event.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(event.title)}</a> <span class="muted">${escapeHtml(formatDay(event.startDate))}${event.city ? `, ${escapeHtml(event.city)}` : event.online ? ', online' : ''}</span></li>`).join('')}</ul>`
    : '<p class="muted">Loading events…</p>';
  return `<div class="follow-up-switch">
      <p>Two follow-ups and no reply. Don’t send a third email: try another channel once, then close it.</p>
      <h4>1. A LinkedIn note</h4>
      <label class="visually-hidden" for="li-note-${id}">LinkedIn note to ${escapeHtml(item.record.name || item.name)}</label>
      <textarea class="input linkedin-note" id="li-note-${id}" rows="4" maxlength="${LINKEDIN_NOTE_MAX + 100}" data-li-note="${escapeHtml(item.key)}" aria-describedby="li-count-${id}">${escapeHtml(note)}</textarea>
      <p class="word-count" id="li-count-${id}" data-band="${count <= LINKEDIN_NOTE_MAX ? 'green' : 'red'}">${count}/${LINKEDIN_NOTE_MAX} characters${count > LINKEDIN_NOTE_MAX ? ': too long for a LinkedIn note' : ''}</p>
      <p class="send-row"><button class="button" type="button" data-li-copy="${escapeHtml(item.key)}">${icon('copy')}Copy note</button><a class="button" href="${escapeHtml(linkedinSearch(item.record, item.target))}" target="_blank" rel="noopener">${icon('external-link')}Find them on LinkedIn</a></p>
      <h4>2. Meet them at an event</h4>
      <div data-events-for="${escapeHtml(item.key)}">${eventList}</div>
      <p class="fact-note"><a href="#/events">All events</a> · <a href="#/outreach/channels">Why switch channel</a></p>
    </div>`;
}

function renderReplyChoice(item) {
  const id = domId(item.key);
  return `<fieldset class="reply-choice" id="reply-${id}">
      <legend>What did they say?</legend>
      ${REPLY_OUTCOMES.map((outcome, index) => `<label class="radio-line"><input type="radio" name="reply-${id}" value="${outcome.key}"${index === 0 ? ' checked' : ''}><span>${escapeHtml(outcome.label)}</span></label>`).join('')}
      <p class="send-row"><button class="button primary" type="button" data-reply-save="${escapeHtml(item.key)}">Save and stop follow-ups</button><button class="button" type="button" data-reply-cancel="${escapeHtml(item.key)}">Cancel</button></p>
    </fieldset>`;
}

function renderCard(item, today, eventsList) {
  const { state, record } = item;
  const id = domId(item.key);
  const heading = state.stage === 'switch'
    ? 'Try another channel'
    : `Follow-up #${state.n} of ${FOLLOW_UPS.max}`;
  const when = state.stage === 'switch' ? '' : ` · due ${escapeHtml(formatDay(state.dueOn))} (${daysAgo(state.dueOn, today)})`;
  const sentTo = record.name || record.role || 'them';
  return `<li class="follow-up-card" data-follow-up="${escapeHtml(item.key)}" aria-labelledby="fu-title-${id}">
      <div class="follow-up-head">
        <h3 class="follow-up-name" id="fu-title-${id}"><a href="${escapeHtml(item.href)}">${escapeHtml(item.name)}</a>: ${heading}</h3>
        <p class="follow-up-meta">You wrote to ${escapeHtml(sentTo)} on ${escapeHtml(formatDay(record.sentOn))}, “${escapeHtml(record.subject)}”${when}</p>
      </div>
      ${replying.has(item.key) ? renderReplyChoice(item) : `
      ${state.stage === 'switch' ? renderSwitch(item, eventsList(item)) : renderDraft(item, state.n)}
      <div class="follow-up-actions">
        ${state.stage === 'due' ? `<button class="button primary" type="button" data-fu-sent="${escapeHtml(item.key)}">${icon('check')}I’ve sent follow-up #${state.n}</button>` : ''}
        <button class="button" type="button" data-fu-replied="${escapeHtml(item.key)}">They replied</button>
        <button class="button" type="button" data-fu-close="${escapeHtml(item.key)}">${state.stage === 'switch' ? 'Closed: no reply' : 'Close: no reply'}</button>
      </div>`}
    </li>`;
}

/* ---------- Rendering ---------- */

let lastItems = [];

export function renderFollowUps() {
  const slot = byId('follow-ups');
  if (!slot) return;
  const today = todayIso();
  lastItems = source.items().filter(item => item.record);
  const { due, upcoming } = followUpLists(lastItems, today);
  if (!due.length && !upcoming.length) {
    slot.innerHTML = '';
    slot.hidden = true;
    return;
  }
  slot.hidden = false;
  const eventsList = item => (events ? matchingEvents(events, item.target, today) : []);
  const next = upcoming[0];
  const intro = due.length
    ? `<p class="muted">Follow up in the same thread: once after a week with a new angle, once more two weeks later to close the loop, then stop. Replies stop the sequence.</p>`
    : `<p class="muted">Nothing due today. Next: ${escapeHtml(next.name)}, ${next.state.n ? `follow-up #${next.state.n}` : 'another channel'} on ${escapeHtml(formatDay(next.state.dueOn))}.</p>`;
  const pending = lastItems.filter(item => !item.record.repliedOn && !item.record.closedOn);
  slot.innerHTML = `<section class="panel follow-ups" aria-labelledby="follow-ups-title">
      <div class="follow-ups-head">
        <h2 class="section-title" id="follow-ups-title">Follow-ups due <span class="tab-count">${due.length}</span></h2>
        <div class="follow-ups-tools">
          <button class="button" type="button" id="follow-ups-ics"${pending.length ? '' : ' disabled'}>${icon('calendar')}Add reminders to calendar</button>
          <a class="text-button" href="#/outreach/follow-ups">How to follow up</a>
        </div>
      </div>
      ${intro}
      ${due.length ? `<ol class="follow-up-list">${due.map(item => renderCard(item, today, eventsList)).join('')}</ol>` : ''}
      ${upcoming.length ? `<details class="follow-ups-upcoming"><summary>Coming up (${upcoming.length})</summary>
        <ul>${upcoming.map(item => `<li><a href="${escapeHtml(item.href)}">${escapeHtml(item.name)}</a>: ${item.state.n ? `follow-up #${item.state.n}` : 'try another channel'} on ${escapeHtml(formatDay(item.state.dueOn))}</li>`).join('')}</ul>
      </details>` : ''}
    </section>`;
  if (!events && due.some(item => item.state.stage === 'switch')) loadEvents().then(() => renderEventSlots(today));
}

function renderEventSlots(today) {
  document.querySelectorAll('[data-events-for]').forEach(holder => {
    const item = lastItems.find(entry => entry.key === holder.dataset.eventsFor);
    if (!item) return;
    const list = matchingEvents(events, item.target, today);
    holder.innerHTML = list.length
      ? `<ul class="follow-up-events">${list.map(event => `<li><a href="${escapeHtml(event.registrationUrl || event.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(event.title)}</a> <span class="muted">${escapeHtml(formatDay(event.startDate))}${event.city ? `, ${escapeHtml(event.city)}` : event.online ? ', online' : ''}</span></li>`).join('')}</ul>`
      : '<p class="muted">No upcoming events in our list right now.</p>';
  });
}

/* ---------- Behaviour ---------- */

const message = html => {
  const box = byId('tracker-message');
  if (box) box.innerHTML = html;
};
const itemFor = key => lastItems.find(item => item.key === key);
const focusAfter = selector => requestAnimationFrame(() => (document.querySelector(selector) || byId('follow-ups-title'))?.focus());

function refreshDraftUi(key, n) {
  const item = itemFor(key);
  if (!item) return;
  const id = domId(key);
  const subject = byId(`fu-subject-${id}`).value;
  const body = byId(`fu-body-${id}`).value;
  const words = wordCount(body);
  const meter = meterText(words);
  const box = byId(`fu-words-${id}`);
  box.dataset.band = meter.band;
  box.innerHTML = `${escapeHtml(meter.text)}${/\[[^\]]*\]/.test(body) ? ' · <strong>replace the [bracketed] part</strong>' : ''}`;
  const links = composeLinks({ to: savedTo(item.target), subject, body });
  const card = box.closest('.follow-up-card');
  card.querySelector('[data-fu-send="gmail"]').href = links.gmail;
  card.querySelector('[data-fu-send="outlook"]').href = links.outlook;
  card.querySelector('[data-fu-send="mailto"]').href = links.mailto;
  edits.set(`${key}#${n}`, { subject, body });
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    message(escapeHtml(done));
  } catch {
    message('Select the text and copy it.');
  }
}

function reportLink(item, outcome) {
  if (item.kind !== 'company') return '';
  return ` <a href="#/company/${encodeURIComponent(item.id)}?report=${outcome}">Report what happened</a> (anonymous) to help other students.`;
}

function onClick(event) {
  const button = event.target.closest('button');
  if (!button) return;
  const { dataset } = button;
  if (button.id === 'follow-ups-ics') {
    const items = lastItems.filter(item => !item.record.repliedOn && !item.record.closedOn);
    const link = `${location.origin}${location.pathname}#/tracker`;
    const { text, count } = reminderIcs(items, { link });
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const anchor = Object.assign(document.createElement('a'), { href: url, download: `outreach-follow-ups-${todayIso()}.ics` });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    message(`Downloaded ${plural(count, 'reminder', 'reminders')}. Open the file to add them to your calendar.`);
    return;
  }
  const key = dataset.fuSent || dataset.fuReplied || dataset.fuClose || dataset.replySave || dataset.replyCancel || dataset.fuCopy || dataset.liCopy;
  const item = key && itemFor(key);
  if (!item) return;
  const today = todayIso();
  if (dataset.fuSent) {
    const n = item.record.followUps.length + 1;
    const record = markFollowUpSent(item.record, today);
    source.update(item, { outreach: record });
    const after = n < FOLLOW_UPS.max ? `Follow-up #${n + 1} is due ${formatDay(followUpDue(record, n + 1))}.` : `If there’s still no reply by ${formatDay(addDays(today, FOLLOW_UPS.switchAfterDays))}, we’ll suggest LinkedIn or an event.`;
    message(`${escapeHtml(item.name)}: follow-up #${n} marked as sent. ${escapeHtml(after)}`);
    focusAfter('#follow-ups-title');
  } else if (dataset.fuReplied) {
    replying.add(key);
    renderFollowUps();
    focusAfter(`#reply-${domId(key)} input`);
  } else if (dataset.replyCancel) {
    replying.delete(key);
    renderFollowUps();
    focusAfter(`[data-fu-replied="${CSS.escape(key)}"]`);
  } else if (dataset.replySave) {
    const chosen = document.querySelector(`input[name="reply-${domId(key)}"]:checked`)?.value;
    const outcome = replyOutcome(chosen) || REPLY_OUTCOMES[0];
    replying.delete(key);
    source.update(item, { outreach: markReplied(item.record, today, outcome.key), status: outcome.status });
    const replyHref = `${item.href}?variant=reply`;
    message(`${escapeHtml(item.name)}: follow-ups stopped. <a href="${escapeHtml(replyHref)}">Draft your reply</a> (thank them, share your CV and when you’re free).${outcome.report ? reportLink(item, outcome.report) : ''}`);
    focusAfter('#tracker-message a');
  } else if (dataset.fuClose) {
    source.update(item, { outreach: markClosed(item.record, today), status: 'no', closed: true });
    message(`${escapeHtml(item.name)}: closed, no reply. It happens to most cold emails, so don’t take it personally.${reportLink(item, 'no_reply')}`);
    focusAfter('#tracker-message a');
  } else if (dataset.fuCopy) {
    const id = domId(key);
    copy(`Subject: ${byId(`fu-subject-${id}`).value}\n\n${byId(`fu-body-${id}`).value}`, 'Copied the follow-up. Paste it as a reply to your first email.');
  } else if (dataset.liCopy) {
    copy(byId(`li-note-${domId(key)}`).value, 'Copied the note. On LinkedIn, choose Connect, then “Add a note”.');
  }
}

function onInput(event) {
  const element = event.target;
  if (element.dataset.fuSubject || element.dataset.fuBody) {
    refreshDraftUi(element.dataset.fuSubject || element.dataset.fuBody, Number(element.dataset.n));
  } else if (element.dataset.liNote) {
    const key = element.dataset.liNote;
    const count = [...element.value].length;
    const box = byId(`li-count-${domId(key)}`);
    box.dataset.band = count <= LINKEDIN_NOTE_MAX ? 'green' : 'red';
    box.textContent = `${count}/${LINKEDIN_NOTE_MAX} characters${count > LINKEDIN_NOTE_MAX ? ': too long for a LinkedIn note' : ''}`;
    edits.set(`${key}#linkedin`, { body: element.value });
  }
}

function onChange(event) {
  const element = event.target;
  if (!element.dataset.angle) return;
  const key = element.dataset.angle;
  angles.set(key, element.value);
  edits.delete(`${key}#1`);
  renderFollowUps();
  document.querySelector(`input[name="angle-${domId(key)}"][value="${element.value}"]`)?.focus();
}

export function setupFollowUps({ items, update }) {
  source = { items, update };
  if (wired) return;
  wired = true;
  document.addEventListener('click', event => { if (event.target.closest('#follow-ups')) onClick(event); });
  document.addEventListener('input', event => { if (event.target.closest('#follow-ups')) onInput(event); });
  document.addEventListener('change', event => { if (event.target.closest('#follow-ups')) onChange(event); });
}
