// Internships & placements: the list, the timeline, a programme's page and a
// company's page. Each function returns an HTML string; app.js wires events.

import { escapeHtml, initials, plural, sourceHost } from './format.js';
import { icon } from './icons.js';
import { stateArt } from './illustrations.js';
import { formatDay } from './tracker.js';
import {
  STATUS_GROUPS, YEAR_GROUPS, programmeStatus, formatProgrammeDate, expectedLabel, applicationWindow,
  parseProgrammeDate, timelineMonths, monthKey, isMonthOnly, applyTarget, nextRoundLabel,
} from './programmes-model.js';
import { STAGES, STAGE_LABELS, changedText, calendarNote, hasCalendarDates } from './applications.js';

/* ---------- Small pieces ---------- */

const SECTOR_CLASSES = {
  Pharma: 'sector-pharma', 'Tools & Dx': 'sector-tools', CRO: 'sector-cro',
  'Consumer & agri': 'sector-consumer', Institute: 'sector-institute', Adjacent: 'sector-adjacent',
};
const TYPE_CLASSES = {
  'Summer internship': 'type-summer', 'Year in industry': 'type-placement', 'Spring week': 'type-spring',
  'Insight day': 'type-insight', Other: 'type-other',
};

export const programmeHref = programme => `#/programmes/${programme.id}`;
export const programmeCompanyHref = slug => `#/programmes/company/${slug}`;

export function renderProgrammeMonogram(name, sector, size = '') {
  return `<span class="monogram ${size} ${SECTOR_CLASSES[sector]}" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
}

export const renderTypeChip = type => `<span class="field-chip type-chip ${TYPE_CLASSES[type]}"><span class="dot" aria-hidden="true"></span>${escapeHtml(type)}</span>`;

export const renderSectorChip = sector => (sector ? `<span class="sector-chip ${SECTOR_CLASSES[sector]}">${escapeHtml(sector)}</span>` : '');

// Postings the placement agents found: "Found automatically · checked <date>",
// the "New" badge for two weeks, and the attribution a job board's terms ask for.
export function renderFoundNote(programme, { long = false } = {}) {
  const found = programme.found;
  if (!found) return '';
  const fresh = found.isNew ? '<span class="new-badge">New</span>' : '';
  const credit = found.attribution ? ` · <a href="${escapeHtml(found.attribution.url)}" target="_blank" rel="noopener">${escapeHtml(found.attribution.text)}</a>` : '';
  if (!long) return `<span class="found-note">${fresh}Found automatically${found.checked ? ` · checked ${escapeHtml(formatDay(found.checked))}` : ''}</span>`;
  return `<p class="found-callout">${icon('search')}${fresh}<span>Found automatically on the employer's own site${found.checked ? ` · checked ${escapeHtml(formatDay(found.checked))}` : ''}${credit}. Confirm the details on the advert before you apply.</span></p>`;
}

export function renderDeadlineBadge(status, size = '') {
  return `<span class="deadline ${size} deadline-${status.tone}" data-deadline="${status.key}">${escapeHtml(status.label)}</span>`;
}

// The one line under the badge that says which date matters.
export function keyDateText(programme, status) {
  if (programme.applicationState === 'closed') return 'The company\'s page says applications are closed';
  if (status.key === 'removed') return `The advert was no longer live when we checked on ${formatProgrammeDate(programme.sourceRemoved)}, so applications have probably closed`;
  if (programme.dateStatus === 'expected') return status.key === 'expected-closed' ? `${expectedLabel(programme)}, so this year's round has probably passed` : expectedLabel(programme);
  if (programme.dateStatus === 'rolling') return programme.opensDate ? `Opened ${formatProgrammeDate(programme.opensDate)} · no fixed deadline` : 'No fixed deadline: apply early';
  if (programme.dateStatus === 'unknown') return 'Dates not published: check the advert';
  if (status.key === 'closed') return `Closed ${formatProgrammeDate(programme.closesDate)}`;
  if (status.key === 'opens-soon') return `Opens ${formatProgrammeDate(programme.opensDate)}`;
  if (programme.closesDate) return `Closes ${formatProgrammeDate(programme.closesDate)}`;
  return 'No closing date published';
}

