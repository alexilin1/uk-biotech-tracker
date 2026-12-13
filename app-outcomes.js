// Outcome reports on company pages (#/company/<slug>, "?report=1" opens the
// form) and predicted-vs-reported on the Method page. Reports need sign-in,
// are anonymous and reviewed, and the author can delete them. Summaries come
// from /api/live (only companies with 3+ approved reports); with the backend
// off the section says it's unavailable and nothing else changes.

import { api, loadConfig, loadLive, backendState, onBackendChange } from './backend.js';
import { reportExtras } from './outreach-stats.js';
import { VARIANTS } from './outreach-rules.js';
import { OUTCOMES, OUTCOME_LABELS, CONTACT_METHODS, YEAR_BUCKETS, SUMMARY_MIN_REPORTS, CALIBRATION_MIN_REPORTS, OUTREACH_RESULTS_MIN, reportMonths, monthLabel, summaryParts } from './outcomes-model.js';
import { escapeHtml, plural } from './format.js';
import { setBusy, shake, toast } from './motion.js';

const byId = id => document.getElementById(id);
const IDS = { outcome: 'report-outcome', month: 'report-month', contactMethod: 'report-contact', yearBucket: 'report-year', tip: 'report-tip' };
const STATUS_TEXT = { pending: 'Waiting for review', approved: 'Approved', rejected: 'Not published' };

let slug = null;
let wired = false;
let mine = null; // this student's reports for the company on screen
let prefill = ''; // an outcome to pick in the form (from "Closed: no reply" in My list)
let sentRecord = null; // the Outreach coach's record for this company, if any

function renderSummary(summary) {
  const parts = summaryParts(summary);
  if (!parts) return `<p class="muted">Fewer than ${SUMMARY_MIN_REPORTS} reports so far. We show a summary once ${SUMMARY_MIN_REPORTS} have been checked, so no one report can be picked out.</p>`;
  const range = summary.first_month === summary.last_month ? monthLabel(summary.first_month) : `${monthLabel(summary.first_month)}–${monthLabel(summary.last_month)}`;
  return `<p class="muted">${plural(summary.reports, 'report', 'reports')} from students, ${escapeHtml(range)}. Anonymous and checked before they count.</p>
    <dl class="outcome-bars">${parts.map(part => `<div class="outcome-bar">
      <dt>${escapeHtml(part.label)}</dt>
      <dd><span class="outcome-track" aria-hidden="true"><span class="outcome-fill is-${part.key}" style="width:${part.share}%"></span></span><span>${part.count} <span class="muted">(${part.share}%)</span></span></dd>
    </div>`).join('')}</dl>
    ${summary.tips?.length ? `<h3>Tips from students</h3><ul class="outcome-tips">${summary.tips.slice(0, 5).map(tip => `<li>“${escapeHtml(tip)}”</li>`).join('')}</ul>` : ''}`;
}

