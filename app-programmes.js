// Internships & placements: filters kept in the URL, the list and timeline, a
// programme's page, a company's page, the guide and "My applications" (the
// second tab of My list). app.js routes here; this module wires its own events.

import { mountBuilder, programmeTarget } from './app-outreach.js';
import {
  PROGRAMMES, PROGRAMME_TYPES, PROGRAMME_FUNCTIONS, PROGRAMME_SECTORS, PROGRAMME_TOGGLES, PROGRAMME_SORTS,
  YEAR_GROUPS, EMPTY_PROGRAMME_FILTERS, filterAndSortProgrammes, locationOptions, compareByDeadline,
  findProgramme, findProgrammeCompany,
} from './programmes-model.js';
import {
  renderProgrammeList, renderProgrammeTimeline, renderProgrammePage, renderProgrammeNotFound,
  renderProgrammeCompanyPage, renderProgrammeCompanyNotFound, renderApplicationsView, renderApplicationControls,
  renderSaveButton,
} from './views-programmes.js';
import { renderGuide, guideTitle } from './views-guide.js';
import { applicationOrder, applicationRows, downloadIcs, hasCalendarDates, newApplication, changedText } from './applications.js';
import { linkedStartups } from './programme-links.js';
import { celebrate, celebrateStar, finished } from './motion.js';
import { loadApplications, saveApplications } from './storage.js';
import { downloadCsv } from './csv.js';
import { escapeHtml, plural } from './format.js';
import { todayIso } from './tracker.js';
import { fromApi, layerFoundPostings } from './found-postings.js';

const byId = id => document.getElementById(id);
const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;

const applications = loadApplications();

// For other pages (For you) that show save buttons.
export const isApplicationSaved = id => Boolean(applications[id]);

// After a sync wrote the account's changes into this browser.
export function reloadApplications() {
  for (const id of Object.keys(applications)) delete applications[id];
  Object.assign(applications, loadApplications());
  showApplicationsCount();
}

// Select inputs, keyed by their URL parameter.
const SELECTS = {
  type: 'prog-type', function: 'prog-function', sector: 'prog-sector', location: 'prog-location', year: 'prog-year', sort: 'prog-sort',
};

let startups = [];
let display = 'list';

/* ---------- Filters <-> URL ---------- */

function readFilters() {
  const filters = { ...EMPTY_PROGRAMME_FILTERS, q: byId('prog-search').value.trim() };
  for (const [key, id] of Object.entries(SELECTS)) filters[key] = byId(id).value;
  for (const button of document.querySelectorAll('[data-prog-toggle]')) {
    filters[button.dataset.progToggle] = button.getAttribute('aria-pressed') === 'true';
  }
  return filters;
}

export function programmesHash() {
  const filters = readFilters();
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  for (const key of Object.keys(SELECTS)) {
    if (filters[key] && !(key === 'sort' && filters[key] === EMPTY_PROGRAMME_FILTERS.sort)) params.set(key, filters[key]);
  }
  for (const key of Object.keys(PROGRAMME_TOGGLES)) if (filters[key]) params.set(key, '1');
  if (display === 'timeline') params.set('view', 'timeline');
  const query = params.toString();
  return query ? `#/programmes?${query}` : '#/programmes';
}

function applyHash(query) {
  const params = new URLSearchParams(query);
  byId('prog-search').value = params.get('q') || '';
  for (const [key, id] of Object.entries(SELECTS)) {
    const select = byId(id);
    const value = params.get(key) ?? (key === 'sort' ? EMPTY_PROGRAMME_FILTERS.sort : '');
    select.value = [...select.options].some(item => item.value === value) ? value : (key === 'sort' ? EMPTY_PROGRAMME_FILTERS.sort : '');
  }
  for (const button of document.querySelectorAll('[data-prog-toggle]')) {
    button.setAttribute('aria-pressed', params.get(button.dataset.progToggle) === '1');
  }
  display = params.get('view') === 'timeline' ? 'timeline' : 'list';
  showDisplay();
}

function showDisplay() {
  document.querySelectorAll('[data-prog-view]').forEach(button => button.setAttribute('aria-pressed', button.dataset.progView === display));
}

/* ---------- Rendering ---------- */