const saveTitle = saved => (saved ? 'Remove from my applications' : 'Add to my applications');

export function renderSaveButton(programme, saved, labelled = false) {
  const label = labelled ? `<span>${saved ? 'In my applications' : 'Add to my applications'}</span>` : '';
  const name = labelled ? '' : ` aria-label="Save ${escapeHtml(programme.company)}: ${escapeHtml(programme.programmeName)} to my applications"`;
  return `<button class="save-button${labelled ? ' labelled' : ''}" type="button" data-save-programme="${programme.id}" aria-pressed="${saved}"${name} title="${saveTitle(saved)}">${icon(saved ? 'check' : 'circle-plus')}${label}</button>`;
}

const placeText = programme => (programme.locations.length ? programme.locations.map(location => location.split(' (')[0]).join(', ') : 'Location not stated');

/* ---------- List ---------- */

export function renderProgrammeRow(programme, { saved = false, now = new Date(), headingLevel = 3 } = {}) {
  const status = programmeStatus(programme, now);
  return `<li class="programme-row tone-${status.tone}" data-programme-row="${programme.id}">
    <div class="programme-deadline">
      ${renderDeadlineBadge(status)}
      <span class="programme-date">${escapeHtml(keyDateText(programme, status))}</span>
    </div>
    <div class="programme-main">
      ${renderProgrammeMonogram(programme.company, programme.companySector)}
      <div class="programme-text">
        <h${headingLevel} class="programme-name"><a class="programme-open" href="${programmeHref(programme)}">${escapeHtml(programme.programmeName)}</a></h${headingLevel}>
        <p class="programme-meta"><span class="programme-company">${escapeHtml(programme.company)}</span>${renderTypeChip(programme.type)}<span>${escapeHtml(programme.function)}</span><span>${escapeHtml(placeText(programme))}</span>${programme.cycle ? `<span>${escapeHtml(programme.cycle)}</span>` : ''}${renderFoundNote(programme)}</p>
      </div>
    </div>
    <div class="programme-save">${renderSaveButton(programme, saved)}</div>
  </li>`;
}

function renderEmptyList() {
  return `<div class="empty-state">
    ${stateArt('empty')}
    <h3>No programmes match these filters</h3>
    <p>Try fewer filters. Many companies publish dates late, so "Confirmed dates only" hides a lot.</p>
    <button class="button" type="button" data-clear-programme-filters>${icon('funnel-x')}Clear filters</button>
  </div>`;
}

export function renderProgrammeList(list, applications, { now = new Date(), grouped = true } = {}) {
  if (!list.length) return renderEmptyList();
  const row = programme => renderProgrammeRow(programme, { saved: Boolean(applications[programme.id]), now });
  if (!grouped) return `<ol class="programme-rows">${list.map(programme => row(programme)).join('')}</ol>`;
  const groups = new Map();
  for (const programme of list) {
    const group = programmeStatus(programme, now).group;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(programme);
  }
  return [...groups.entries()].map(([group, items]) => `<section class="programme-group group-${group}" aria-label="${STATUS_GROUPS[group].label}">
      <h2 class="group-head">${STATUS_GROUPS[group].label} <span class="count">${items.length}</span></h2>
      <ol class="programme-rows">${items.map(row).join('')}</ol>
    </section>`).join('');
}

/* ---------- Timeline ---------- */

const monthLabel = key => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const monthYear = key => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function timelineCells(programme, months, nowKey) {
  const window = applicationWindow(programme);
  const opensKey = window.opens ? monthKey(parseProgrammeDate(window.opens)) : '';
  const closesKey = window.closes ? monthKey(parseProgrammeDate(window.closes)) : '';
  const first = opensKey || closesKey;
  // Rolling programmes run on; a confirmed opening with no published close shows only its month, fading out.
  const rolling = programme.dateStatus === 'rolling';
  const last = closesKey || (rolling ? months[months.length - 1] : opensKey);
  const fades = !closesKey && !rolling;
  return months.map(key => {
    const inside = first && key >= first && key <= last;
    const classes = ['tl-cell'];
    if (key === nowKey) classes.push('is-now');
    if (inside) classes.push('in-window', `is-${window.certainty}`);
    if (inside && fades && key === last) classes.push('is-open-ended');
    let mark = '';
    if (key === opensKey) mark += '<span class="tl-mark tl-open" title="Opens"></span>';
    if (key === closesKey) mark += '<span class="tl-mark tl-close" title="Closes"></span>';
    return `<span class="${classes.join(' ')}">${mark}</span>`;
  }).join('');
}

