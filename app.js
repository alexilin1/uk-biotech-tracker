// UK Biotech Tracker: state, routing and events.
// Data comes from data.js, estimates from model.js, filtering from filters.js and
// HTML from the views-*.js modules.

import { COMPANIES } from './data.js';
import { FIELDS, estimate, parseAmountUsd, stageLabel, typicalRaisedByStage } from './model.js';
import {
  loadShortlist, saveShortlist, loadTheme, saveTheme, loadDensity, saveDensity,
  loadTracker, saveTracker,
} from './storage.js';
import { escapeHtml, cityKey } from './format.js';
import { icon } from './icons.js';
import { DEFAULT_SORT, GROUP_LABELS, ORIGINS, QUICK_FILTERS, filterAndSort, matchesOrigin } from './filters.js';
import { STAGE_ORDER, REGION_ORDER, renderStatusBadges, renderTooltip, starTitle } from './ui.js';
import { renderFieldLegend, renderRecentCards, renderCompanyList, renderListSlice } from './views-list.js';
import { renderGel, updateGel, revealHero } from './gel.js';
import { renderCompanyPage, renderCompanyNotFound } from './views-company.js';
import { renderFieldsView, renderMethodChecks } from './views-reference.js';
import { mountBuilder, companyTarget, recordFromDraft } from './app-outreach.js';
import { setupFollowUps, renderFollowUps } from './app-followups.js';
import { setupPlan, renderPlan } from './app-plan.js';
import { renderOutreachGuide, renderOutreachResults } from './views-outreach-guide.js';
import { markReplied } from './outreach-followups.js';
import { blankEntry, todayIso, trackerFromCsv, trackerRows } from './tracker.js';
import { renderTrackerView } from './views-tracker.js';
import { renderCompanyOutreach } from './views-company.js';
import { downloadCsv } from './csv.js';
import { suggestionIssueUrl } from './suggest.js';
import { investorIndex } from './investors.js';
import { renderInvestorsView } from './views-investors.js';
import { companyCsvRows } from './export.js';
import { PROGRAMME_NAV, PROGRAMME_VIEWS, parseProgrammesHash, applyFoundPostings, renderApplications, setupProgrammes, isApplicationSaved, reloadApplications, applicationFollowUpItems, updateApplicationOutreach, applicationPlanItems } from './app-programmes.js';
import { setupForYou, showForYou } from './app-for-you.js';
import { setupTrackerSync } from './sync.js';
import { showNew } from './app-new.js';
import { setupEvents, showEvents, showCompanyEvents } from './app-events.js';
import { startBackend, loadLive } from './backend.js';
import { setupFounders, showForFounders, showManage } from './app-founder.js';
import { showCompanyOutcomes, showCalibration } from './app-outcomes.js';
import { setupAccount } from './account.js';
import { showAdmin } from './app-admin.js';
import { setupSuggestionSend } from './forms.js';
import { setupSeenIt } from './app-seen-it.js';
import { setupNav } from './nav.js';
import { setupArt } from './illustrations.js';
import { foldText, matchesQuery, setupForgivingInputs } from './forgiving.js';
import { setupMotion, celebrateStar, celebrate, firstTime, spotlight, flip, dimOthers, toast, finished } from './motion.js';

/* ---------- Data ---------- */

const typicalRaised = typicalRaisedByStage(COMPANIES);
const companies = COMPANIES.map(company => ({ ...company, estimate: estimate(company, typicalRaised) }));
const companiesBySlug = new Map(companies.map(company => [company.slug, company]));
const investors = investorIndex(companies);
const investorsByKey = new Map(investors.map(investor => [investor.key, investor]));

let shortlist = loadShortlist();
const tracker = loadTracker(shortlist);
// Bumped on every tracker change, so the list redraws its status badges when shown again.
let trackerVersion = 0;

const byId = id => document.getElementById(id);

/* ---------- Filtering and sorting ---------- */

const FILTER_INPUTS = {
  q: 'search', field: 'filter-field', location: 'filter-location', origin: 'filter-origin', stage: 'filter-stage',
  investor: 'filter-investor', sort: 'sort',
};

const quickButtons = () => [...document.querySelectorAll('[data-quick]')];
const activeQuickFilters = () => quickButtons().filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.dataset.quick);

function readFilters() {
  return {
    query: byId('search').value.trim().toLowerCase(),
    field: byId('filter-field').value,
    location: byId('filter-location').value,
    origin: byId('filter-origin').value,
    investor: byId('filter-investor').value,
    stage: byId('filter-stage').value,
    quick: activeQuickFilters(),
    sort: byId('sort').value,
    shortlistOnly: byId('shortlist-only').getAttribute('aria-pressed') === 'true',
  };
}

const visibleCompanies = () => filterAndSort(companies, readFilters(), shortlist);

// Filters live in the URL too (#/?field=ai&sort=intern), so a filtered list can be shared.
function filtersToHash() {
  const params = new URLSearchParams();
  for (const [param, id] of Object.entries(FILTER_INPUTS)) {
    const value = byId(id).value.trim();
    if (value && !(param === 'sort' && value === DEFAULT_SORT)) params.set(param, value);
  }
  for (const key of activeQuickFilters()) params.set(key, '1');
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
  for (const button of quickButtons()) button.setAttribute('aria-pressed', params.get(button.dataset.quick) === '1');
  // A shared link with filters under "More filters" opens that panel, so they can be seen.
  if (hiddenFilterCount() && matchMedia('(min-width: 720px)').matches) setMoreFilters(true);
}

/* ---------- Views ---------- */

// What the list on screen was rendered for, so returning to it doesn't redraw it
// (redrawing would lose the scroll position). Stars update in place.
let renderedListKey = null;

const listKey = () => `${filtersToHash()} ${readFilters().shortlistOnly} ${trackerVersion}`;