function renderResults() {
  const now = new Date();
  const filters = readFilters();
  const list = filterAndSortProgrammes(filters, PROGRAMMES, now);
  byId('prog-count').textContent = list.length === PROGRAMMES.length
    ? `${plural(PROGRAMMES.length, 'programme')} at ${new Set(PROGRAMMES.map(programme => programme.companySlug)).size} organisations`
    : `${list.length} of ${plural(PROGRAMMES.length, 'programme')}`;
  byId('programme-results').innerHTML = display === 'timeline'
    ? renderProgrammeTimeline(list, { now })
    : renderProgrammeList(list, applications, { now, grouped: filters.sort === 'deadline' });
}

function onFilterChange() {
  const hash = programmesHash();
  history.replaceState(null, '', hash);
  document.querySelector('[data-nav="programmes"]').setAttribute('href', hash);
  renderResults();
}

const compare = (a, b) => compareByDeadline(a, b, new Date());
const savedProgrammes = () => applicationOrder(PROGRAMMES.filter(programme => applications[programme.id]), applications, compare);

function showApplicationsCount() {
  const count = PROGRAMMES.filter(programme => applications[programme.id]).length;
  document.querySelectorAll('[data-applications-count]').forEach(element => {
    element.textContent = count;
  });
}

export function renderApplications() {
  const saved = savedProgrammes();
  byId('applications-content').innerHTML = renderApplicationsView(saved, applications);
  byId('applications-ics').disabled = !saved.some(hasCalendarDates);
  byId('export-applications').disabled = !saved.length;
  showApplicationsCount();
}

/* ---------- Views (each returns its page title) ---------- */

export const PROGRAMME_VIEWS = {
  programmes: ({ query }) => {
    applyHash(query);
    document.querySelector('[data-nav="programmes"]').setAttribute('href', programmesHash());
    renderResults();
    return 'Internships & placements';
  },
  programme: ({ slug, variant }) => {
    const programme = findProgramme(slug);
    const content = byId('programme-content');
    if (!programme) {
      content.innerHTML = renderProgrammeNotFound();
      return 'Programme not found';
    }
    const siblings = PROGRAMMES.filter(other => other.companySlug === programme.companySlug && other.id !== programme.id);
    content.innerHTML = renderProgrammePage(programme, {
      entry: applications[programme.id], siblings, startupLinks: linkedStartups({ slug: programme.companySlug, name: programme.company }, startups),
    });
    const id = programme.id;
    mountBuilder(programmeTarget(programme), content, {
      variant,
      record: () => applications[id]?.outreach || null,
      onSent: record => updateApplicationOutreach(id, record),
      onUndo: () => updateApplicationOutreach(id, null),
    });
    return `${programme.programmeName} · ${programme.company}`;
  },
  'programme-company': ({ slug }) => {
    const company = findProgrammeCompany(slug);
    const content = byId('programme-company-content');
    if (!company) {
      content.innerHTML = renderProgrammeCompanyNotFound();
      return 'Company not found';
    }
    content.innerHTML = renderProgrammeCompanyPage(company, { applications, startupLinks: linkedStartups(company, startups), compare });
    return `${company.name}: internships & placements`;
  },
  guide: ({ section }) => {
    byId('guide-content').innerHTML = renderGuide(section);
    return `${guideTitle(section)} · Placement guide`;
  },
};

// The hash after "#/programmes": a programme, a company, the guide or the list.
export function parseProgrammesHash(parts, query) {
  if (parts[1] === 'company') return { view: 'programme-company', slug: decodeURIComponent(parts[2] || '') };
  if (parts[1] === 'guide') return { view: 'guide', slug: parts[2] || '', section: parts[2] || '' };
  if (parts[1]) {
    const variant = new URLSearchParams(query).get('variant') || '';
    return { view: 'programme', slug: decodeURIComponent(parts[1]), variant: /^[a-z]{2,20}$/.test(variant) ? variant : '' };
  }
  return { view: 'programmes', query };
}

export const PROGRAMME_NAV = { programmes: 'programmes', programme: 'programmes', 'programme-company': 'programmes', guide: 'programmes' };

/* ---------- Saving and stages ---------- */

function updateSaveButtons(id) {
  const programme = findProgramme(id);
  const saved = Boolean(applications[id]);
  document.querySelectorAll(`[data-save-programme="${CSS.escape(id)}"]`).forEach(button => {
    const labelled = button.classList.contains('labelled');
    const holder = document.createElement('div');
    holder.innerHTML = renderSaveButton(programme, saved, labelled);
    const fresh = holder.firstElementChild;
    button.setAttribute('aria-pressed', saved);
    button.title = fresh.title;
    button.innerHTML = fresh.innerHTML;
  });
  const controls = byId('programme-application');
  if (controls && controls.closest('[data-view]:not([hidden])')) controls.innerHTML = renderApplicationControls(programme, applications[id]);
}