function windowSentence(programme, now) {
  const window = applicationWindow(programme);
  const status = programmeStatus(programme, now);
  const parts = [];
  if (window.opens) parts.push(`opens ${isMonthOnly(window.opens) ? monthYear(window.opens) : formatProgrammeDate(window.opens)}`);
  if (window.closes) parts.push(`closes ${isMonthOnly(window.closes) ? monthYear(window.closes) : formatProgrammeDate(window.closes)}`);
  const certainty = window.certainty === 'expected' ? 'Expected, not confirmed: ' : '';
  return `${certainty}${parts.join(', ') || 'no dates'}. ${status.label}.`;
}

export function renderProgrammeTimeline(list, { now = new Date() } = {}) {
  const months = timelineMonths(now);
  const nowKey = monthKey(Date.UTC(now.getFullYear(), now.getMonth(), 1));
  const inRange = programme => {
    const window = applicationWindow(programme);
    if (window.certainty === 'unknown' || (!window.opens && !window.closes)) return false;
    const first = (window.opens || window.closes).slice(0, 7);
    const last = (window.closes || (programme.dateStatus === 'rolling' ? months[months.length - 1] : window.opens)).slice(0, 7);
    return last >= months[0] && first <= months[months.length - 1];
  };
  const dated = list.filter(inRange);
  const undated = list.length - dated.length;
  const sorted = [...dated].sort((a, b) => {
    const start = programme => parseProgrammeDate(applicationWindow(programme).opens || applicationWindow(programme).closes);
    return start(a) - start(b) || a.company.localeCompare(b.company);
  });
  const header = months.map(key => `<span class="tl-month${key === nowKey ? ' is-now' : ''}"${key === nowKey ? ' aria-current="date"' : ''}>${monthLabel(key)}${key.endsWith('-01') || key === months[0] ? `<span class="tl-year">${key.slice(0, 4)}</span>` : ''}</span>`).join('');
  const rows = sorted.map(programme => `<li class="tl-row" data-timeline-row="${programme.id}">
      <a class="tl-label" href="${programmeHref(programme)}"><span class="tl-company">${escapeHtml(programme.company)}</span><span class="tl-name">${escapeHtml(programme.programmeName)}</span></a>
      <span class="visually-hidden">${escapeHtml(windowSentence(programme, now))}</span>
      <span class="tl-cells" aria-hidden="true">${timelineCells(programme, months, nowKey)}</span>
    </li>`).join('');
  const legend = `<ul class="tl-legend" aria-label="Key">
      <li><span class="tl-swatch is-confirmed"></span>Application window (confirmed)</li>
      <li><span class="tl-swatch is-expected"></span>Expected, from last year's timing</li>
      <li><span class="tl-swatch is-open-ended"></span>Opens, no closing date published</li>
      <li><span class="tl-mark tl-open"></span>Opens</li>
      <li><span class="tl-mark tl-close"></span>Closes</li>
    </ul>`;
  const note = undated ? `<p class="tl-note">${plural(undated, 'programme')} in this view ${undated === 1 ? 'has' : 'have'} no published dates or ${undated === 1 ? 'falls' : 'fall'} outside these months, so ${undated === 1 ? 'it is' : 'they are'} not on the timeline. Switch to the list to see ${undated === 1 ? 'it' : 'them'}.</p>` : '';
  if (!sorted.length) return `${renderEmptyList()}${note}`;
  return `${legend}
    <div class="timeline" tabindex="0" role="region" aria-label="Application timeline, ${monthYear(months[0])} to ${monthYear(months[months.length - 1])}, scrolls sideways">
      <div class="tl-head"><span class="tl-label-head">Programme</span><span class="tl-months">${header}</span></div>
      <ol class="tl-rows">${rows}</ol>
    </div>${note}`;
}