function renderList() {
  renderedListKey = listKey();
  const list = visibleCompanies();
  showShortlistCount();
  refreshLiveChips();
  byId('result-count').textContent = list.length === companies.length
    ? `${companies.length} companies`
    : `${list.length} of ${companies.length} companies`;
  const { sort, investor } = readFilters();
  // Set from the Investors page; shown as a chip that removes it.
  byId('investor-chip').innerHTML = investor
    ? `<button class="quick-chip" type="button" aria-pressed="true" data-clear-investor title="Remove this filter">Backed by ${escapeHtml(investorsByKey.get(investor)?.name || investor)}${icon('x')}</button>`
    : '';
  const options = { groupLabel: GROUP_LABELS[sort], total: companies.length, tracker, sort };
  showActiveFilters();
  // Draw what fits the first screen at once and the rest in short tasks after,
  // so a tap on a filter answers within a frame or two (Doherty; INP) while up
  // to 370 rows are built. Only when focus is on a row (a star pressed in the
  // list) is everything drawn at once, so focus can stay put.
  const container = byId('company-list');
  const focusOnRow = Boolean(document.activeElement?.closest?.('#company-list .company-row'));
  const first = focusOnRow ? list.length : FIRST_ROWS;
  const generation = ++listGeneration;
  container.innerHTML = renderCompanyList(list, shortlist, options, first);
  showFieldChips();
  showGel(!listTyping);
  watchBars(container);
  if (first < list.length) {
    container.setAttribute('aria-busy', 'true');
    setTimeout(() => drawMoreRows(list, options, first, generation), 0);
  } else {
    container.removeAttribute('aria-busy');
  }
}

const FIRST_ROWS = 12; // the list sits below the hero, so a dozen rows cover the first screen
const MORE_ROWS = 25; // small enough that each piece stays well under 50ms on a slow phone
let listGeneration = 0;

function drawMoreRows(list, options, from, generation) {
  if (generation !== listGeneration) return; // redrawn since: this piece is stale
  const container = byId('company-list');
  const { rows, html } = renderListSlice(list, shortlist, options, from, from + MORE_ROWS);
  const before = container.querySelectorAll('.company-row').length;
  const lists = container.querySelectorAll('.company-rows');
  if (rows) lists[lists.length - 1].insertAdjacentHTML('beforeend', rows);
  if (html) container.insertAdjacentHTML('beforeend', html);
  watchBars(container, before);
  if (from + MORE_ROWS < list.length) setTimeout(() => drawMoreRows(list, options, from + MORE_ROWS, generation), 0);
  else container.removeAttribute('aria-busy');
}

/* ---------- List motion ---------- */

// Rows are marked as drawn. Bars are drawn full at once: scrolling a long
// table shouldn't set things moving. (`skip`: rows already marked.)
function watchBars(container, skip = 0) {
  [...container.querySelectorAll('.company-row')].slice(skip).forEach(row => row.classList.add('is-seen'));
}

/* ---------- Field chips (they set the hidden field menu) ---------- */

function renderFieldChips() {
  const counts = Object.fromEntries(Object.keys(FIELDS).map(field => [field, companies.filter(company => company.field === field).length]));
  const chip = (field, label, count) => `<button class="field-chip${field ? ` field-${field}` : ' all-fields'}" type="button" data-field-chip="${field}" aria-pressed="false">`
    + `${field ? '<span class="dot" aria-hidden="true"></span>' : ''}${escapeHtml(label)}<span class="chip-count">${count}</span></button>`;
  byId('field-chips').innerHTML = chip('', 'All fields', companies.length)
    + Object.entries(FIELDS).filter(([field]) => counts[field]).sort((a, b) => counts[b[0]] - counts[a[0]])
      .map(([field, { label }]) => chip(field, label, counts[field])).join('');
}

function showFieldChips() {
  const value = byId('filter-field').value;
  byId('field-chips').querySelectorAll('[data-field-chip]').forEach(button => {
    button.setAttribute('aria-pressed', button.dataset.fieldChip === value);
  });
}

byId('field-chips').addEventListener('click', event => {
  const button = event.target.closest('[data-field-chip]');
  if (!button) return;
  const field = button.dataset.fieldChip;
  // Choosing the selected field again shows all fields.
  byId('filter-field').value = byId('filter-field').value === field ? '' : field;
  onFilterChange();
});

// "Back to top" appears once the page has scrolled well down.
function watchBackToTop() {
  const button = byId('back-to-top');
  let queued = false;
  const update = () => {
    queued = false;
    button.hidden = scrollY < 1400;
  };
  addEventListener('scroll', () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  button.addEventListener('click', () => {
    scrollTo({ top: 0 });
    document.querySelector('[data-view]:not([hidden]) h1')?.focus({ preventScroll: true });
  });
}

// The hero, its gel and "Just funded" don't change with filters: drawn once,
// the first time the home page is shown (staged in: figure, headline, search).
let homeDrawn = false;

function renderHome() {
  if (homeDrawn) return;
  homeDrawn = true;
  byId('field-legend').innerHTML = renderGel(companies);
  byId('recent-cards').innerHTML = renderRecentCards(companies);
  showGel(false);
  revealHero(byId('hero'));
}

// The gel follows the filters: chosen lane pressed, other bands faded, lanes
// in order of what still matches. Not animated while typing.
function showGel(animate = true) {
  if (!homeDrawn) return;
  const list = visibleCompanies();
  const { field } = readFilters();
  updateGel(byId('gel'), { visible: new Set(list.map(company => company.slug)), field, animate });
  byId('gel-result').innerHTML = list.length === companies.length
    ? `<span class="mono">${companies.length}</span> startups · <a href="#companies" data-jump-list>Browse the list</a>`
    : `<span class="mono">${list.length}</span> of ${companies.length} shown${field ? ` · ${escapeHtml(FIELDS[field].label)}` : ''} · <a href="#companies" data-jump-list>See them</a> · <button class="link-button" type="button" data-clear-filters>Show all</button>`;
}

// The Fields page figure: the same gel as the home page, every startup a band,
// each lane a link to the list filtered to that field. Drawn once.
let fieldGelDrawn = false;

function startFieldChart() {
  if (fieldGelDrawn) return;
  fieldGelDrawn = true;
  byId('field-gel').innerHTML = renderGel(companies, { links: true });
}

// "£2.1M" style totals for the hero: rounds announced in 2026, in pounds.
const USD_PER_GBP = 1.35;
const raisedIn2026 = () => companies
  .filter(company => company.roundDate.startsWith('2026'))
  .reduce((sum, company) => sum + (parseAmountUsd(company.latestRound) || 0), 0) / USD_PER_GBP;
const cityCount = () => new Set(companies.map(company => company.city).filter(city => city && city !== 'UK')).size;

// "Companies" in the header, and "All companies" on a company page, return to
// the list as it was left (onFilterChange keeps this link's href up to date).
const listHref = () => document.querySelector('[data-nav="list"]').getAttribute('href');

function renderCompanyView(slug, { report = false, variant = '' } = {}) {
  const company = companiesBySlug.get(slug);
  const content = byId('company-content');
  if (!company) {
    content.innerHTML = renderCompanyNotFound(listHref());
    return 'Company not found';
  }
  content.innerHTML = renderCompanyPage(company, {
    starred: shortlist.has(slug), entry: tracker[slug], backHref: listHref(),
  });
  mountBuilder(companyTarget(company), content, {
    variant,
    record: () => tracker[slug]?.outreach || null,
    onSent: record => setCompanyOutreach(slug, record, 'emailed'),
    onUndo: () => setCompanyOutreach(slug, null, tracker[slug]?.status === 'emailed' ? 'none' : ''),
  });
  revealOnSight(content.querySelector('.estimates-panel'));
  showCompanyEvents(slug);
  showCompanyOutcomes(slug, { open: Boolean(report), outcome: report === true ? '' : report, outreach: tracker[slug]?.outreach || null });
  return company.name;
}

// Adds "is-seen" the first time an element scrolls into view (at once with reduced motion).
function revealOnSight(element) {
  if (!element) return;
  if (!('IntersectionObserver' in window) || reducedMotion()) {
    element.classList.add('is-seen');
    return;
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    element.classList.add('is-seen');
    observer.disconnect();
  }, { rootMargin: '0px 0px -80px 0px' });
  observer.observe(element);
}

