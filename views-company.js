// A company's own page (#/company/<slug>): header with the three figures, then
// About, Funding, People, Estimates and Write my email (the Outreach coach,
// mounted into #outreach-slot by app-outreach.js).

import { MONTHLY_SPEND_PER_PERSON, stageLabel } from './model.js';
import { capitalise, escapeHtml, formatDate, formatUsd, groupDigits, sourceHost, specimenLabel } from './format.js';
import { icon } from './icons.js';
import { SPECIMENS, specimen, stateArt } from './illustrations.js';
import {
  placeLabel, renderFieldChip, renderMonogram, renderStarButton, renderConfidenceMarker,
  renderInternPoints, signed, teamRange, renderStatusSelect, renderFollowUpBadge, renderNewBadge, renderOpenBadge,
} from './ui.js';
import { updatedLabel } from './freshness.js';
import { renderOpeningDetails } from './app-founder.js';
import { canReport } from './outcomes-model.js';
import { blankEntry, formatDay } from './tracker.js';

// "12 (published)" or "~5–10 (est.)".
export function teamSizeLabel(company) {
  const { team } = company.estimate;
  return team.known != null ? `${company.teamSize} (published)` : `~${teamRange(team)} (est.)`;
}

function teamSizeNote(company) {
  const { estimate } = company;
  if (estimate.team.known != null) return `Our model would estimate ${teamRange(estimate.team)}`;
  const money = estimate.amountAssumed
    ? `${formatUsd(estimate.amountUsed)}, typical for the stage (amount not public)`
    : `${formatUsd(estimate.amountUsed)} raised`;
  return `From ${money}, at $${MONTHLY_SPEND_PER_PERSON / 1000}k per person a month over 18–30 months`;
}

const DIRECTORS_PREFIX = 'Directors (Companies House): ';
const COMPANIES_HOUSE = 'https://find-and-update.company-information.service.gov.uk/company/';

const note = text => (text ? `<span class="fact-note">${escapeHtml(text)}</span>` : '');

// "(source: startuphub.ai)" under a link whose source is another page.
const sourceNote = (url, source) => (source && source !== url
  ? `<span class="fact-note">${externalLink(source, `Source: ${sourceHost(source)}`)}</span>` : '');
export const externalLink = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

function renderPlace(company) {
  const city = company.city && company.city !== 'UK' ? company.city : '';
  const parts = city === company.region ? [city] : [city, company.region].filter(Boolean);
  return escapeHtml(parts.join(', ') || 'Not stated') + note(company.locationNote);
}

// One link per source, named by site; repeats of a site are numbered.
function renderSources(urls) {
  const seen = new Map();
  const links = urls.map(url => {
    const host = sourceHost(url);
    const count = (seen.get(host) || 0) + 1;
    seen.set(host, count);
    const repeated = urls.filter(other => sourceHost(other) === host).length > 1;
    return `<li>${externalLink(url, repeated ? `${host} (${count})` : host)}</li>`;
  });
  return `<ul class="source-links">${links.join('')}</ul>`;
}

const renderFacts = facts => `<dl class="facts">${facts.filter(Boolean)
  .map(([term, detail]) => `<div><dt>${term}</dt><dd>${detail}</dd></div>`).join('')}</dl>`;

/* ---------- Sections ---------- */

function renderSection(id, title, body, extraClass = '') {
  return `<section class="panel ${extraClass}" aria-labelledby="section-${id}">
      <h2 class="section-title" id="section-${id}">${title}</h2>
      ${body}
    </section>`;
}

function renderAbout(company) {
  const sources = [company.sourceUrl, ...(company.moreSources || [])];
  return renderSection('about', 'About', `${company.statusNote ? `<p class="notice">${escapeHtml(company.statusNote)}</p>` : ''}
      <p class="about-description">${escapeHtml(company.description)}</p>
      ${renderFacts([
        ['Location', renderPlace(company)],
        company.origin && ['Origin', escapeHtml(company.origin)],
        ['Founded', escapeHtml(company.founded || 'Not stated')],
        company.companyNumber && ['Companies House', `<span class="mono">${externalLink(COMPANIES_HOUSE + company.companyNumber, groupDigits(company.companyNumber))}</span>`],
        ['Team size', escapeHtml(teamSizeLabel(company)) + note(teamSizeNote(company))],
        company.hiringSignal && ['Hiring', escapeHtml(company.hiringSignal)],
        company.careersUrl && ['Careers', externalLink(company.careersUrl, sourceHost(company.careersUrl)) + sourceNote(company.careersUrl, company.careersSource)],
        company.website && ['Website', externalLink(company.website, sourceHost(company.website)) + sourceNote(company.website, company.websiteSource)],
        [sources.length > 1 ? 'Sources' : 'Source', renderSources(sources)],
      ])}`, 'about');
}