const options = (list, chosen = '') => list.map(item => `<option value="${escapeHtml(item.key)}"${item.key === chosen ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('');

// Opt-in: add how the email was written. Unticked by default.
function renderShareOutreach() {
  const extras = reportExtras(sentRecord);
  if (!extras) return '';
  const what = `the situation (${VARIANTS[extras.variant]?.label || extras.variant})${extras.wordCount ? `, the word count (${extras.wordCount})` : ''} and how many follow-ups you sent (${extras.followUp})`;
  return `<label class="check-line wide"><input type="checkbox" id="report-share-outreach">
      <span>Also share how I wrote it: ${escapeHtml(what)}. Optional and anonymous. Shown only as totals on the outreach guide once ${OUTREACH_RESULTS_MIN} students have shared, never per person.</span></label>`;
}

function renderForm(chosen = '') {
  return `<form id="report-form" class="report-form" novalidate>
    <div class="form-grid">
      <label class="wide">What happened?<select class="input" id="report-outcome" required><option value="">Choose…</option>${options(OUTCOMES, chosen)}</select></label>
      <label>When you made contact<select class="input" id="report-month" required>${reportMonths().map(month => `<option value="${month}">${escapeHtml(monthLabel(month))}</option>`).join('')}</select></label>
      <label>How<select class="input" id="report-contact" required>${options(CONTACT_METHODS, 'email')}</select></label>
      <label>Your year<select class="input" id="report-year" required><option value="">Choose…</option>${options(YEAR_BUCKETS)}</select></label>
      <label class="wide">A tip for other students (optional)<input class="input" id="report-tip" maxlength="140" placeholder="e.g. They liked a specific question about their assay"></label>
    </div>
    ${renderShareOutreach()}
    <p class="digest-small">Shown only as anonymous counts once this company has ${SUMMARY_MIN_REPORTS} checked reports. Tips are checked before they appear. No names, emails or links, please.</p>
    <div class="form-actions"><button class="button primary" type="submit">Send report</button><p class="form-message" id="report-status" role="status" aria-live="polite"></p></div>
  </form>`;
}

function renderMine() {
  if (!mine?.length) return '';
  return `<h3>Your reports for this company</h3>
    <ul class="my-reports">${mine.map(row => `<li><span>${escapeHtml(OUTCOME_LABELS[row.outcome] || row.outcome)} · ${escapeHtml(monthLabel(row.month))} · <span class="muted">${escapeHtml(STATUS_TEXT[row.status] || row.status)}</span></span>
      <button class="text-button" type="button" data-delete-report="${escapeHtml(row.id)}" aria-label="Delete your report from ${escapeHtml(monthLabel(row.month))}">Delete</button></li>`).join('')}</ul>`;
}

async function renderReportBody() {
  const body = byId('report-body');
  if (!body) return;
  const config = await loadConfig();
  const state = backendState();
  if (!config.configured || state.status === 'down' || state.status === 'off') {
    body.innerHTML = '<p class="unavailable">Reporting is unavailable right now. Please try again later.</p>';
    return;
  }
  if (state.status === 'loading') {
    body.innerHTML = '<p class="empty-state" data-loading>Loading…</p>';
    return;
  }
  if (!state.user) {
    body.innerHTML = `<p>Sign in to report what happened. Reports are anonymous: we never show who sent them.</p>
      <p><button class="button" type="button" data-report-sign-in>Sign in</button></p>`;
    return;
  }
  if (!mine) {
    const result = await api(`reports?company=${encodeURIComponent(slug)}`);
    mine = result.ok ? result.data.reports : [];
  }
  if (byId('report-body')) byId('report-body').innerHTML = renderForm(prefill) + renderMine();
}

async function onSubmit(event) {
  if (event.target.id !== 'report-form') return;
  event.preventDefault();
  const status = byId('report-status');
  const body = { companySlug: slug };
  for (const [field, id] of Object.entries(IDS)) {
    const value = byId(id).value.trim();
    byId(id).removeAttribute('aria-invalid');
    if (value) body[field] = value;
  }
  const missing = ['outcome', 'yearBucket'].filter(field => !body[field]);
  if (missing.length) {
    for (const field of missing) byId(IDS[field]).setAttribute('aria-invalid', 'true');
    status.textContent = 'Choose what happened and your year.';
    byId(IDS[missing[0]]).focus();
    shake(byId(IDS[missing[0]]));
    return;
  }
  const extras = reportExtras(sentRecord);
  if (extras && byId('report-share-outreach')?.checked) {
    body.variant = extras.variant;
    if (extras.wordCount) body.wordCount = extras.wordCount;
    body.followUp = extras.followUp;
  }
  // Optimistic: say thanks at once and lock the form; if the send fails,
  // unlock it with the answers still in place and say why.
  const form = event.target;
  const submit = form.querySelector('[type="submit"]');
  form.classList.add('is-pending');
  form.querySelectorAll('input, select, textarea, button').forEach(control => { control.disabled = true; });
  status.textContent = 'Sent. Thanks.';
  const result = await api('reports', { method: 'POST', body });
  if (!result.ok) {
    form.classList.remove('is-pending');
    form.querySelectorAll('input, select, textarea, button').forEach(control => { control.disabled = false; });
    for (const field of Object.keys(result.data?.fields || {})) byId(IDS[field])?.setAttribute('aria-invalid', 'true');
    status.textContent = `Not sent: ${result.status === 0 || result.status >= 500 ? 'reporting is unavailable right now. Your answers are still here; please try again later.'
      : result.data?.fields ? Object.values(result.data.fields).join(' ') : result.data?.error || 'that didn’t go through. Your answers are still here.'}`;
    shake(submit);
    toast('Report not sent', { kind: 'error' });
    return;
  }
  toast('Report sent');
  mine = null;
  await renderReportBody();
  byId('report-status').textContent = 'Thanks. It’s anonymous and will count once it’s been checked. You can delete it below.';
}

async function onClick(event) {
  if (event.target.closest('[data-report-sign-in]')) {
    byId('account-button').click();
    return;
  }
  const button = event.target.closest('[data-delete-report]');
  if (!button) return;
  setBusy(button, true);
  const result = await api('reports', { method: 'DELETE', body: { id: button.dataset.deleteReport } });
  if (!result.ok) {
    setBusy(button, false);
    return;
  }
  mine = null;
  await renderReportBody();
  byId('report-status').textContent = 'Deleted.';
}

export async function showCompanyOutcomes(companySlug, { open = false, outcome = '', outreach = null } = {}) {
  const slot = byId('company-outcomes');
  if (!slot) return;
  slug = companySlug;
  prefill = OUTCOMES.some(item => item.key === outcome) ? outcome : '';
  sentRecord = outreach;
  mine = null;
  if (!wired) {
    wired = true;
    // The slot is redrawn with the page, so listen on the document.
    document.addEventListener('submit', onSubmit);
    document.addEventListener('click', event => {
      if (event.target.closest('#company-outcomes')) onClick(event);
    });
    let last = '';
    onBackendChange(state => {
      const key = `${state.status}:${state.user?.id || ''}`;
      if (key === last) return;
      last = key;
      mine = null;
      if (byId('report-body')) renderReportBody();
    });
  }
  slot.innerHTML = `<section class="panel outcomes-panel" aria-labelledby="outcomes-title">
    <h2 class="section-title" id="outcomes-title">What students report</h2>
    <div id="outcome-summary"><p class="muted" data-loading>Loading…</p></div>
    <details class="report-details" id="report-details"${open ? ' open' : ''}>
      <summary>Report what happened</summary>
      <div id="report-body"></div>
    </details>
  </section>`;
  const details = byId('report-details');
  details.addEventListener('toggle', () => { if (details.open) renderReportBody(); });
  if (open) {
    renderReportBody();
    details.scrollIntoView({ block: 'start' });
    details.querySelector('summary').focus({ preventScroll: true });
  }
  const live = await loadLive();
  if (slug !== companySlug || !byId('outcome-summary')) return;
  byId('outcome-summary').innerHTML = live
    ? renderSummary((live.outcomes || []).find(row => row.company_slug === companySlug))
    : '<p class="muted">Reports from students are unavailable right now.</p>';
}

/* ---------- Method page: predicted vs reported ---------- */

export async function showCalibration() {
  const slot = byId('method-calibration-content');
  if (!slot) return;
  const live = await loadLive();
  if (!live) {
    slot.innerHTML = '<p class="muted">Unavailable right now: this needs the reports database.</p>';
    return;
  }
  const calibration = live.calibration;
  if (!calibration) {
    const count = live.stats?.approved_reports || 0;
    slot.innerHTML = `<p>We’ll show this once there are ${CALIBRATION_MIN_REPORTS} checked reports. So far: ${count}.</p>`;
    return;
  }
  slot.innerHTML = `<p>From ${calibration.total} checked reports. “Reported” is the share that led to a call, interview, internship or project; “any reply” includes “not now”. Bands with fewer than ${SUMMARY_MIN_REPORTS} reports aren’t shown, so no single company can be picked out.</p>
    <div class="table-scroll" tabindex="0" role="region" aria-label="Estimates against reports, scrolls sideways"><table class="calibration-table">
      <thead><tr><th scope="col">Our estimate</th><th scope="col">Reports</th><th scope="col">Average estimate</th><th scope="col">Reported</th><th scope="col">Any reply</th></tr></thead>
      <tbody>${calibration.bands.map(band => `<tr><th scope="row">${escapeHtml(band.band)}</th><td>${escapeHtml(String(band.reports))}</td><td>${band.predicted == null ? '–' : `${band.predicted}%`}</td><td>${band.reported == null ? '–' : `${band.reported}%`}</td><td>${band.replied == null ? '–' : `${band.replied}%`}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="muted">Students who report are a self-selected group, so treat this as a rough check, not proof.</p>`;
}