// Each view renders itself and returns its page title.
const VIEWS = {
  list: () => {
    renderHome();
    if (renderedListKey !== listKey()) renderList();
    return '';
  },
  tracker: ({ tab }) => {
    document.querySelectorAll('[data-view="tracker"] [data-tab]').forEach(element => {
      element.hidden = element.dataset.tab !== tab;
    });
    document.querySelectorAll('[data-tab-link]').forEach(link => {
      if (link.dataset.tabLink === tab) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    byId('tracker-message').textContent = '';
    renderFollowUps();
    renderPlan();
    if (tab === 'programmes') {
      renderApplications();
      return 'My list: internships & placements';
    }
    renderTracker();
    return 'My list';
  },
  ...PROGRAMME_VIEWS,
  investors: () => {
    const content = byId('investors-content');
    if (!content.firstChild) content.innerHTML = renderInvestorsView(investors, companies);
    showInvestorCount();
    return 'Investors';
  },
  fields: () => {
    startFieldChart();
    byId('fields-content').innerHTML = renderFieldsView(companies);
    return 'By field';
  },
  method: () => {
    byId('method-checks-content').innerHTML = renderMethodChecks(companies);
    showCalibration();
    return 'Method';
  },
  company: ({ slug, report, variant }) => renderCompanyView(slug, { report, variant }),
  'for-you': () => showForYou(),
  events: ({ query }) => showEvents({ query }),
  new: ({ query }) => showNew({ notice: new URLSearchParams(query).get('email') }),
  privacy: () => 'Privacy',
  outreach: () => {
    const content = byId('outreach-content');
    if (!content.dataset.rendered) {
      content.innerHTML = renderOutreachGuide();
      content.dataset.rendered = '1';
    }
    loadLive().then(live => {
      const slot = byId('outreach-results-content');
      if (slot) slot.innerHTML = renderOutreachResults(live);
    });
    return 'How to write a cold email that gets replies';
  },
  admin: () => showAdmin(),
  'for-founders': () => showForFounders(),
  manage: ({ slug }) => showManage({ slug }),
};

/* ---------- Routing ---------- */

// Old page addresses, from before the redesign.
const LEGACY_HASHES = {
  '#overview': '#/', '#students': '#/', '#investors': '#/',
  '#estimates': '#/method/checks', '#method': '#/method',
};

const SITE_NAME = 'UK Biotech Tracker';
// The home page keeps the fuller title in index.html, which search engines show.
const HOME_TITLE = document.title;

// Scrolling is handled here, so going back to the list returns to the same place.
history.scrollRestoration = 'manual';

let currentPage = { view: null };
let listScrollY = 0;
let programmesScrollY = 0;

function parseHash() {
  const hash = location.hash || '#/';
  const [path, query = ''] = hash.slice(1).split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'company') {
    // ?report=1 opens the outcome report; ?report=no_reply (etc.) also picks the outcome.
    // ?variant=reply opens the email builder on that situation.
    const params = new URLSearchParams(query);
    const report = params.get('report') || '';
    return {
      view: 'company', slug: decodeURIComponent(parts[1] || ''),
      report: report === '1' ? true : /^[a-z_]{2,20}$/.test(report) ? report : false,
      variant: /^[a-z]{2,20}$/.test(params.get('variant') || '') ? params.get('variant') : '',
    };
  }
  if (parts[0] === 'fields') return { view: 'fields' };
  if (parts[0] === 'tracker') return { view: 'tracker', tab: parts[1] === 'programmes' ? 'programmes' : 'startups' };
  if (parts[0] === 'programmes') return parseProgrammesHash(parts, query);
  if (parts[0] === 'investors') return { view: 'investors' };
  if (parts[0] === 'method') return { view: 'method', section: parts[1] };
  if (parts[0] === 'for-you') return { view: 'for-you' };
  if (parts[0] === 'new') return { view: 'new', query };
  if (parts[0] === 'events') return { view: 'events', query };
  if (parts[0] === 'privacy') return { view: 'privacy', section: parts[1] };
  if (parts[0] === 'outreach') return { view: 'outreach', section: parts[1] };
  if (parts[0] === 'admin') return { view: 'admin' };
  if (parts[0] === 'for-founders') return { view: 'for-founders' };
  if (parts[0] === 'manage') return { view: 'manage', slug: decodeURIComponent(parts[1] || '') };
  return { view: 'list', query };
}

// A short fade and lift as a page comes in (none with reduced motion: see styles.css).
function playEntrance(element) {
  element.classList.remove('is-entering');
  void element.offsetWidth; // Restart the animation.
  element.classList.add('is-entering');
}

function focusHeading(view) {
  document.querySelector(`[data-view="${view}"] h1`)?.focus({ preventScroll: true });
}

// Between the list and a company page, the company's specimen label and name
// glide from one to the other (View Transitions). Elsewhere, or without support or
// with reduced motion, pages simply fade in.
function morphTargets(fromView, toView, slug) {
  if (!slug || !document.startViewTransition || reducedMotion()) return null;
  if (!((fromView === 'list' && toView === 'company') || (fromView === 'company' && toView === 'list'))) return null;
  const link = byId('company-list').querySelector(`a.company-open[href="#/company/${CSS.escape(slug)}"]`);
  const row = link?.closest('.company-row');
  if (!row) return null;
  const rect = row.getBoundingClientRect();
  if (fromView === 'list' && (rect.bottom < 0 || rect.top > innerHeight)) return null;
  return { mark: row.querySelector('.specimen'), name: link };
}

function setMorphNames(targets, on) {
  if (targets.mark) targets.mark.style.viewTransitionName = on ? 'company-mark' : '';
  targets.name.style.viewTransitionName = on ? 'company-name' : '';
}

function route() {
  const page = parseHash();
  const slug = page.view === 'company' ? page.slug : currentPage.slug;
  const targets = morphTargets(currentPage.view, page.view, slug);
  if (!targets) {
    routeNow(true);
    return;
  }
  // Going to the company: the row carries the names in the old picture. Coming
  // back: the row takes them over in the new one.
  const toCompany = page.view === 'company';
  if (toCompany) setMorphNames(targets, true);
  const transition = document.startViewTransition(() => {
    if (toCompany) setMorphNames(targets, false);
    routeNow(false);
    if (!toCompany) setMorphNames(targets, true);
  });
  transition.finished.finally(() => setMorphNames(targets, false));
}

function routeNow(fade) {
  if (LEGACY_HASHES[location.hash]) {
    location.replace(LEGACY_HASHES[location.hash]);
    return;
  }
  const page = parseHash();
  const previous = currentPage;
  const isFirstRoute = previous.view === null;
  const changedPage = page.view !== previous.view || page.slug !== previous.slug || page.tab !== previous.tab;
  if (previous.view === 'list' && changedPage) listScrollY = scrollY;
  if (previous.view === 'programmes' && changedPage) programmesScrollY = scrollY;
  currentPage = page;
  if (page.view === 'list') {
    applyFiltersFromHash(page.query);
    document.querySelector('[data-nav="list"]').setAttribute('href', filtersToHash());
  }

  document.querySelectorAll('[data-view]').forEach(element => {
    element.hidden = element.dataset.view !== page.view;
  });
  const navView = page.view === 'company' ? 'list' : PROGRAMME_NAV[page.view] || page.view;
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === navView) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const title = VIEWS[page.view](page);
  document.title = title ? `${title} · ${SITE_NAME}` : HOME_TITLE;
  if (fade && changedPage && !isFirstRoute) playEntrance(document.querySelector(`[data-view="${page.view}"]`));

  const target = page.section && byId(`${page.view}-${page.section}`);
  if (target) {
    target.scrollIntoView({ behavior: 'instant' });
    spotlight(target.closest('section') || target);
    return;
  }
  if (!changedPage) return;
  if (page.view === 'list' && previous.view === 'company') {
    // Back from a company page: same scroll position, focus on the company just left.
    scrollTo({ top: listScrollY, behavior: 'instant' });
    const link = byId('company-list').querySelector(`a[href="#/company/${CSS.escape(previous.slug)}"]`);
    if (link) link.focus({ preventScroll: true });
    else focusHeading('list');
    return;
  }
  if (page.view === 'programmes' && ['programme', 'programme-company'].includes(previous.view)) {
    // Back from a programme: same place in the list, focus on the programme just left.
    scrollTo({ top: programmesScrollY, behavior: 'instant' });
    const link = byId('programme-results').querySelector(`a[href="#/programmes/${CSS.escape(previous.slug)}"]`);
    if (link) link.focus({ preventScroll: true });
    else focusHeading('programmes');
    return;
  }
  // Reading scrollY is cheap; scrolling forces a layout, so skip it when already at the top.
  if (scrollY !== 0) scrollTo({ top: 0, behavior: 'instant' });
  if (!isFirstRoute || ['company', 'programme', 'programme-company', 'guide'].includes(page.view)) focusHeading(page.view);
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
// Scrolling closes a hover tooltip; one opened by keyboard focus follows its button.
addEventListener('scroll', () => {
  if (!tooltipOwner) return;
  if (document.activeElement === tooltipOwner) showTooltip(tooltipOwner);
  else hideTooltip();
}, { passive: true });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideTooltip();
});