/* ---------- A programme's page ---------- */

function fact(label, value, extra = '') {
  return `<div class="fact"><dt>${label}</dt><dd>${value || '<span class="not-found">Not published</span>'}${extra}</dd></div>`;
}

function nextRoundFact(programme) {
  const label = nextRoundLabel(programme);
  if (!label) return '';
  return fact('Next round', `<span class="expected-text">Expected: ${escapeHtml(label)}</span>`, `<p class="fact-note">Not confirmed. ${escapeHtml(programme.expectedWindow.basis)}</p>`);
}

function dateFacts(programme, status) {
  return currentDateFacts(programme, status) + nextRoundFact(programme);
}

function currentDateFacts(programme, status) {
  if (programme.dateStatus === 'expected') {
    return fact('Dates', `<span class="expected-text">${escapeHtml(expectedLabel(programme))}</span>`, `<p class="fact-note">Not confirmed for this cycle. ${escapeHtml(programme.expectedWindow.basis)}</p>`);
  }
  if (programme.dateStatus === 'rolling') {
    return fact('Opens', programme.opensDate ? formatProgrammeDate(programme.opensDate) : '') + fact('Closes', 'Rolling: no fixed deadline');
  }
  const monthNote = value => (isMonthOnly(value) ? '<p class="fact-note">Month only: the company hasn\'t given the day.</p>' : '');
  return fact('Opens', programme.opensDate ? formatProgrammeDate(programme.opensDate) : '', monthNote(programme.opensDate))
    + fact('Closes', programme.closesDate ? formatProgrammeDate(programme.closesDate) : '', monthNote(programme.closesDate));
}

const PLACEMENT_DEGREE_TEXT = {
  required: 'Yes: the placement must be part of your degree',
  'not required': 'No',
  'not stated': 'Not stated',
};

const INTERNATIONAL_TEXT = { yes: 'Yes (stated)', no: 'No (stated)', 'not stated': 'Not stated' };

function renderEligibility(programme) {
  const { eligibility } = programme;
  const years = eligibility.yearGroups.length ? eligibility.yearGroups.map(key => YEAR_GROUPS[key]).join(', ') : '';
  return `<section class="detail-section" aria-labelledby="eligibility-title">
    <h2 class="detail-title" id="eligibility-title">${icon('graduation-cap')}Who can apply</h2>
    ${eligibility.summary ? `<p class="detail-lead">${escapeHtml(eligibility.summary)}</p>` : '<p class="detail-lead not-found">The page doesn\'t say who can apply.</p>'}
    <dl class="facts">
      ${fact('Year of study', escapeHtml(years))}
      ${fact('Subjects', escapeHtml(eligibility.subjects))}
      ${fact('Must be part of your degree', PLACEMENT_DEGREE_TEXT[eligibility.placementDegree])}
    </dl>
  </section>`;
}

function renderRightToWork(programme) {
  return `<section class="detail-section" aria-labelledby="rtw-title">
    <h2 class="detail-title" id="rtw-title">${icon('globe')}Right to work and visas</h2>
    <dl class="facts">
      ${fact('What the page says', escapeHtml(programme.rightToWork))}
      ${fact('International students eligible', INTERNATIONAL_TEXT[programme.internationalEligible])}
    </dl>
    <p class="detail-note">On a Student visa, a placement that is an assessed part of your degree is treated differently from other work. <a href="#/programmes/guide/visas">Read the right-to-work notes</a></p>
  </section>`;
}

function renderSteps(programme) {
  if (!programme.applicationSteps.length) return '';
  return `<section class="detail-section" aria-labelledby="steps-title">
    <h2 class="detail-title" id="steps-title">${icon('file-text')}How to apply</h2>
    <ol class="steps">${programme.applicationSteps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol>
    <p class="detail-note"><a href="#/programmes/guide/stages">What each stage involves</a></p>
  </section>`;
}

