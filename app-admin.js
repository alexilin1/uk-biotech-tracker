// #/admin: the review queues. The page only shows what /api/admin returns,
// and that function checks the admin role on the server for every request,
// so opening this page without the role shows nothing but a message.

import { api, backendState, onBackendChange } from './backend.js';
import { stateArt } from './illustrations.js';
import { COMPANIES } from './data.js';
import { escapeHtml } from './format.js';
import { setBusy } from './motion.js';

const byId = id => document.getElementById(id);
const companiesBySlug = new Map(COMPANIES.map(company => [company.slug, company]));

export const ADMIN_QUEUES = [
  { key: 'claims', label: 'Company claims' },
  { key: 'updates', label: 'Corrections' },
  { key: 'openings', label: 'Open to interns' },
  { key: 'outcomes', label: 'Outcome reports' },
  { key: 'events', label: 'Events' },
  { key: 'suggestions', label: 'Suggestions' },
  { key: 'audit', label: 'Audit log' },
];

const OUTCOME_LABELS = { no_reply: 'No reply after 2+ weeks', not_now: 'Replied: not now', call: 'Replied: call or interview', internship: 'Got an internship or project' };

let queue = 'claims';
let show = 'open';

const link = url => (url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>` : '');
const day = iso => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fact = (label, value) => (value === '' || value == null ? '' : `<div><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`);

// A correction as a diff: the value on the site now, the proposed value, the source.
export function renderDiff(row) {
  const company = companiesBySlug.get(row.company_slug) || {};
  return `<table class="diff-table"><thead><tr><th scope="col">Field</th><th scope="col">On the site now</th><th scope="col">Proposed</th><th scope="col">Source</th></tr></thead><tbody>
    ${(row.changes || []).map(change => `<tr>
      <th scope="row">${escapeHtml(change.field)}</th>
      <td><del>${escapeHtml(company[change.field] ?? '')}</del></td>
      <td><ins>${escapeHtml(change.to ?? '')}</ins></td>
      <td>${link(change.sourceUrl)}</td>
    </tr>`).join('')}
  </tbody></table>`;
}

function renderRow(row) {
  const company = row.company_slug ? `<a href="#/company/${escapeHtml(row.company_slug)}">${escapeHtml(row.company_name || row.company_slug)}</a>` : '';
  let body = '';
  let actions = [['approve', 'Approve'], ['reject', 'Reject']];
  switch (queue) {
    case 'claims': {
      const match = row.website_domain && (row.work_email_domain === row.website_domain || row.work_email_domain.endsWith(`.${row.website_domain}`));
      body = `<dl class="admin-facts">${fact('Company', company)}${fact('Work email domain', escapeHtml(row.work_email_domain))}${fact('Website domain in data.js', escapeHtml(row.website_domain || 'none confirmed'))}${fact('Domains match', match ? 'Yes' : '<strong>No: manual check needed</strong>')}${fact('Note', escapeHtml(row.review_note || ''))}</dl>`;
      actions = row.status === 'verified' ? [['revoke', 'Revoke']] : [['approve', 'Verify'], ['reject', 'Reject']];
      break;
    }
    case 'updates':
      body = `<p>${company}</p>${renderDiff(row)}${row.applied_ref ? `<p>In pull request: ${link(row.applied_ref)}</p>` : ''}`;
      break;
    case 'openings':
      body = `<dl class="admin-facts">${fact('Company', company)}${fact('Open', row.open ? 'Yes' : 'No')}${fact('Roles', escapeHtml((row.roles || []).join(', ')))}${fact('Timing', escapeHtml(row.timing))}${fact('Paid', row.paid == null ? 'Not said' : row.paid ? 'Yes' : 'No')}${fact('How to apply', escapeHtml(row.how_to_apply))}${fact('Valid until', day(row.valid_until))}${fact('Withdrawn because', escapeHtml(row.withdrawn_reason || ''))}</dl>`;
      actions = row.status === 'live' ? [['withdraw', 'Withdraw']] : [];
      break;
    case 'outcomes':
      body = `<dl class="admin-facts">${fact('Company', company)}${fact('Outcome', escapeHtml(OUTCOME_LABELS[row.outcome] || row.outcome))}${fact('Month', escapeHtml(row.month))}${fact('Contact', escapeHtml(row.contact_method))}${fact('Year', escapeHtml(row.year_bucket))}${fact('Tip', row.tip ? `“${escapeHtml(row.tip)}”` : '')}</dl>`;
      if (row.tip && row.status === 'pending') actions = [['approve', 'Approve report and tip', 'approve'], ['approve', 'Approve report, not tip', 'reject'], ['reject', 'Reject']];
      break;
    case 'events':
      body = `<dl class="admin-facts">${fact('Title', escapeHtml(row.title))}${fact('Organiser', escapeHtml(row.organiser))}${fact('Type', escapeHtml(row.type))}${fact('Dates', escapeHtml([row.start_date, row.end_date].filter(Boolean).join(' to ')))}${fact('Time', escapeHtml(row.time || ''))}${fact('Where', escapeHtml([row.venue, row.city, row.online ? 'Online' : ''].filter(Boolean).join(', ')))}${fact('Cost', escapeHtml(row.cost || ''))}${fact('Registration', link(row.registration_url))}${fact('Source', link(row.source_url))}${fact('Notes', escapeHtml(row.notes || ''))}</dl>`;
      break;
    case 'suggestions':
      body = `<dl class="admin-facts">${fact('Type', escapeHtml(row.type))}${Object.entries(row.payload || {}).map(([key, value]) => fact(key, /^https?:/.test(value) ? link(value) : escapeHtml(value))).join('')}</dl>`;
      break;
  }
  const pending = ['pending', 'live', 'verified'].includes(row.status);
  return `<li class="admin-item panel" data-id="${escapeHtml(row.id)}">
    <p class="admin-meta"><span class="status-pill status-${escapeHtml(row.status)}">${escapeHtml(row.status)}</span> ${day(row.created_at)}</p>
    ${body}
    ${pending && actions.length ? `<div class="admin-actions">
      <label class="visually-hidden" for="note-${escapeHtml(row.id)}">Note</label>
      <input class="input" id="note-${escapeHtml(row.id)}" maxlength="300" placeholder="Note (optional, kept in the audit log)">
      ${actions.map(([decision, label, tip]) => `<button class="button${decision === 'approve' ? ' primary' : ''}" type="button" data-decide="${decision}"${tip ? ` data-tip="${tip}"` : ''}>${escapeHtml(label)}</button>`).join('')}
    </div>` : ''}
  </li>`;
}

function renderAudit(rows) {
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="Audit log, scrolls sideways"><table class="audit-table"><thead><tr><th scope="col">When</th><th scope="col">Action</th><th scope="col">Record</th><th scope="col">Details</th></tr></thead><tbody>
    ${rows.map(row => `<tr><td>${escapeHtml(new Date(row.at).toLocaleString('en-GB'))}</td><td>${escapeHtml(row.action)}</td><td>${escapeHtml([row.target_table, row.target_id].filter(Boolean).join(' '))}</td><td><code>${escapeHtml(JSON.stringify(row.details))}</code></td></tr>`).join('')}
  </tbody></table></div>`;
}