/* ---------- Events ---------- */

// Star buttons are updated in place, so keyboard focus stays where it was.
// The account's changes were merged into this browser: reload and redraw.
function reloadLists() {
  shortlist = loadShortlist();
  for (const slug of Object.keys(tracker)) delete tracker[slug];
  Object.assign(tracker, loadTracker(shortlist));
  reloadApplications();
  trackerVersion += 1;
  showShortlistCount();
  routeNow(false);
}

function showShortlistCount() {
  document.querySelectorAll('[data-shortlist-count]').forEach(element => {
    element.textContent = shortlist.size;
  });
}

function toggleStar(slug) {
  if (shortlist.has(slug)) shortlist.delete(slug);
  else shortlist.add(slug);
  saveShortlist(shortlist);
  const starred = shortlist.has(slug);
  // Unstarring keeps the tracker entry, so starring again brings it back.
  if (starred && !tracker[slug]) {
    tracker[slug] = blankEntry();
    saveTracker(tracker);
  }
  trackerVersion += 1;
  document.querySelectorAll(`[data-star="${CSS.escape(slug)}"]`).forEach(button => {
    button.setAttribute('aria-pressed', starred);
    button.title = starTitle(starred);
  });
  showShortlistCount();
  document.querySelectorAll(`[data-row-status="${CSS.escape(slug)}"]`).forEach(slot => {
    slot.innerHTML = starred ? renderStatusBadges(tracker[slug]) : '';
  });
  if (currentPage.view === 'list' && readFilters().shortlistOnly) renderList();
  if (currentPage.view === 'company') showCompanyOutreach(slug);
  if (currentPage.view === 'tracker') {
    renderTracker();
    renderFollowUps();
    renderPlan();
    byId('tracker-title').focus();
  }
}