export function renderApplicationControls(programme, entry) {
  if (!entry) {
    return `<p class="application-hint">Save it to track your stage, the date and notes in <a href="#/tracker/programmes">My list</a>.</p>`;
  }
  const options = STAGES.map(stage => `<option value="${stage.key}"${stage.key === entry.stage ? ' selected' : ''}>${stage.label}</option>`).join('');
  return `<label class="visually-hidden" for="stage-${programme.id}">Stage</label>
    <select class="input stage-select stage-${entry.stage}" id="stage-${programme.id}" data-stage="${programme.id}">${options}</select>
    <span class="application-changed">${escapeHtml(changedText(entry))}</span>`;
}

function renderStartupLinks(company, links) {
  if (!links.length) return '';
  const items = links.map(({ startup, relation }) => `<li><a href="#/company/${startup.slug}">${escapeHtml(startup.name)}</a><span>${escapeHtml(relation)}</span></li>`).join('');
  return `<section class="detail-section" aria-labelledby="startup-links-title">
    <h2 class="detail-title" id="startup-links-title">${icon('building-2')}Startups linked to ${escapeHtml(company)}</h2>
    <p class="detail-note">From our startup tracker's data. Smaller teams often mean more hands-on work.</p>
    <ul class="startup-links">${items}</ul>
  </section>`;
}

// The main action. When the advert has gone it becomes "<Company> careers", or
// disappears if there is no live page to send people to (see applyTarget).
function applyLink(programme) {
  const url = applyTarget(programme);
  if (!url) return '';
  const label = programme.sourceRemoved ? `${escapeHtml(programme.company)} careers on` : 'Apply on';
  return `<a class="button primary" href="${escapeHtml(url)}" target="_blank" rel="noopener">${label} ${escapeHtml(sourceHost(url))}${icon('external-link')}</a>`;
}

// The employer's early-careers page, where next year's advert will appear.
const careersHubLine = (company, url) => (url
  ? `<p class="detail-note">${icon('briefcase')}${escapeHtml(company)}'s early-careers page: <a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(sourceHost(url))}</a></p>`
  : '');

