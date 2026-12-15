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
  { key: 'discovered', label: 'Discovered' },
  { key: 'agents', label: 'Agents' },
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
    case 'discovered': {
      const where = (row.locations || []).join('; ');
      const dates = [row.opens_date && `opens ${row.opens_date}`, row.closes_date && `closes ${row.closes_date}`].filter(Boolean).join(', ');
      const reasons = (row.confidence_reasons || []).map(reason => `<li>${escapeHtml(reason)}</li>`).join('');
      body = `<dl class="admin-facts">${fact('Role', escapeHtml(row.title))}${fact('Employer', company || escapeHtml(row.employer))}${fact('Type', escapeHtml([row.type, row.function].filter(Boolean).join(' · ')))}${fact('Where', escapeHtml(where))}${fact('Dates', escapeHtml(dates))}${fact('Start', escapeHtml([row.start_date, row.duration].filter(Boolean).join(', ')))}${fact('Pay', escapeHtml(row.pay || ''))}${fact('Eligibility', escapeHtml(row.eligibility_summary || ''))}${fact('Found by', escapeHtml(row.source))}${fact('On the employer’s site', row.employer_confirmed ? 'Yes' : '<strong>No: check by hand</strong>')}${fact('Employer link', link(row.apply_url))}${fact('Source', row.source_url !== row.apply_url ? link(row.source_url) : '')}${fact('Original post (opens in a new tab; never fetched by the agents)', link(row.submitted_url))}${fact('Confidence', `${escapeHtml(row.confidence ?? '')}${reasons ? `<ul class="admin-reasons">${reasons}</ul>` : ''}`)}${fact('Merged into', row.programme_id ? `<a href="#/programmes/${escapeHtml(row.programme_id)}">${escapeHtml(row.programme_id)}</a>` : '')}${fact('Note', escapeHtml(row.review_note || ''))}${fact('Last checked', day(row.last_checked))}</dl>`;
      actions = row.status === 'queued' || row.status === 'new' ? [['approve', 'Publish'], ['merge', 'Merge into programme'], ['reject', 'Reject']] : ['auto_published', 'approved'].includes(row.status) ? [['expire', 'Take down']] : [];
      break;
    }
    case 'suggestions':
      body = `<dl class="admin-facts">${fact('Type', escapeHtml(row.type))}${Object.entries(row.payload || {}).map(([key, value]) => fact(key, /^https?:/.test(value) ? link(value) : escapeHtml(value))).join('')}</dl>`;
      break;
  }
  const pending = (queue === 'discovered' ? ['queued', 'new', 'auto_published', 'approved'] : ['pending', 'live', 'verified']).includes(row.status);
  const merge = queue === 'discovered' && actions.some(([decision]) => decision === 'merge')
    ? `<label class="visually-hidden" for="merge-${escapeHtml(row.id)}">Programme to merge into</label>
      <select class="input" id="merge-${escapeHtml(row.id)}" data-merge><option value="">Programme to merge into…</option>${(row.programmes || []).map(programme => `<option value="${escapeHtml(programme.id)}">${escapeHtml([programme.name, programme.cycle].filter(Boolean).join(' · '))}</option>`).join('')}</select>`
    : '';
  return `<li class="admin-item panel" data-id="${escapeHtml(row.id)}">
    <p class="admin-meta"><span class="status-pill status-${escapeHtml(row.status)}">${escapeHtml(row.status.replace('_', ' '))}</span> ${day(row.created_at || row.first_seen)}</p>
    ${body}
    ${pending && actions.length ? `<div class="admin-actions">
      <label class="visually-hidden" for="note-${escapeHtml(row.id)}">Note</label>
      <input class="input" id="note-${escapeHtml(row.id)}" maxlength="300" placeholder="Note (optional, kept in the audit log)">
      ${merge}
      ${actions.map(([decision, label, tip]) => `<button class="button${decision === 'approve' ? ' primary' : ''}" type="button" data-decide="${decision}"${tip ? ` data-tip="${tip}"` : ''}>${escapeHtml(label)}</button>`).join('')}
    </div>` : ''}
  </li>`;
}