/* ---------- Outreach tracker ---------- */

const shortlistedCompanies = () => companies.filter(company => shortlist.has(company.slug));

function renderTracker() {
  byId('tracker-content').innerHTML = renderTrackerView(shortlistedCompanies(), tracker);
}

function showCompanyOutreach(slug) {
  const slot = byId('company-outreach');
  if (slot) slot.innerHTML = renderCompanyOutreach(companiesBySlug.get(slug), shortlist.has(slug), tracker[slug]);
}

// The tracker's status and the Outreach coach's record move together:
// "Emailed" records the email (from the saved draft), a reply stops the
// follow-ups, and "Not contacted" forgets it.
const REPLY_FROM_STATUS = { replied: 'more', call: 'call', offer: 'offer', no: 'no' };
function outreachForStatus(slug, status, previous) {
  const record = previous?.outreach || null;
  if (status === 'none') return null;
  if (status === 'emailed' && !record) return recordFromDraft(companyTarget(companiesBySlug.get(slug)));
  if (REPLY_FROM_STATUS[status] && record && !record.repliedOn && !record.closedOn) return markReplied(record, todayIso(), REPLY_FROM_STATUS[status]);
  return record;
}

const withOutreach = (entry, outreach) => {
  const { outreach: _old, ...rest } = entry;
  return outreach ? { ...rest, outreach } : rest;
};

// From the builder's "Mark as sent" (and its undo): stars the company, records
// the email and sets the status.
function setCompanyOutreach(slug, outreach, status) {
  if (!shortlist.has(slug)) {
    shortlist.add(slug);
    saveShortlist(shortlist);
    showShortlistCount();
    document.querySelectorAll(`[data-star="${CSS.escape(slug)}"]`).forEach(button => {
      button.setAttribute('aria-pressed', true);
      button.title = starTitle(true);
    });
  }
  const entry = tracker[slug] || blankEntry();
  tracker[slug] = withOutreach(status ? { ...entry, status, changed: outreach?.sentOn || todayIso() } : entry, outreach);
  saveTracker(tracker);
  trackerVersion += 1;
  if (currentPage.view === 'company') showCompanyOutreach(slug);
}

// From "Follow-ups due": change is { outreach, status }.
function updateFollowUp(item, change) {
  if (item.kind === 'programme') updateApplicationOutreach(item.id, change.outreach);
  else {
    const entry = tracker[item.id] || blankEntry();
    const status = change.status && change.status !== entry.status ? { status: change.status, changed: todayIso() } : {};
    tracker[item.id] = withOutreach({ ...entry, ...status }, change.outreach);
    saveTracker(tracker);
    trackerVersion += 1;
  }
  renderFollowUps();
  renderPlan();
  if (currentPage.view === 'tracker' && currentPage.tab !== 'programmes') renderTracker();
  if (currentPage.view === 'tracker' && currentPage.tab === 'programmes') renderApplications();
}

const followUpItems = () => [
  ...companies.filter(company => shortlist.has(company.slug) && tracker[company.slug]?.outreach).map(company => ({
    key: `company:${company.slug}`, kind: 'company', id: company.slug, name: company.name,
    href: `#/company/${encodeURIComponent(company.slug)}`, record: tracker[company.slug].outreach, target: companyTarget(company),
  })),
  ...applicationFollowUpItems(),
];
setupFollowUps({ items: followUpItems, update: updateFollowUp });
setupPlan({
  items: () => [
    ...shortlistedCompanies().map(company => ({ record: tracker[company.slug]?.outreach || null, status: tracker[company.slug]?.status || 'none' })),
    ...applicationPlanItems(),
  ],
});

function setStatus(slug, status) {
  const previous = tracker[slug] || blankEntry();
  tracker[slug] = withOutreach({ ...previous, status, changed: todayIso() }, outreachForStatus(slug, status, previous));
  saveTracker(tracker);
  trackerVersion += 1;
  if (currentPage.view === 'company') showCompanyOutreach(slug);
  if (currentPage.view === 'tracker') {
    renderTracker();
    renderFollowUps();
    renderPlan();
  }
  // The menu was redrawn: put focus back on it.
  const menu = document.querySelector(`[data-status="${CSS.escape(slug)}"]`);
  menu?.focus();
  celebrateStatus(menu, status, previous.status, companiesBySlug.get(slug)?.name);
}

// Doherty: pointing at (or tabbing to) a company or placement link fetches the
// live data its page needs (openings, reports) before the click, after a short
// hover so a passing pointer doesn't. The page then opens from the cache.
function setupPrefetch() {
  let timer = 0;
  const warm = event => {
    const link = event.target.closest?.('a[href^="#/company/"], a[href^="#/programmes/"]');
    if (!link) return;
    clearTimeout(timer);
    timer = setTimeout(() => loadLive().catch(() => {}), event.type === 'focusin' ? 0 : 80);
  };
  document.addEventListener('pointerover', warm, { passive: true });
  document.addEventListener('focusin', warm);
  document.addEventListener('pointerout', () => clearTimeout(timer), { passive: true });
}

// Frequency: routine status changes get a quiet tick; the rare ones (a first
// reply, any offer) get the most motion on the site.
function celebrateStatus(element, status, previous, name) {
  if (!element || status === previous) return;
  const holder = element.closest('.outreach-line, .tracker-row, td, div') || element;
  if (status === 'offer') {
    celebrate(holder, `An offer${name ? ` from ${name}` : ''}. Well done.`);
    // The tracker row's flask draws its burst once (CSS; still with reduced motion).
    holder.closest('.tracker-row')?.querySelector('.offer-art')?.classList.add('is-arriving');
  }
  else if ((status === 'replied' || status === 'call') && firstTime('first-reply')) celebrate(holder, 'Your first reply');
  else toast(`Status: ${element.selectedOptions?.[0]?.textContent?.trim() || status}`);
}

document.addEventListener('change', event => {
  const select = event.target.closest('[data-status]');
  if (select) setStatus(select.dataset.status, select.value);
});

