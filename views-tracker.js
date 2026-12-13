// "My list": the outreach tracker for shortlisted companies.

import { escapeHtml, plural } from './format.js';
import { icon } from './icons.js';
import { art, stateArt } from './illustrations.js';
import { STATUSES, blankEntry, formatDay, needsFollowUp, trackerOrder } from './tracker.js';
import { canReport, needsReportNudge } from './outcomes-model.js';
import { outreachState } from './outreach-followups.js';
import { todayIso } from './tracker.js';
import { companyHref, renderFieldChip, renderMonogram, renderFollowUpBadge, renderStarButton, renderStatusSelect } from './ui.js';

export function changedLabel(entry) {
  return entry.changed ? `Status set ${formatDay(entry.changed)}` : 'Status not changed yet';
}

function renderSummary(companies, tracker, now) {
  const counts = Object.fromEntries(STATUSES.map(status => [status.key, 0]));
  let followUps = 0;
  for (const company of companies) {
    const entry = tracker[company.slug] || blankEntry();
    counts[entry.status] += 1;
    if (needsFollowUp(entry, now)) followUps += 1;
  }
  const items = STATUSES.map(status =>
    `<li class="status-${status.key}"><span class="summary-count">${counts[status.key]}</span>${status.label}</li>`).join('');
  const followUp = followUps
    ? `<li class="summary-follow-up">${icon('bell-ring')}<span class="summary-count">${followUps}</span>to follow up</li>`
    : '';
  return `<ul class="tracker-summary" aria-label="Your outreach so far">${items}${followUp}</ul>`;
}

// The Outreach coach's line: what was sent and what's next.
export function renderOutreachLine(record, now = new Date()) {
  if (!record) return '';
  const state = outreachState(record, todayIso(now));
  const to = record.name || record.role || '';
  const sent = `Emailed${to ? ` ${escapeHtml(to)}` : ''} ${escapeHtml(formatDay(record.sentOn))}`;
  const next = {
    waiting: state.n ? `follow-up #${state.n} due ${escapeHtml(formatDay(state.dueOn))}` : `try another channel from ${escapeHtml(formatDay(state.dueOn))}`,
    due: `<strong>follow-up #${state.n} due now</strong>`,
    switch: '<strong>time to try another channel</strong>',
    replied: `they replied ${escapeHtml(formatDay(record.repliedOn))}`,
    closed: `closed, no reply, ${escapeHtml(formatDay(record.closedOn))}`,
  }[state.stage];
  return `<p class="tracker-outreach">${icon('mail')}<span>${sent} · ${next}</span></p>`;
}

export function renderTrackerRow(company, entry, now) {
  const id = `note-${company.slug}`;
  return `<li class="tracker-row field-${company.field}" data-tracker-row="${company.slug}">
    <div class="tracker-company">
      ${renderMonogram(company)}
      <div>
        <h2 class="tracker-name"><a href="${companyHref(company)}">${escapeHtml(company.name)}</a></h2>
        <p class="tracker-meta">${renderFieldChip(company.field)}<span>${company.estimate.internChance}% internship chance</span></p>
      </div>
    </div>
    <div class="tracker-status">
      <div class="tracker-status-line">${renderStatusSelect(company, entry)}${entry.status === 'offer' ? art('state-offer', { className: 'offer-art' }) : ''}</div>
      <p class="tracker-changed"><span data-changed>${changedLabel(entry)}</span>${entry.outreach ? '' : renderFollowUpBadge(entry, now)}</p>
      ${renderOutreachLine(entry.outreach, now)}
      ${needsReportNudge(entry, now)
        ? `<p class="report-nudge">${icon('info')}<span>No reply after 2 weeks? <a href="#/company/${escapeHtml(company.slug)}?report=1">Report it</a> to help other students (anonymous).</span></p>`
        : canReport(entry) ? `<p class="tracker-report"><a href="#/company/${escapeHtml(company.slug)}?report=1">Report what happened</a></p>` : ''}
    </div>
    <div class="tracker-note">
      <label class="visually-hidden" for="${id}">Note on ${escapeHtml(company.name)}</label>
      <textarea class="input note-input" id="${id}" data-note="${company.slug}" rows="2" maxlength="2000" placeholder="Note: who you wrote to, what they said…">${escapeHtml(entry.note)}</textarea>
    </div>
    <div class="tracker-star">${renderStarButton(company, true)}</div>
  </li>`;
}

function renderEmpty() {
  return `<div class="empty-state">
    ${stateArt('empty')}
    <h2>Your list is empty</h2>
    <p>Star companies in the list to track each one here, from first email to offer.</p>
    <a class="button primary" href="#/">${icon('arrow-left')}Browse companies</a>
  </div>`;
}

export function renderTrackerView(companies, tracker, now = new Date()) {
  const count = `<p class="tracker-count" id="tracker-count">${plural(companies.length, 'company', 'companies')} on your list</p>`;
  if (!companies.length) return count + renderEmpty();
  const rows = trackerOrder(companies, tracker, now)
    .map(company => renderTrackerRow(company, tracker[company.slug] || blankEntry(), now)).join('');
  return `${count}${renderSummary(companies, tracker, now)}<ol class="tracker-rows">${rows}</ol>`;
}