function renderFunding(company) {
  return renderSection('funding', 'Funding', renderFacts([
    ['Latest round', escapeHtml(company.latestRound || 'Not stated') + note(formatDate(company.roundDate, 'Date not stated'))],
    ['Stage', stageLabel(company.stage)],
    ['Total raised', escapeHtml(company.totalRaised || 'Not stated')],
    ['Investors', escapeHtml(company.investors || 'Not stated')],
    company.grants && ['Grants', escapeHtml(company.grants)],
  ]), 'funding');
}

function renderPeople(company) {
  if (!company.leaders) return renderSection('people', 'People', '<p class="muted">Not found in public sources yet.</p>', 'people');
  const fromRegister = company.leaders.startsWith(DIRECTORS_PREFIX);
  const people = fromRegister ? company.leaders.slice(DIRECTORS_PREFIX.length) : company.leaders;
  return renderSection('people', 'People', `<p class="people-list">${escapeHtml(people)}</p>
      <p class="fact-note">${fromRegister ? 'Directors, from Companies House' : 'Founders and leaders, as published'}</p>`, 'people');
}

/* ---------- Estimates ---------- */

// What the confidence score rests on: each input, published or not.
const CONFIDENCE_INPUTS = {
  amount: 'Funding amount', date: 'Funding date', team: 'Team size', hiring: 'Hiring news', founded: 'Founding year',
};

function renderConfidenceInputs(company) {
  const rows = company.estimate.confidenceParts.filter(part => CONFIDENCE_INPUTS[part.key]).map(part => {
    const known = part.points > 0;
    const label = part.key === 'date' && known && part.points < part.max ? 'Funding date (year only)' : CONFIDENCE_INPUTS[part.key];
    return `<div class="${known ? 'known' : 'unknown'}"><dt>${icon(known ? 'check' : 'x', 'icon check-mark')}${label}`
      + `<span class="visually-hidden">${known ? ', published' : ', not published'}</span></dt><dd>${signed(part.points)}</dd></div>`;
  }).join('');
  return `<dl class="points inputs"><div><dt>Starting point</dt><dd>+10</dd></div>${rows}</dl>`;
}

function renderPotentialPoints(company) {
  return `<dl class="points">${company.estimate.potentialParts
    .map(part => `<div><dt>${escapeHtml(part.label)}</dt><dd>${part.points}<span class="points-max"> / ${part.max}</span></dd></div>`).join('')}</dl>`;
}

function renderEstimates(company) {
  const { estimate } = company;
  return renderSection('estimates', 'Estimates', `<div class="estimate-columns">
      <div class="estimate">
        <h3 class="estimate-subhead">Why ${estimate.internChance}%</h3>
        ${renderInternPoints(company)}
        <p class="estimate-link"><a href="#/method/internship">How we estimate this</a></p>
      </div>
      <div class="estimate">
        <h3 class="estimate-subhead">Potential: public signals of momentum</h3>
        ${renderPotentialPoints(company)}
      </div>
      <div class="estimate">
        <h3 class="estimate-subhead">Confidence: what's published</h3>
        ${renderConfidenceInputs(company)}
      </div>
    </div>`, 'estimates-panel');
}

/* ---------- Write my email ---------- */

/* ---------- Header ---------- */

// The three figures as a ruled readout: internship chance in the signal colour,
// then potential and confidence, each with its range or scale underneath.
function renderReadoutCell(label, value, caption, extraClass = '') {
  return `<div class="readout-cell ${extraClass}">
      <dt>${label}</dt>
      <dd><span class="readout-value">${value}</span><span class="readout-caption">${caption}</span></dd>
    </div>`;
}

function renderStats(company) {
  const { estimate } = company;
  return `<dl class="readout" aria-label="Estimates">
      ${renderReadoutCell('Internship chance', `${estimate.internChance}%`,
        `Likely ${estimate.internLow}–${estimate.internHigh}% ${renderConfidenceMarker(estimate.confidenceLabel)}`, 'main')}
      ${renderReadoutCell('Potential', `${estimate.potential}<small>/100</small>`, 'Public signals of momentum')}
      ${renderReadoutCell('Confidence', `${estimate.confidence}<small>/100</small>`, `${capitalise(estimate.confidenceLabel)}: how much is published`)}
    </dl>`;
}