// Notes save as you type (after a short pause), without redrawing anything.
const noteTimers = {};
document.addEventListener('input', event => {
  const note = event.target.closest('[data-note]');
  if (!note) return;
  const slug = note.dataset.note;
  clearTimeout(noteTimers[slug]);
  noteTimers[slug] = setTimeout(() => {
    tracker[slug] = { ...(tracker[slug] || blankEntry()), note: note.value };
    saveTracker(tracker);
    trackerVersion += 1;
  }, 250);
});

const trackerMessage = text => {
  byId('tracker-message').textContent = text;
};

byId('export-tracker').addEventListener('click', () => {
  downloadCsv(`uk-biotech-my-list-${todayIso()}.csv`, trackerRows(shortlistedCompanies(), tracker));
  finished(byId('export-tracker'), 'Exported');
  trackerMessage(`Exported ${shortlist.size} ${shortlist.size === 1 ? 'company' : 'companies'}.`);
});

byId('import-tracker-button').addEventListener('click', () => byId('import-tracker').click());

// Importing adds the file's companies to the list; their status, date and note replace what was here.
byId('import-tracker').addEventListener('change', async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  const { entries, skipped } = trackerFromCsv(await file.text(), companiesBySlug);
  for (const [slug, entry] of entries) {
    shortlist.add(slug);
    tracker[slug] = entry;
  }
  saveShortlist(shortlist);
  saveTracker(tracker);
  trackerVersion += 1;
  showShortlistCount();
  renderTracker();
  const imported = `Imported ${entries.length} ${entries.length === 1 ? 'company' : 'companies'}.`;
  const skippedText = skipped.length
    ? ` Skipped ${skipped.length} not in the tracker: ${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? '…' : ''}.`
    : '';
  trackerMessage(imported + skippedText);
});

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
  const starButton = event.target.closest('[data-star]');
  if (starButton) {
    toggleStar(starButton.dataset.star);
    if (starButton.getAttribute('aria-pressed') === 'true') celebrateStar(starButton);
  }
});

// Typing is the most frequent thing on the page, so the rows don't animate
// while you type; a chip or menu change (rarer) lets them arrive one by one.
let listTyping = false;

/* ---------- More filters and the results panel ---------- */

const HIDDEN_FILTER_IDS = ['filter-field', 'filter-location', 'filter-origin', 'filter-stage'];

// How many filters are on under "More filters" (shown on its button).
function hiddenFilterCount() {
  const quick = activeQuickFilters().filter(key => !VISIBLE_QUICK.includes(key)).length;
  return HIDDEN_FILTER_IDS.filter(id => byId(id).value).length + quick;
}

function setMoreFilters(open) {
  byId('more-filters-panel').hidden = !open;
  byId('more-filters').setAttribute('aria-expanded', String(open));
}

byId('more-filters').addEventListener('click', () => {
  const open = byId('more-filters').getAttribute('aria-expanded') !== 'true';
  setMoreFilters(open);
  if (open) byId('field-chips').querySelector('button')?.focus();
});

// Every filter that's on, as a tag you can remove; tags slide to their new
// places when one comes or goes (pose to pose).
function activeFilterTags() {
  const { field, location, origin, stage, quick, shortlistOnly } = readFilters();
  const selected = id => byId(id).selectedOptions[0]?.textContent.replace(/ \(\d+\)$/, '') || '';
  const tags = [];
  if (field) tags.push(['field', FIELDS[field].label, () => { byId('filter-field').value = ''; }]);
  if (location) tags.push(['location', selected('filter-location'), () => { byId('filter-location').value = ''; }]);
  if (origin) tags.push(['origin', selected('filter-origin'), () => { byId('filter-origin').value = ''; }]);
  if (stage) tags.push(['stage', selected('filter-stage'), () => { byId('filter-stage').value = ''; }]);
  for (const key of quick) tags.push([`quick-${key}`, QUICK_FILTERS[key].label, () => byId('filter-bar').querySelector(`[data-quick="${key}"]`)?.setAttribute('aria-pressed', 'false')]);
  if (shortlistOnly) tags.push(['shortlist', 'My shortlist', () => byId('shortlist-only').setAttribute('aria-pressed', 'false')]);
  return tags;
}

let filterTagActions = new Map();

function showActiveFilters() {
  const count = hiddenFilterCount();
  byId('more-filters-count').textContent = count || '';
  const box = byId('active-filters');
  const tags = activeFilterTags();
  filterTagActions = new Map(tags.map(([key, , clear]) => [key, clear]));
  const old = [...box.children];
  const key = tags.map(([k, label]) => `${k}:${label}`).join('|');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  flip(old, () => {
    const keep = new Map(old.map(tag => [tag.dataset.filterTag, tag]));
    const html = tags.map(([k, label]) => keep.get(k) || Object.assign(document.createElement('div'), {
      innerHTML: `<button class="filter-tag" type="button" data-filter-tag="${k}" aria-label="Remove filter: ${escapeHtml(label)}">${escapeHtml(label)}${icon('x')}</button>`,
    }).firstChild);
    box.replaceChildren(...html);
    if (tags.length > 1) {
      const clear = Object.assign(document.createElement('button'), { type: 'button', className: 'link-button filter-clear', textContent: 'Clear all' });
      clear.dataset.clearFilters = '';
      clear.dataset.filterTag = 'clear';
      box.append(clear);
    }
  }, { duration: 200 });
}

byId('active-filters').addEventListener('click', event => {
  const tag = event.target.closest('[data-filter-tag]');
  if (!tag || tag.dataset.filterTag === 'clear') return;
  filterTagActions.get(tag.dataset.filterTag)?.();
  // Focus moves to the next tag, or the panel's count when it was the last.
  const next = tag.nextElementSibling || tag.previousElementSibling;
  onFilterChange();
  (byId('active-filters').querySelector(`[data-filter-tag="${next?.dataset.filterTag}"]`) || byId('more-filters')).focus();
});

// Sortable column heads set the same sort as the menu.
byId('company-list').addEventListener('click', event => {
  const head = event.target.closest('[data-sort-key]');
  if (!head) return;
  byId('sort').value = head.dataset.sortKey;
  onFilterChange();
  byId('company-list').querySelector(`[data-sort-key="${head.dataset.sortKey}"]`)?.focus();
});