export function renderProgrammePage(programme, { entry, now = new Date(), siblings = [], startupLinks = [] }) {
  const status = programmeStatus(programme, now);
  const calendar = hasCalendarDates(programme)
    ? `<button class="button" type="button" data-programme-ics="${programme.id}">${icon('calendar')}Add deadline to calendar</button>`
    : `<p class="calendar-note">${icon('calendar')}${escapeHtml(calendarNote(programme))}</p>`;
  const others = siblings.length
    ? `<p class="detail-note"><a href="${programmeCompanyHref(programme.companySlug)}">${plural(siblings.length, 'other programme')} at ${escapeHtml(programme.company)}</a></p>` : '';
  return `<div class="company-band programme-band ${SECTOR_CLASSES[programme.companySector]}">
    <div class="container">
      <a class="back-link" href="#/programmes" data-programmes-back>${icon('arrow-left')}All internships & placements</a>
      <div class="company-head">
        ${renderProgrammeMonogram(programme.company, programme.companySector, 'large')}
        <div class="company-title">
          <p class="programme-kicker"><a href="${programmeCompanyHref(programme.companySlug)}">${escapeHtml(programme.company)}</a></p>
          <h1 class="display" id="programme-title" tabindex="-1">${escapeHtml(programme.programmeName)}</h1>
          <p class="company-tags">${renderTypeChip(programme.type)}${renderSectorChip(programme.companySector)}<span>${escapeHtml(programme.function)}</span>${programme.cycle ? `<span>${escapeHtml(programme.cycle)}</span>` : ''}</p>
        </div>
      </div>
      ${renderFoundNote(programme, { long: true })}
      <div class="deadline-panel tone-${status.tone}">
        ${renderDeadlineBadge(status, 'large')}
        <p class="deadline-panel-date">${escapeHtml(keyDateText(programme, status))}</p>
        ${programme.closesEarly ? `<p class="deadline-panel-early">${icon('clock')}${escapeHtml(programme.closesEarly)}</p>` : ''}
      </div>
      <div class="programme-actions">
        ${applyLink(programme)}
        ${renderSaveButton(programme, Boolean(entry), true)}
        ${calendar}
      </div>
      <div class="application-controls" id="programme-application">${renderApplicationControls(programme, entry)}</div>
    </div>
  </div>
  <div class="container company-body">
    <section class="detail-section" aria-labelledby="facts-title">
      <h2 class="detail-title" id="facts-title">${icon('calendar')}Key facts</h2>
      <dl class="facts">
        ${fact('Application cycle', escapeHtml(programme.cycle))}
        ${dateFacts(programme, status)}
        ${fact('Duration', escapeHtml(programme.duration))}
        ${fact('Starts', escapeHtml(programme.startDate))}
        ${fact('Where', escapeHtml(programme.locations.join('; ')))}
        ${fact('Pay', escapeHtml(programme.pay))}
        ${fact('Places', escapeHtml(programme.places))}
      </dl>
      ${programme.notes ? `<p class="detail-lead">${escapeHtml(programme.notes)}</p>` : ''}
    </section>
    ${renderEligibility(programme)}
    ${renderRightToWork(programme)}
    ${renderSteps(programme)}
    ${renderStartupLinks(programme.company, startupLinks)}
    <section class="detail-section" aria-labelledby="source-title">
      <h2 class="detail-title" id="source-title">${icon('file-text')}Source</h2>
      <p class="source-line"><a href="${escapeHtml(programme.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(sourceHost(programme.sourceUrl))}${icon('external-link')}</a>${programme.moreSources.map(url => ` · <a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(sourceHost(url))}</a>`).join('')}</p>
      ${programme.sourceRemoved ? `<p class="detail-note">${icon('clock')}The advert above was no longer live when we checked on ${formatDay(programme.sourceRemoved)}. The facts here come from it while it was.</p>` : ''}
      ${careersHubLine(programme.company, programme.careersHubUrl)}
      <p class="detail-note">${icon('clock')}Checked ${formatDay(programme.lastVerified)}. Dates change every year: confirm on the company's page before you apply. No acceptance rates are shown because companies don't publish them.</p>
      ${others}
    </section>
    <div class="outreach-slot programme-outreach"></div>
  </div>
  <div class="action-bar" aria-label="Actions">
    ${renderSaveButton(programme, Boolean(entry), true)}
    ${applyTarget(programme) ? `<a class="button primary" href="${escapeHtml(applyTarget(programme))}" target="_blank" rel="noopener" aria-label="Apply on ${escapeHtml(sourceHost(applyTarget(programme)))}">Apply${icon('external-link')}</a>` : ''}
  </div>`;
}

export function renderProgrammeNotFound() {
  return `<div class="container"><div class="empty-state not-found">
    ${stateArt('error')}
    <p class="label">Error 404 · no such programme</p>
    <h1 class="display" tabindex="-1">Programme not found</h1>
    <p>It may have been renamed or removed for a new cycle.</p>
    <p class="empty-actions"><a class="button primary" href="#/programmes">${icon('arrow-left')}All internships & placements</a>
      <button class="button" type="button" data-open-palette>${icon('search')}Search for it</button></p>
  </div></div>`;
}

/* ---------- A company's page ---------- */