async function renderAdmin() {
  const content = byId('admin-content');
  const s = backendState();
  if (s.status === 'off' || s.status === 'down') {
    content.innerHTML = `<div class="empty-state is-error">${stateArt('offline')}<p class="unavailable">The backend is unavailable right now, so there’s nothing to review.</p></div>`;
    return;
  }
  if (!s.user) {
    content.innerHTML = '<p class="unavailable">Sign in with an admin account (the person icon at the top right) to see the queues.</p>';
    return;
  }
  const [counts, list] = await Promise.all([
    api('admin?queue=counts'),
    api(queue === 'audit' ? 'admin?queue=audit' : `admin?queue=${queue}&show=${show}`),
  ]);
  if (!list.ok) {
    content.innerHTML = `<p class="unavailable">${escapeHtml(list.status === 403 ? 'This account isn’t an admin.' : list.data?.error || 'Unavailable right now.')}</p>`;
    return;
  }
  const tabs = ADMIN_QUEUES.map(({ key, label }) => {
    const count = counts.data?.counts?.[key];
    return `<button type="button" class="admin-tab" data-queue="${key}" aria-pressed="${key === queue}">${escapeHtml(label)}${count ? ` <span class="tab-count">${count}</span>` : ''}</button>`;
  }).join('');
  const rows = list.data.rows || [];
  content.innerHTML = `
    <div class="admin-tabs" role="group" aria-label="Queue">${tabs}</div>
    ${queue === 'audit' ? '' : `<p class="admin-show"><button class="text-button" type="button" data-show="${show === 'open' ? 'all' : 'open'}">${show === 'open' ? 'Show decided ones too' : 'Show only those waiting'}</button></p>`}
    <p class="admin-message" id="admin-message" role="status"></p>
    ${queue === 'audit' ? renderAudit(rows) : rows.length ? `<ol class="admin-list">${rows.map(renderRow).join('')}</ol>` : '<p class="unavailable">Nothing waiting here.</p>'}`;
}

async function onClick(event) {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.queue) {
    queue = button.dataset.queue;
    await renderAdmin();
    return;
  }
  if (button.dataset.show) {
    show = button.dataset.show;
    await renderAdmin();
    return;
  }
  if (button.dataset.decide) {
    const item = button.closest('[data-id]');
    const note = item.querySelector('input')?.value.trim();
    setBusy(button, true);
    const result = await api('admin', {
      method: 'POST',
      body: { queue, id: item.dataset.id, decision: button.dataset.decide, ...(note ? { note } : {}), ...(button.dataset.tip ? { tipDecision: button.dataset.tip } : {}) },
    });
    if (!result.ok) {
      setBusy(button, false);
      byId('admin-message').textContent = result.data?.error || 'That didn’t work. Please try again.';
      return;
    }
    await renderAdmin();
    byId('admin-message').textContent = 'Saved.';
  }
}

let wired = false;
export function showAdmin() {
  if (!wired) {
    wired = true;
    byId('admin-content').addEventListener('click', onClick);
    onBackendChange(() => {
      if (!byId('admin-content').closest('[hidden]')) renderAdmin();
    });
  }
  renderAdmin();
  return 'Admin';
}