// Staging: pressing a row dims the rest while the company opens.
byId('company-list').addEventListener('pointerdown', event => {
  const row = event.target.closest('.company-row');
  if (!row || event.target.closest('button, a:not(.company-open)')) return;
  dimOthers(row);
});

// After a filter change the list crossfades (one fade for the whole list; the
// rows themselves never move, however many there are).
function crossfadeList() {
  if (reducedMotion()) return;
  byId('company-list').animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 150, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
}

function onFilterChange({ typing = false } = {}) {
  const hash = filtersToHash();
  history.replaceState(null, '', hash);
  document.querySelector('[data-nav="list"]').setAttribute('href', hash);
  listTyping = typing;
  renderList();
  listTyping = false;
  if (!typing) crossfadeList();
}

// Typing in the search box re-renders after a short pause; the menus re-render at once.
let searchTimer = null;
Object.values(FILTER_INPUTS).forEach(id => byId(id).addEventListener('input', () => {
  clearTimeout(searchTimer);
  if (id === 'search') searchTimer = setTimeout(() => onFilterChange({ typing: true }), 120);
  else onFilterChange();
}));

byId('investor-chip').addEventListener('click', event => {
  if (!event.target.closest('[data-clear-investor]')) return;
  byId('filter-investor').value = '';
  onFilterChange();
  byId('search').focus();
});

/* ---------- Investors page ---------- */

function showInvestorCount() {
  const visible = [...document.querySelectorAll('.investor-card')].filter(card => !card.hidden).length;
  byId('investor-shown').textContent = visible === investors.length ? '' : `${visible} of ${investors.length} investors`;
}

// Typing narrows the investor cards by name.
document.addEventListener('input', event => {
  if (event.target.id !== 'investor-search') return;
  const query = event.target.value;
  document.querySelectorAll('.investor-card').forEach(card => {
    card.hidden = !matchesQuery(foldText(card.dataset.investorName), query);
  });
  showInvestorCount();
});

/* ---------- Export the current view ---------- */

byId('export-view').addEventListener('click', () => {
  const list = visibleCompanies();
  downloadCsv(`uk-biotech-companies-${todayIso()}.csv`, companyCsvRows(list, location.origin + location.pathname));
  finished(byId('export-view'), `Exported ${list.length} ${list.length === 1 ? 'company' : 'companies'}`);
});

byId('filter-bar').addEventListener('click', event => {
  const button = event.target.closest('[data-quick]');
  if (!button) return;
  button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
  onFilterChange();
});

byId('shortlist-only').addEventListener('click', () => {
  const button = byId('shortlist-only');
  button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
  renderList();
});

const scrollToCompanies = () => byId('companies').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The hero search filters as you type; Search (or Enter) jumps to the results.
byId('hero-search').addEventListener('submit', event => {
  event.preventDefault();
  clearTimeout(searchTimer);
  onFilterChange();
  scrollToCompanies();
});

function clearFilters() {
  Object.values(FILTER_INPUTS).forEach(id => {
    byId(id).value = id === 'sort' ? byId('sort').value : '';
  });
  quickButtons().forEach(button => button.setAttribute('aria-pressed', 'false'));
  byId('shortlist-only').setAttribute('aria-pressed', 'false');
  onFilterChange();
}

// Shortcuts that set one filter or sort, then show the list.
document.addEventListener('click', event => {
  const legendChip = event.target.closest('[data-field-filter]');
  const newest = event.target.closest('[data-show-newest]');
  if (event.target.closest('[data-jump-list]')) {
    event.preventDefault();
    scrollToCompanies();
    return;
  }
  // The company page's action bar: jump to the email builder and put the cursor in it.
  if (event.target.closest('[data-jump-email]')) {
    event.preventDefault();
    const builder = byId('outreach-builder');
    if (!builder) return;
    builder.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
    builder.querySelector('input, textarea, select, button')?.focus({ preventScroll: true });
    return;
  }
  if (event.target.closest('[data-clear-filters]')) {
    clearFilters();
    byId('search').focus();
    return;
  }
  if (!legendChip && !newest) return;
  event.preventDefault();
  if (legendChip) {
    // A lane pressed again shows every field again.
    const field = legendChip.dataset.fieldFilter;
    byId('filter-field').value = legendChip.matches('.gel-lane') && byId('filter-field').value === field ? '' : field;
  } else byId('sort').value = 'date';
  onFilterChange();
  // The gel stays in view so its lanes can be seen moving; it says how many match.
  if (!legendChip?.matches('.gel-lane')) scrollToCompanies();
});

/* ---------- Row density ---------- */

function showDensity(density) {
  byId('company-list').classList.toggle('compact', density === 'compact');
  document.querySelectorAll('[data-density]').forEach(button => {
    button.setAttribute('aria-pressed', button.dataset.density === density);
  });
}

document.querySelectorAll('[data-density]').forEach(button => button.addEventListener('click', () => {
  saveDensity(button.dataset.density);
  showDensity(button.dataset.density);
}));

/* ---------- Suggest a startup ---------- */

// The button is a link to a new GitHub issue; typing updates what it pre-fills.
function updateSuggestionLink() {
  byId('suggest-issue').href = suggestionIssueUrl({
    name: byId('suggest-name').value,
    what: byId('suggest-what').value,
    where: byId('suggest-where').value,
    link: byId('suggest-link').value,
  });
}

byId('suggest-form').addEventListener('input', updateSuggestionLink);
// No submit button: the link does the sending, so Enter in a field does nothing.
byId('suggest-form').addEventListener('submit', event => event.preventDefault());

/* ---------- Start ---------- */

const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;

// Grouped by region: the whole region first, then each city with two or more companies.
function locationOptions() {
  const groups = REGION_ORDER.map(region => {
    const inRegion = companies.filter(company => company.region === region);
    if (!inRegion.length) return '';
    const counts = new Map();
    for (const company of inRegion) counts.set(cityKey(company.city), (counts.get(cityKey(company.city)) || 0) + 1);
    const cities = [...counts].filter(([city, count]) => city !== region && count > 1)
      .sort(([cityA, countA], [cityB, countB]) => countB - countA || cityA.localeCompare(cityB));
    return `<optgroup label="${escapeHtml(region)}">${option(`region:${region}`, `All of ${region} (${inRegion.length})`)}`
      + `${cities.map(([city, count]) => option(city, `${city} (${count})`)).join('')}</optgroup>`;
  });
  const unplaced = companies.filter(company => !company.region).length;
  return groups.join('') + (unplaced ? option('none', `City not stated (${unplaced})`) : '');
}