export function renderProgrammeCompanyPage(company, { applications, now = new Date(), startupLinks = [], compare }) {
  const programmes = [...company.programmes].sort(compare);
  const rows = programmes.map(programme => renderProgrammeRow(programme, { saved: Boolean(applications[programme.id]), now, headingLevel: 3 })).join('');
  const sources = [...new Set(programmes.map(programme => programme.sourceUrl))];
  return `<div class="company-band programme-band ${SECTOR_CLASSES[company.sector]}">
    <div class="container">
      <a class="back-link" href="#/programmes" data-programmes-back>${icon('arrow-left')}All internships & placements</a>
      <div class="company-head">
        ${renderProgrammeMonogram(company.name, company.sector, 'large')}
        <div class="company-title">
          <h1 class="display" id="programme-company-title" tabindex="-1">${escapeHtml(company.name)}</h1>
          <p class="company-tags">${renderSectorChip(company.sector)}<span>${plural(programmes.length, 'programme')}</span></p>
        </div>
      </div>
    </div>
  </div>
  <div class="container company-body">
    <section class="detail-section" aria-labelledby="company-programmes-title">
      <h2 class="detail-title" id="company-programmes-title">${icon('briefcase')}Programmes</h2>
      <ol class="programme-rows card-list">${rows}</ol>
    </section>
    ${renderStartupLinks(company.name, startupLinks)}
    <section class="detail-section" aria-labelledby="company-sources-title">
      <h2 class="detail-title" id="company-sources-title">${icon('file-text')}Sources</h2>
      <p class="source-line">${sources.map(url => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(sourceHost(url))}</a>`).join(' · ')}</p>
      ${careersHubLine(company.name, programmes[0]?.careersHubUrl)}
    </section>
  </div>`;
}

export function renderProgrammeCompanyNotFound() {
  return `<div class="container"><div class="empty-state">
    ${stateArt('error')}
    <h1 class="display" tabindex="-1">Company not found</h1>
    <a class="button primary" href="#/programmes">${icon('arrow-left')}All internships & placements</a>
  </div></div>`;
}

/* ---------- My list: the applications tab ---------- */

export function renderApplicationRow(programme, entry, now = new Date()) {
  const status = programmeStatus(programme, now);
  const id = `app-note-${programme.id}`;
  return `<li class="tracker-row application-row" data-application-row="${programme.id}">
    <div class="tracker-company">
      ${renderProgrammeMonogram(programme.company, programme.companySector)}
      <div>
        <h2 class="tracker-name"><a href="${programmeHref(programme)}">${escapeHtml(programme.programmeName)}</a></h2>
        <p class="tracker-meta"><span>${escapeHtml(programme.company)}</span>${renderDeadlineBadge(status)}<span>${escapeHtml(keyDateText(programme, status))}</span></p>
      </div>
    </div>
    <div class="tracker-status">
      <label class="visually-hidden" for="stage-row-${programme.id}">Stage for ${escapeHtml(programme.programmeName)}</label>
      <select class="input stage-select stage-${entry.stage}" id="stage-row-${programme.id}" data-stage="${programme.id}">${STAGES.map(stage => `<option value="${stage.key}"${stage.key === entry.stage ? ' selected' : ''}>${stage.label}</option>`).join('')}</select>
      <p class="tracker-changed"><span data-stage-changed>${escapeHtml(changedText(entry))}</span></p>
    </div>
    <div class="tracker-note">
      <label class="visually-hidden" for="${id}">Note on ${escapeHtml(programme.programmeName)}</label>
      <textarea class="input note-input" id="${id}" data-application-note="${programme.id}" rows="2" maxlength="2000" placeholder="Note: test dates, who you spoke to…">${escapeHtml(entry.note)}</textarea>
    </div>
    <div class="tracker-star">${renderSaveButton(programme, true)}</div>
  </li>`;
}

export function renderApplicationsView(programmes, applications, { now = new Date() } = {}) {
  const count = `<p class="tracker-count" id="applications-count">${plural(programmes.length, 'programme')} saved</p>`;
  if (!programmes.length) {
    return `${count}<div class="empty-state">
      ${stateArt('empty')}
      <h2>No programmes saved yet</h2>
      <p>Save internships and placements to track each application, from interested to offer.</p>
      <a class="button primary" href="#/programmes">${icon('arrow-left')}Browse internships & placements</a>
    </div>`;
  }
  const counts = Object.fromEntries(STAGES.map(stage => [stage.key, 0]));
  for (const programme of programmes) counts[applications[programme.id].stage] += 1;
  const summary = `<ul class="tracker-summary" aria-label="Your applications so far">${STAGES.map(stage => `<li class="stage-${stage.key}"><span class="summary-count">${counts[stage.key]}</span>${STAGE_LABELS[stage.key]}</li>`).join('')}</ul>`;
  return `${count}${summary}<ol class="tracker-rows">${programmes.map(programme => renderApplicationRow(programme, applications[programme.id], now)).join('')}</ol>`;
}