// The specimen tile: the field-stained monogram with its label, like a sample
// tube. It tilts a few degrees under a fine pointer (motion.js setupTilt).
function renderSpecimenTile(company) {
  return `<div class="specimen-tile" data-tilt>
      ${renderMonogram(company, 'large')}
      <p class="specimen">${escapeHtml(specimenLabel(company))}</p>
    </div>`;
}

// Website, careers and LinkedIn, each only when we have a confirmed link (every
// one has a source; see the About section and research/websites/).
export function renderCompanyLinks(company) {
  const links = [
    [company.website, 'globe', 'Website'],
    [company.careersUrl, 'briefcase', 'Careers'],
    [company.linkedin, 'linkedin', 'LinkedIn'],
  ].filter(([url]) => url);
  if (!links.length) return '';
  return `<ul class="company-links" aria-label="Links">${links.map(([url, name, label]) => `<li>
      <a class="link-chip" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="${escapeHtml(sourceHost(url))}">${icon(name)}${label}</a></li>`).join('')}</ul>`;
}

const renderBackLink = href => `<a class="back-link" href="${escapeHtml(href)}">${icon('arrow-left')}All companies</a>`;

// Shortlisted: the outreach status menu and when it last changed. Otherwise a hint.
export function renderCompanyOutreach(company, starred, entry) {
  if (!starred) return '<p class="outreach-hint">Shortlist it to track your outreach.</p>';
  const current = entry || blankEntry();
  const changed = current.changed ? `Set ${formatDay(current.changed)}` : 'Not changed yet';
  return `<div class="outreach-line">${renderStatusSelect(company, current)}${renderFollowUpBadge(current)}</div>
    <p class="outreach-hint">${changed} · <a href="#/tracker">Notes in My list</a>${canReport(current) ? ` · <a href="#/company/${escapeHtml(company.slug)}?report=1" data-open-report>Report what happened</a>` : ''}</p>`;
}

export function renderCompanyPage(company, { starred, entry, backHref }) {
  return `<div class="company-band field-${company.field}">
      <div class="container">
        ${renderBackLink(backHref)}
        <header class="company-head">
          ${renderSpecimenTile(company)}
          <div class="company-title">
            <h1 class="display" id="company-title" tabindex="-1">${escapeHtml(company.name)}</h1>
            <p class="company-tags">${renderNewBadge(company)}${renderFieldChip(company.field)}<span>${escapeHtml(placeLabel(company))}</span><span>${stageLabel(company.stage)}</span></p>
            ${renderOpenBadge(company)}
            ${renderCompanyLinks(company)}
            <p class="company-updated updated">${icon('clock')}${updatedLabel(company)} · <a class="claim-link" href="#/manage/${escapeHtml(company.slug)}">Is this your company? Update it</a></p>
          </div>
          ${SPECIMENS[company.field] ? `<div class="company-specimen" aria-hidden="true">${specimen(company.field)}</div>` : ''}
          <div class="company-actions">
            ${renderStarButton(company, starred, true)}
            <div class="company-outreach" id="company-outreach">${renderCompanyOutreach(company, starred, entry)}</div>
          </div>
        </header>
        ${renderStats(company)}
      </div>
    </div>
    <div class="container company-sections">
      ${renderOpeningDetails(company)}
      ${renderAbout(company)}
      ${renderFunding(company)}
      ${renderPeople(company)}
      <div id="company-events"></div>
      ${renderEstimates(company)}
      <div class="outreach-slot" id="outreach-slot"></div>
      <div id="company-outcomes" class="company-outcomes"></div>
    </div>
    <div class="action-bar" aria-label="Actions">
      ${renderStarButton(company, starred, true)}
      <a class="button primary" href="#outreach-builder" data-jump-email>${icon('send')}Write email</a>
    </div>`;
}

export function renderCompanyNotFound(backHref) {
  return `<div class="container">
      ${renderBackLink(backHref)}
      <div class="empty-state not-found">
        ${stateArt('error')}
        <p class="label">Error 404 · no such company</p>
        <h1 class="display" id="company-title" tabindex="-1">Company not found</h1>
        <p>No company has this address. It may have been renamed or taken off the list.</p>
        <p class="empty-actions"><a class="button primary" href="${escapeHtml(backHref)}">${icon('arrow-left')}All companies</a>
          <button class="button" type="button" data-open-palette>${icon('search')}Search for it</button></p>
      </div>
    </div>`;
}
