// UK Biotech Tracker: state, routing and events.
// Data comes from data.js, estimates from model.js, HTML from views.js.

import { COMPANIES } from './data.js';
import { FIELDS, estimate, stageLabel, typicalRaisedByStage } from './model.js';
import { loadShortlist, saveShortlist, loadSender, saveSender } from './storage.js';
import { escapeHtml, cityKey } from './format.js';
import {
  fieldLabel, STAGE_ORDER, renderCompanyList, renderTooltip, renderFieldsView, renderMethodChecks,
  renderCompanyTags, renderDetailOverview, renderDetailEstimates, draftEmail,
} from './views.js';

/* ---------- Data ---------- */

const typicalRaised = typicalRaisedByStage(COMPANIES);
const companies = COMPANIES.map(company => ({ ...company, estimate: estimate(company, typicalRaised) }));
const companiesBySlug = new Map(companies.map(company => [company.slug, company]));

let shortlist = loadShortlist();

const byId = id => document.getElementById(id);

/* ---------- Filtering and sorting ---------- */

const FILTER_INPUTS = { q: 'search', field: 'filter-field', location: 'filter-location', stage: 'filter-stage', sort: 'sort' };
const DEFAULT_SORT = 'date';

function readFilters() {
  return {
    query: byId('search').value.trim().toLowerCase(),
    field: byId('filter-field').value,
    location: byId('filter-location').value,
    stage: byId('filter-stage').value,
    sort: byId('sort').value,
    shortlistOnly: byId('shortlist-only').getAttribute('aria-pressed') === 'true',
  };
}

function matches(company, filters) {
  if (filters.field && company.field !== filters.field) return false;
  if (filters.stage && company.stage !== filters.stage) return false;
  if (filters.location && cityKey(company.city) !== filters.location) return false;
  if (filters.shortlistOnly && !shortlist.has(company.slug)) return false;
  if (!filters.query) return true;
  const searchable = [
    company.name, company.description, company.city, company.origin,
    company.investors, company.leaders, fieldLabel(company),
  ].join(' ').toLowerCase();
  return searchable.includes(filters.query);
}

const byName = (a, b) => a.name.localeCompare(b.name);
const teamSize = company => company.estimate.team.known ?? company.estimate.team.mid;

const SORTS = {
  date: (a, b) => (b.roundDate || '0').localeCompare(a.roundDate || '0') || byName(a, b),
  city: (a, b) => cityKey(a.city).localeCompare(cityKey(b.city)) || byName(a, b),
  area: (a, b) => fieldLabel(a).localeCompare(fieldLabel(b)) || byName(a, b),
  intern: (a, b) => b.estimate.internChance - a.estimate.internChance || byName(a, b),
  conf: (a, b) => b.estimate.confidence - a.estimate.confidence
    || b.estimate.internChance - a.estimate.internChance || byName(a, b),
  potential: (a, b) => b.estimate.potential - a.estimate.potential || byName(a, b),
  team: (a, b) => teamSize(b) - teamSize(a) || byName(a, b),
  name: byName,
};

function visibleCompanies() {
  const filters = readFilters();
  return companies.filter(company => matches(company, filters)).sort(SORTS[filters.sort] || SORTS[DEFAULT_SORT]);
}

// Filters live in the URL too (#/?field=ai&sort=intern), so a filtered list can be shared.
function filtersToHash() {
  const params = new URLSearchParams();
  for (const [param, id] of Object.entries(FILTER_INPUTS)) {
    const value = byId(id).value.trim();
    if (value && !(param === 'sort' && value === DEFAULT_SORT)) params.set(param, value);
  }
  const query = params.toString();
  return query ? `#/?${query}` : '#/';
}

function applyFiltersFromHash(query) {
  const params = new URLSearchParams(query);
  for (const [param, id] of Object.entries(FILTER_INPUTS)) {
    const input = byId(id);
    const value = params.get(param) ?? (param === 'sort' ? DEFAULT_SORT : '');
    const allowed = input.tagName !== 'SELECT' || [...input.options].some(option => option.value === value);
    input.value = allowed ? value : '';
  }
}

/* ---------- Views ---------- */