function toggleSaved(id, button) {
  if (!findProgramme(id)) return;
  if (applications[id]) delete applications[id];
  else applications[id] = newApplication(todayIso());
  saveApplications(applications);
  if (applications[id]) celebrateStar(button, { label: 'Added to My applications' });
  showApplicationsCount();
  if (!byId('applications-content').closest('[hidden]') && button.closest('#applications-content')) {
    renderApplications();
    byId('tracker-title').focus();
    return;
  }
  updateSaveButtons(id);
}

/* ---------- The Outreach coach ---------- */

// Records (or forgets) the email about a programme. Saves the programme if it isn't yet.
export function updateApplicationOutreach(id, outreach) {
  const { outreach: _old, ...entry } = applications[id] || newApplication(todayIso());
  applications[id] = outreach ? { ...entry, outreach } : entry;
  saveApplications(applications);
  showApplicationsCount();
  updateSaveButtons(id);
}

// Saved programmes with an email marked as sent, for "Follow-ups due".
export function applicationFollowUpItems() {
  return PROGRAMMES.filter(programme => applications[programme.id]?.outreach).map(programme => ({
    key: `programme:${programme.id}`, kind: 'programme', id: programme.id, name: `${programme.company}: ${programme.programmeName}`,
    href: `#/programmes/${encodeURIComponent(programme.id)}`, record: applications[programme.id].outreach, target: programmeTarget(programme),
  }));
}

// Saved programmes for "Your outreach plan": an email about one counts once
// it's marked as sent; interviews count as calls.
const PLAN_STATUS = { interview: 'call', assessment: 'call', offer: 'offer', rejected: 'no' };
export function applicationPlanItems() {
  return PROGRAMMES.filter(programme => applications[programme.id]).map(programme => {
    const entry = applications[programme.id];
    return { record: entry.outreach || null, status: entry.outreach ? PLAN_STATUS[entry.stage] || 'emailed' : 'none' };
  });
}

function setStage(id, stage) {
  const before = applications[id]?.stage;
  applications[id] = { ...(applications[id] || newApplication(todayIso())), stage, changed: todayIso() };
  saveApplications(applications);
  const entry = applications[id];
  document.querySelectorAll(`[data-stage="${CSS.escape(id)}"]`).forEach(select => {
    select.className = select.className.replace(/stage-\w+/, `stage-${stage}`);
    const changed = select.parentElement.querySelector('[data-stage-changed], .application-changed');
    if (changed) changed.textContent = changedText(entry);
  });
  // The summary counts on My list.
  if (!byId('applications-content').closest('[hidden]')) {
    const focused = document.activeElement?.id;
    renderApplications();
    if (focused) byId(focused)?.focus();
  }
  // An offer is the rarest, best moment on the site: it gets the most motion.
  if (stage === 'offer' && before !== 'offer') {
    const programme = findProgramme(id);
    celebrate(document.querySelector(`[data-stage="${CSS.escape(id)}"]`), `An offer from ${programme?.company || 'them'}. Well done.`);
  }
}

/* ---------- Events ---------- */

let searchTimer = null;