function renderAudit(rows) {
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="Audit log, scrolls sideways"><table class="audit-table"><thead><tr><th scope="col">When</th><th scope="col">Action</th><th scope="col">Record</th><th scope="col">Details</th></tr></thead><tbody>
    ${rows.map(row => `<tr><td>${escapeHtml(new Date(row.at).toLocaleString('en-GB'))}</td><td>${escapeHtml(row.action)}</td><td>${escapeHtml([row.target_table, row.target_id].filter(Boolean).join(' '))}</td><td><code>${escapeHtml(JSON.stringify(row.details))}</code></td></tr>`).join('')}
  </tbody></table></div>`;
}

const number = value => escapeHtml(String(value ?? 0));

// The agents at a glance: kill switch, each source's health, the runs, and
// the careers pages to check by hand.
export function renderAgents(data) {
  const sources = Object.entries(data.sources || {}).sort(([a], [b]) => a.localeCompare(b));
  const days = [...new Set(sources.flatMap(([, s]) => Object.keys(s.days || {})))].sort().slice(-7);
  const health = sources.length ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Source health, scrolls sideways"><table class="audit-table"><thead><tr><th scope="col">Source</th><th scope="col">Requests (14 days)</th><th scope="col">Errors</th>${days.map(d => `<th scope="col">${escapeHtml(d.slice(5))}</th>`).join('')}</tr></thead><tbody>
    ${sources.map(([name, s]) => {
      const rate = s.requests ? s.errors / s.requests : 0;
      return `<tr><th scope="row">${escapeHtml(name)}</th><td>${number(s.requests)}</td><td>${number(s.errors)}${rate > 0.2 ? ' <strong>(over 20%)</strong>' : ''}</td>${days.map(d => {
        const v = s.days?.[d];
        return `<td>${v ? `${number(v.requests - v.errors)}/${number(v.requests)}` : '–'}</td>`;
      }).join('')}</tr>`;
    }).join('')}
  </tbody></table></div><p class="admin-note">Each day: requests that worked / requests made.</p>` : '<p class="unavailable">No runs recorded yet.</p>';
  const runs = (data.runs || []).slice(0, 60);
  const history = runs.length ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Run history, scrolls sideways"><table class="audit-table"><thead><tr><th scope="col">Started</th><th scope="col">Agent</th><th scope="col">Seen</th><th scope="col">New</th><th scope="col">Updated</th><th scope="col">Expired</th><th scope="col">Errors</th><th scope="col">Notes</th></tr></thead><tbody>
    ${runs.map(run => `<tr><td>${escapeHtml(new Date(run.started_at).toLocaleString('en-GB'))}</td><td>${escapeHtml(run.agent)}</td><td>${number(run.items_seen)}</td><td>${number(run.items_new)}</td><td>${number(run.items_updated)}</td><td>${number(run.items_expired)}</td><td>${number(run.errors)}</td><td>${escapeHtml(run.notes || '')}</td></tr>`).join('')}
  </tbody></table></div>` : '';
  const byHand = (data.checkByHand || []).length
    ? `<ul class="admin-byhand">${data.checkByHand.map(item => `<li>${escapeHtml(item.name || item.slug || '')}: ${escapeHtml(item.reason || '')} ${link(item.url)}</li>`).join('')}</ul>`
    : '<p class="unavailable">Nothing to check by hand.</p>';
  return `<section class="admin-agents">
    <h2>Publishing</h2>
    <p>${data.publishingEnabled ? 'On: high-confidence postings found on employers’ own sites go live without review.' : '<strong>Off</strong>: everything the agents find waits in Discovered.'}</p>
    <p><button class="button${data.publishingEnabled ? '' : ' primary'}" type="button" data-publishing="${data.publishingEnabled ? 'off' : 'on'}">${data.publishingEnabled ? 'Turn automatic publishing off' : 'Turn automatic publishing on'}</button></p>
    <h2>Sources</h2>${health}
    <h2>Runs</h2>${history}
    <h2>Check by hand${data.checkByHandAt ? ` <small>(${day(data.checkByHandAt)})</small>` : ''}</h2>
    <p class="admin-note">Careers pages the agents couldn’t read: robots.txt blocks them, they need JavaScript, or they refused the request. Look at them yourself now and then.</p>
    ${byHand}
  </section>`;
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
    api(['audit', 'agents'].includes(queue) ? `admin?queue=${queue}` : `admin?queue=${queue}&show=${show}`),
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
  const plain = ['audit', 'agents'].includes(queue);
  const body = queue === 'agents' ? renderAgents(list.data) : queue === 'audit' ? renderAudit(rows) : rows.length ? `<ol class="admin-list">${rows.map(renderRow).join('')}</ol>` : '<p class="unavailable">Nothing waiting here.</p>';
  content.innerHTML = `
    <div class="admin-tabs" role="group" aria-label="Queue">${tabs}</div>
    ${plain ? '' : `<p class="admin-show"><button class="text-button" type="button" data-show="${show === 'open' ? 'all' : 'open'}">${show === 'open' ? 'Show decided ones too' : 'Show only those waiting'}</button></p>`}
    <p class="admin-message" id="admin-message" role="status"></p>
    ${body}`;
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
  if (button.dataset.publishing) {
    setBusy(button, true);
    const result = await api('admin', { method: 'POST', body: { queue: 'agents', decision: 'publishing', value: button.dataset.publishing === 'on' } });
    await renderAdmin();
    byId('admin-message').textContent = result.ok ? 'Saved.' : result.data?.error || 'That didn’t work. Please try again.';
    return;
  }
  if (button.dataset.decide) {
    const item = button.closest('[data-id]');
    const note = item.querySelector('input')?.value.trim();
    const programmeId = button.dataset.decide === 'merge' ? item.querySelector('[data-merge]')?.value : '';
    if (button.dataset.decide === 'merge' && !programmeId) {
      byId('admin-message').textContent = 'Pick a programme to merge into first.';
      return;
    }
    setBusy(button, true);
    const result = await api('admin', {
      method: 'POST',
      body: { queue, id: item.dataset.id, decision: button.dataset.decide, ...(note ? { note } : {}), ...(programmeId ? { programmeId } : {}), ...(button.dataset.tip ? { tipDecision: button.dataset.tip } : {}) },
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