function renderList() {
  const list = visibleCompanies();
  byId('shortlist-count').textContent = shortlist.size;
  byId('result-count').textContent = list.length === companies.length
    ? `${companies.length} companies`
    : `${list.length} of ${companies.length} companies`;
  byId('company-list').innerHTML = renderCompanyList(list, shortlist);
}

const VIEWS = {
  list: () => renderList(),
  fields: () => { byId('fields-content').innerHTML = renderFieldsView(companies); },
  method: () => { byId('method-checks-content').innerHTML = renderMethodChecks(companies); },
};

/* ---------- Routing ---------- */

// Old page addresses, from before the redesign.
const LEGACY_HASHES = {
  '#overview': '#/', '#students': '#/', '#investors': '#/',
  '#estimates': '#/method/checks', '#method': '#/method',
};

let currentView = null;

function parseHash() {
  const hash = location.hash || '#/';
  const [path, query = ''] = hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'fields') return { view: 'fields' };
  if (parts[0] === 'method') return { view: 'method', section: parts[1] };
  return { view: 'list', query };
}

function route() {
  if (LEGACY_HASHES[location.hash]) {
    location.replace(LEGACY_HASHES[location.hash]);
    return;
  }
  const { view, query, section } = parseHash();
  const changedView = view !== currentView;
  currentView = view;
  if (view === 'list') applyFiltersFromHash(query);

  document.querySelectorAll('[data-view]').forEach(element => {
    element.hidden = element.dataset.view !== view;
  });
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  VIEWS[view]();

  const target = section && byId(`method-${section}`);
  if (target) target.scrollIntoView();
  else if (changedView) window.scrollTo(0, 0);
}

/* ---------- Company dialog ---------- */

function wireEmailForm(company) {
  const draft = byId('email-draft');
  draft.value = draftEmail(company, loadSender());
  const fields = [['sender-name', 'name'], ['sender-course', 'course'], ['sender-university', 'uni']];
  for (const [id, key] of fields) {
    byId(id).addEventListener('input', event => {
      const sender = loadSender();
      sender[key] = event.target.value;
      saveSender(sender);
      draft.value = draftEmail(company, sender);
    });
  }
  byId('copy-email').addEventListener('click', async () => {
    const message = byId('copy-message');
    try {
      await navigator.clipboard.writeText(draft.value);
      message.textContent = 'Copied. Paste it into your email.';
    } catch {
      draft.select();
      message.textContent = 'Select the text above and copy it.';
    }
  });
}

function showDialogTab(company, tab) {
  byId('tab-overview').setAttribute('aria-selected', tab !== 'estimates');
  byId('tab-estimates').setAttribute('aria-selected', tab === 'estimates');
  byId('tab-panel').innerHTML = `<div class="stack">${tab === 'estimates'
    ? renderDetailEstimates(company)
    : renderDetailOverview(company, loadSender(), shortlist.has(company.slug))}</div>`;
  if (tab !== 'estimates') wireEmailForm(company);
}

function openCompany(slug, tab) {
  const company = companiesBySlug.get(slug);
  if (!company) return;
  byId('dialog-title').textContent = company.name;
  byId('dialog-tags').innerHTML = renderCompanyTags(company);
  byId('dialog-body').innerHTML = '<div class="tabs" role="tablist">'
    + `<button role="tab" id="tab-overview" aria-selected="${tab !== 'estimates'}">Overview</button>`
    + `<button role="tab" id="tab-estimates" aria-selected="${tab === 'estimates'}">Estimates</button></div><div id="tab-panel"></div>`;
  showDialogTab(company, tab);
  byId('tab-overview').addEventListener('click', () => showDialogTab(company, 'overview'));
  byId('tab-estimates').addEventListener('click', () => showDialogTab(company, 'estimates'));
  const dialog = byId('company-dialog');
  if (!dialog.open) dialog.showModal();
}

/* ---------- "Why this %" tooltip ---------- */

const tooltip = byId('tooltip');
let tooltipOwner = null;
let tooltipWasOpen = false;