function wireEvents() {
  byId('prog-search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(onFilterChange, 120);
  });
  Object.values(SELECTS).forEach(id => byId(id).addEventListener('input', onFilterChange));
  byId('prog-toggles').addEventListener('click', event => {
    const button = event.target.closest('[data-prog-toggle]');
    if (!button) return;
    button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
    onFilterChange();
  });
  document.querySelectorAll('[data-prog-view]').forEach(button => button.addEventListener('click', () => {
    display = button.dataset.progView;
    showDisplay();
    onFilterChange();
  }));

  document.addEventListener('click', event => {
    const save = event.target.closest('[data-save-programme]');
    if (save) {
      toggleSaved(save.dataset.saveProgramme, save);
      return;
    }
    const ics = event.target.closest('[data-programme-ics]');
    if (ics) {
      const programme = findProgramme(ics.dataset.programmeIcs);
      downloadIcs(`${programme.id}.ics`, [programme]);
      finished(ics, 'Added to calendar');
      return;
    }
    if (event.target.closest('[data-clear-programme-filters]')) {
      applyHash(display === 'timeline' ? 'view=timeline' : '');
      onFilterChange();
      byId('prog-search').focus();
    }
  });

  document.addEventListener('change', event => {
    const select = event.target.closest('[data-stage]');
    if (select) setStage(select.dataset.stage, select.value);
  });

  const noteTimers = {};
  document.addEventListener('input', event => {
    const note = event.target.closest('[data-application-note]');
    if (!note) return;
    const id = note.dataset.applicationNote;
    clearTimeout(noteTimers[id]);
    noteTimers[id] = setTimeout(() => {
      if (!applications[id]) return;
      applications[id] = { ...applications[id], note: note.value };
      saveApplications(applications);
    }, 250);
  });

  byId('applications-ics').addEventListener('click', () => {
    const dated = savedProgrammes().filter(hasCalendarDates);
    downloadIcs(`internship-deadlines-${todayIso()}.ics`, dated);
    finished(byId('applications-ics'), 'Added to calendar');
    byId('tracker-message').textContent = `Calendar file with ${plural(dated.length, 'programme')}. Only confirmed dates are included.`;
  });
  byId('export-applications').addEventListener('click', () => {
    const saved = savedProgrammes();
    downloadCsv(`my-applications-${todayIso()}.csv`, applicationRows(saved, applications));
    finished(byId('export-applications'), 'Exported');
    byId('tracker-message').textContent = `Exported ${plural(saved.length, 'programme')}.`;
  });
}

/* ---------- Found placements (agents/) ---------- */

// The committed snapshot works without the backend; /api/live's postings,
// when it answers, are fresher and decide on their own (a posting missing
// there has been withdrawn or has expired since the snapshot).
let snapshotPostings = null;
let livePostings = null;
const loadSnapshot = () => {
  snapshotPostings ||= fetch('data/found-postings.json', { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : { postings: [] }))
    .then(data => (Array.isArray(data?.postings) ? data.postings : []))
    .catch(() => []);
  return snapshotPostings;
};

// Layers found postings into PROGRAMMES. Resolves to true when anything on
// the Placements pages may have changed.
export async function applyFoundPostings(live) {
  if (Array.isArray(live?.postings)) livePostings = live.postings.map(fromApi);
  const postings = livePostings || await loadSnapshot();
  const before = PROGRAMMES.filter(programme => programme.found).map(programme => programme.id).join();
  const { added, updated } = layerFoundPostings(PROGRAMMES, postings, todayIso());
  showApplicationsCount();
  return Boolean(added.length || updated.length || before);
}

/* ---------- Start ---------- */

function fillOptions() {
  const count = test => PROGRAMMES.filter(test).length;
  byId('prog-type').insertAdjacentHTML('beforeend', PROGRAMME_TYPES.filter(type => count(p => p.type === type))
    .map(type => option(type, `${type} (${count(p => p.type === type)})`)).join(''));
  byId('prog-function').insertAdjacentHTML('beforeend', PROGRAMME_FUNCTIONS.filter(name => count(p => p.function === name))
    .map(name => option(name, `${name} (${count(p => p.function === name)})`)).join(''));
  byId('prog-sector').insertAdjacentHTML('beforeend', PROGRAMME_SECTORS.filter(name => count(p => p.companySector === name))
    .map(name => option(name, `${name} (${count(p => p.companySector === name)})`)).join(''));
  byId('prog-location').insertAdjacentHTML('beforeend', locationOptions().map(({ name, count: n }) => option(name, `${name} (${n})`)).join(''));
  byId('prog-year').insertAdjacentHTML('beforeend', Object.entries(YEAR_GROUPS)
    .map(([key, label]) => option(key, `${label} (${count(p => p.eligibility.yearGroups.includes(key))})`)).join(''));
  byId('prog-sort').innerHTML = Object.entries(PROGRAMME_SORTS).map(([key, { label }]) => option(key, label)).join('');
  byId('prog-toggles').innerHTML = Object.entries(PROGRAMME_TOGGLES).map(([key, { label, test }]) => `<button class="quick-chip" type="button" data-prog-toggle="${key}" aria-pressed="false">${escapeHtml(label)}<span class="chip-count">${count(test)}</span></button>`).join('');
}

export function setupProgrammes(companies) {
  startups = companies;
  fillOptions();
  wireEvents();
  showApplicationsCount();
}