// Universities with at least one company, most companies first.
function originOptions() {
  return Object.entries(ORIGINS)
    .map(([key, { label }]) => [key, label, companies.filter(company => matchesOrigin(company, key)).length])
    .filter(([, , count]) => count > 0)
    .sort(([, labelA, countA], [, labelB, countB]) => countB - countA || labelA.localeCompare(labelB))
    .map(([key, label, count]) => option(key, `${label} (${count})`)).join('');
}

// Hick's law: four quick filters in sight, the rest under "More filters".
const VISIBLE_QUICK = ['recent', 'hiring', 'spinout', 'intern30'];

function quickFilterButtons(visible) {
  const now = new Date();
  return Object.entries(QUICK_FILTERS).filter(([key]) => VISIBLE_QUICK.includes(key) === visible).map(([key, { label, test, live }]) => {
    const count = companies.filter(company => test(company, now)).length;
    return `<button class="quick-chip" type="button" data-quick="${key}" aria-pressed="false"${live && !count ? ' hidden' : ''}>${escapeHtml(label)}<span class="chip-count">${count}</span></button>`;
  }).join('');
}

// Chips for live data (founders' answers) show once there's something to filter, or when pressed.
function refreshLiveChips() {
  const now = new Date();
  for (const [key, { test, live }] of Object.entries(QUICK_FILTERS)) {
    if (!live) continue;
    const button = document.querySelector(`[data-quick="${key}"]`);
    if (!button) continue;
    const count = companies.filter(company => test(company, now)).length;
    button.querySelector('.chip-count').textContent = count;
    button.hidden = !count && button.getAttribute('aria-pressed') !== 'true';
  }
}

// Founders' live "open to interns" answers (from /api/live) feed the estimate,
// the badge, the quick filter and the sort. Without the backend nothing changes.
function applyOpenings(live) {
  if (!live) return;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const bySlug = new Map((live.openings || []).map(opening => [opening.company_slug, opening]));
  const changed = new Set();
  for (const company of companies) {
    const opening = bySlug.get(company.slug);
    if (!opening && !company.opening) continue;
    company.opening = opening;
    company.estimate = estimate(company, typicalRaised, { opening, today });
    changed.add(company.slug);
  }
  refreshLiveChips();
  if (!changed.size) return;
  renderedListKey = null;
  // Redraw only what's on screen, without moving focus.
  if (currentPage.view === 'list') renderList();
  if (currentPage.view === 'company' && changed.has(currentPage.slug)) renderCompanyView(currentPage.slug);
}

// Found placements arrived: redraw the Placements page on screen, if any.
function showFoundPostings(changed) {
  if (!changed) return;
  if (['programmes', 'programme', 'programme-company'].includes(currentPage.view)) VIEWS[currentPage.view](currentPage);
  if (currentPage.view === 'tracker' && currentPage.tab === 'programmes') renderApplications();
}

function fillFilterOptions() {
  byId('filter-field').insertAdjacentHTML('beforeend', Object.entries(FIELDS).map(([key, { label }]) => option(key, label)).join(''));
  byId('filter-location').insertAdjacentHTML('beforeend', locationOptions());
  byId('filter-origin').insertAdjacentHTML('beforeend', originOptions());
  byId('quick-filters').innerHTML = quickFilterButtons(true);
  byId('more-quick-filters').innerHTML = quickFilterButtons(false);
  byId('filter-stage').insertAdjacentHTML('beforeend', STAGE_ORDER.map(stage => option(stage, stageLabel(stage))).join(''));
  document.querySelectorAll('[data-company-count]').forEach(element => {
    element.textContent = companies.length;
  });
}

/* ---------- Light and dark mode ---------- */

// The page follows the device until the switch is used. Switching to the
// device's own mode clears the choice, so it follows the device again.
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const themeToggle = byId('theme-toggle');
const isDark = () => (loadTheme() || (systemDark.matches ? 'dark' : 'light')) === 'dark';

function showTheme() {
  const theme = loadTheme();
  if (theme) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  themeToggle.setAttribute('aria-pressed', isDark());
  themeToggle.title = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
}

themeToggle.addEventListener('click', () => {
  const wanted = isDark() ? 'light' : 'dark';
  const deviceTheme = systemDark.matches ? 'dark' : 'light';
  saveTheme(wanted === deviceTheme ? '' : wanted);
  showTheme();
});
systemDark.addEventListener('change', showTheme);
showTheme();

fillFilterOptions();
renderFieldChips();
watchBackToTop();
setupProgrammes(companies);
setupEvents(companies);
setupFounders(companies);
setupForYou({ companies, isStarred: slug => shortlist.has(slug), isSaved: isApplicationSaved });
showShortlistCount();
updateSuggestionLink();
showDensity(loadDensity());
// Plain figures: no count-up (a number you came to read shouldn't move).
byId('hero-count').textContent = companies.length;
byId('hero-raised').textContent = `£${Math.round(raisedIn2026() / 1e6)}M`;
byId('hero-cities').textContent = cityCount();
// The drawings wait until the page has painted: they're decoration, and their
// SVG paths shouldn't hold up the text (Largest Contentful Paint).
(window.requestIdleCallback || (fn => setTimeout(fn, 200)))(() => setupArt(), { timeout: 1500 });
window.addEventListener('hashchange', route);
route();
setupNav();
// The rest waits one task, so the first screen paints sooner on a slow phone.
setTimeout(() => {
  setupMotion();
  setupForgivingInputs();
  setupPrefetch();
  setupAccount();
  setupSuggestionSend();
  setupSeenIt();
  setupTrackerSync({ onChange: reloadLists });
  startBackend();
  applyFoundPostings().then(showFoundPostings);
  loadLive().then(live => {
    applyOpenings(live);
    if (live) applyFoundPostings(live).then(showFoundPostings);
  });
}, 0);