function showTooltip(owner) {
  tooltip.innerHTML = renderTooltip(companiesBySlug.get(owner.dataset.why));
  tooltip.hidden = false;
  tooltipOwner = owner;
  const box = owner.getBoundingClientRect();
  const width = tooltip.offsetWidth;
  const height = tooltip.offsetHeight;
  const left = Math.max(12, Math.min(innerWidth - width - 12, box.left + box.width / 2 - width / 2));
  const top = box.bottom + 8 + height > innerHeight ? box.top - height - 8 : box.bottom + 8;
  // Position is only known at runtime, so it is set through the CSSOM.
  tooltip.style.setProperty('left', `${left}px`);
  tooltip.style.setProperty('top', `${Math.max(8, top)}px`);
}

function hideTooltip() {
  tooltip.hidden = true;
  tooltipOwner = null;
}

document.addEventListener('pointerover', event => {
  if (event.pointerType !== 'mouse') return;
  const owner = event.target.closest('[data-why]');
  if (owner && owner !== tooltipOwner) showTooltip(owner);
  else if (!owner && tooltipOwner) hideTooltip();
});
document.addEventListener('pointerdown', event => {
  const owner = event.target.closest('[data-why]');
  tooltipWasOpen = !!owner && owner === tooltipOwner && !tooltip.hidden && event.pointerType !== 'mouse';
});
document.addEventListener('focusin', event => {
  const owner = event.target.closest('[data-why]');
  if (owner) showTooltip(owner);
  else if (tooltipOwner) hideTooltip();
});
addEventListener('scroll', hideTooltip, { passive: true });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideTooltip();
});

/* ---------- Events ---------- */

function toggleStar(slug) {
  if (shortlist.has(slug)) shortlist.delete(slug);
  else shortlist.add(slug);
  saveShortlist(shortlist);
  if (byId('company-dialog').open) openCompany(slug);
  if (currentView === 'list') renderList();
}

document.addEventListener('click', event => {
  const whyButton = event.target.closest('[data-why]');
  if (whyButton) {
    event.preventDefault();
    if (tooltipWasOpen) hideTooltip();
    else showTooltip(whyButton);
    tooltipWasOpen = false;
    return;
  }
  if (tooltipOwner) hideTooltip();
  const target = event.target.closest('[data-star],[data-open]');
  if (!target) return;
  if (target.dataset.star !== undefined) toggleStar(target.dataset.star);
  else openCompany(target.dataset.open, target.dataset.tab);
});

byId('dialog-close').addEventListener('click', () => byId('company-dialog').close());
byId('company-dialog').addEventListener('click', event => {
  if (event.target === byId('company-dialog')) byId('company-dialog').close();
});

function onFilterChange() {
  const hash = filtersToHash();
  history.replaceState(null, '', hash);
  // "Companies" in the header returns to the list as it was left.
  document.querySelector('[data-nav="list"]').setAttribute('href', hash);
  renderList();
}

Object.values(FILTER_INPUTS).forEach(id => byId(id).addEventListener('input', onFilterChange));

byId('shortlist-only').addEventListener('click', () => {
  const button = byId('shortlist-only');
  button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
  renderList();
});

byId('suggest-form').addEventListener('submit', async event => {
  event.preventDefault();
  const text = `Startup suggestion for the UK biotech tracker
Name: ${byId('suggest-name').value}
What and where: ${byId('suggest-what').value}
Link: ${byId('suggest-link').value}`;
  try {
    await navigator.clipboard.writeText(text);
    byId('suggest-message').textContent = 'Copied. Send it to whoever runs the tracker.';
  } catch {
    byId('suggest-message').textContent = text;
  }
});

/* ---------- Start ---------- */

function fillFilterOptions() {
  const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  byId('filter-field').insertAdjacentHTML('beforeend', Object.entries(FIELDS).map(([key, { label }]) => option(key, label)).join(''));
  const locations = [...new Set(companies.map(company => cityKey(company.city)))].sort();
  byId('filter-location').insertAdjacentHTML('beforeend', locations.map(location => option(location, location)).join(''));
  byId('filter-stage').insertAdjacentHTML('beforeend', STAGE_ORDER.map(stage => option(stage, stageLabel(stage))).join(''));
  document.querySelectorAll('[data-company-count]').forEach(element => {
    element.textContent = companies.length;
  });
}

fillFilterOptions();
window.addEventListener('hashchange', route);
route();
