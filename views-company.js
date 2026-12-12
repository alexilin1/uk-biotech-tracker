// A company's own page (#/company/<slug>): header with the three figures, then
// About, Funding, People, Estimates and Write my email.

import { MONTHLY_SPEND_PER_PERSON, stageLabel } from './model.js';
import { escapeHtml, formatDate, formatUsd, sourceHost } from './format.js';
import { icon } from './icons.js';
import {
  placeLabel, renderFieldChip, renderMonogram, renderStarButton, renderConfidenceMarker,
  renderInternPoints, signed, teamRange, renderStatusSelect, renderFollowUpBadge, renderNewBadge, renderOpenBadge,
} from './ui.js';
import { updatedLabel } from './freshness.js';
import { renderOpeningDetails } from './app-founder.js';
import { canReport } from './outcomes-model.js';
import { blankEntry, formatDay } from './tracker.js';
import { OFFERS, DEFAULT_OFFER, HOOK_MAX_LENGTH } from './email.js';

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
        company.companyNumber && ['Companies House', externalLink(COMPANIES_HOUSE + company.companyNumber, company.companyNumber)],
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

const TIPS = `<ul class="tips">
  <li>Write to a founder directly: teams this small rarely run intern schemes.</li>
  <li>Pick what you can offer, and add one line on something you've actually done.</li>
  <li>Suggest something small, such as a 4–8 week summer project or part-time work in term.</li>
  <li>In the UK, interns doing real work must usually be paid at least the minimum wage. Don't offer to work for free.</li>
</ul>`;

function renderSenderField(id, label, value, extra = '') {
  return `<div class="sender-field"><label for="${id}">${label}</label><input class="input" id="${id}" value="${escapeHtml(value || '')}" autocomplete="off"${extra}></div>`;
}

// "Dr Jane Smith, Mr. Ali Khan (founders)" -> its names, without titles' dots tripping the split.
function leaderNames(company) {
  const fromRegister = company.leaders.startsWith(DIRECTORS_PREFIX);
  const text = fromRegister ? company.leaders.slice(DIRECTORS_PREFIX.length) : company.leaders;
  return { fromRegister, names: text.split(/,\s*|\s+and\s+/).map(name => name.trim()).filter(Boolean) };
}

function renderContactLink(url, label, source) {
  if (!url) return `<li class="contact-missing">${label}: <span>Not found in public sources yet</span></li>`;
  const sourceLink = source && source !== url ? ` <span class="fact-note">(${externalLink(source, `source: ${sourceHost(source)}`)})</span>` : '';
  return `<li>${icon('external-link')}<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${label}</a>${sourceLink}</li>`;
}

// Founders and leaders from the data, and public pages to find them on.
// Never an email address: none are guessed or listed.
function renderWhoToEmail(company) {
  let people = '<p class="muted">No founders or directors named in public sources yet.</p>';
  if (company.leaders) {
    const { fromRegister, names } = leaderNames(company);
    people = `<ul class="contact-people">${names.map(name => `<li>${escapeHtml(name)}</li>`).join('')}</ul>
      <p class="fact-note">${fromRegister
        ? 'Directors listed on Companies House. Founders are usually the best people to write to.'
        : 'Founders and leaders, as published.'} ${externalLink(company.sourceUrl, `Source: ${sourceHost(company.sourceUrl)}`)}</p>`;
  }
  const links = [
    renderContactLink(company.website, 'Company website', company.websiteSource),
    renderContactLink(company.linkedin, 'LinkedIn company page', company.linkedinSource),
    company.careersUrl ? renderContactLink(company.careersUrl, 'Careers page', company.careersSource) : '',
    company.companyNumber
      ? renderContactLink(`${COMPANIES_HOUSE}${company.companyNumber}/officers`, 'Directors on Companies House')
      : '',
  ].join('');
  return `<div class="who-to-email">
      <h3 class="estimate-subhead">Who to email</h3>
      ${people}
      <ul class="contact-links">${links}</ul>
      <p class="fact-note">We don't list or guess email addresses. Use the contact address on the company's own website, or message a founder on LinkedIn.</p>
    </div>`;
}

function renderOfferPicker(selected) {
  const current = OFFERS[selected] ? selected : DEFAULT_OFFER;
  const options = Object.entries(OFFERS).map(([key, offer]) => `<label class="offer-option">
      <input type="radio" name="offer" value="${key}"${key === current ? ' checked' : ''}><span>${offer.label}</span>
    </label>`).join('');
  return `<fieldset class="offer-picker"><legend>What can you offer?</legend><div class="offer-options">${options}</div></fieldset>`;
}

function renderEmail(company, sender) {
  return renderSection('email', 'Write my email', `<div class="email-layout">
      <div class="email-intro">${TIPS}${renderWhoToEmail(company)}</div>
      <div class="email-form">
        ${renderOfferPicker(sender.offer)}
        <div class="sender-fields">
          ${renderSenderField('sender-name', 'Your name', sender.name)}
          ${renderSenderField('sender-course', 'Your course', sender.course)}
          ${renderSenderField('sender-university', 'Your university', sender.uni)}
        </div>
        <div class="sender-field hook-field">
          <label for="sender-hook">Your one-line hook</label>
          <input class="input" id="sender-hook" value="${escapeHtml(sender.hook || '')}" maxlength="${HOOK_MAX_LENGTH}" autocomplete="off" aria-describedby="hook-hint" placeholder="I've done…">
          <p class="fact-note" id="hook-hint">Something you've actually done, e.g. “I ran Western blots in my summer project”.</p>
        </div>
        <label class="visually-hidden" for="email-draft">Email draft</label>
        <textarea class="email-draft" id="email-draft"></textarea>
        <div class="actions">
          <button class="button primary" id="copy-email" type="button">${icon('copy')}Copy email</button>
          <p class="word-count" id="email-words"></p>
          <p class="form-message" id="copy-message" aria-live="polite">Fill in anything still in brackets.</p>
        </div>
      </div>
    </div>`, 'email');
}

/* ---------- Header ---------- */

// A ring that fills to the value (0–100). Its stroke animates in from empty; see styles.css.
function renderRing(value, kind) {
  return `<svg class="ring ring-${kind}" viewBox="0 0 44 44" aria-hidden="true" focusable="false">
      <circle class="ring-track" cx="22" cy="22" r="19" pathLength="100"></circle>
      <circle class="ring-value" cx="22" cy="22" r="19" pathLength="100" style="--ring-offset: ${100 - Math.max(0, Math.min(100, value))}"></circle>
    </svg>`;
}

function renderStat(label, value, caption, ring, extraClass = '') {
  return `<div class="stat ${extraClass}">
      ${ring}
      <div class="stat-text">
        <p class="stat-label">${label}</p>
        <p class="stat-value">${value}</p>
        <p class="stat-caption">${caption}</p>
      </div>
    </div>`;
}

function renderStats(company) {
  const { estimate } = company;
  return `<div class="stats">
      ${renderStat('Internship chance', `${estimate.internChance}%`,
        `Likely ${estimate.internLow}–${estimate.internHigh}% ${renderConfidenceMarker(estimate.confidenceLabel)}`,
        renderRing(estimate.internChance, 'brand'), 'main')}
      ${renderStat('Potential', estimate.potential, 'Out of 100', renderRing(estimate.potential, 'potential'))}
      ${renderStat('Confidence', estimate.confidence, `Out of 100 · ${estimate.confidenceLabel}`, renderRing(estimate.confidence, 'confidence'))}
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

export function renderCompanyPage(company, { sender, starred, entry, backHref }) {
  return `<div class="company-band field-${company.field}">
      <div class="container">
        ${renderBackLink(backHref)}
        <header class="company-head">
          ${renderMonogram(company, 'large')}
          <div class="company-title">
            <h1 class="display" id="company-title" tabindex="-1">${escapeHtml(company.name)}</h1>
            <p class="company-tags">${renderNewBadge(company)}${renderFieldChip(company.field)}<span>${escapeHtml(placeLabel(company))}</span><span>${stageLabel(company.stage)}</span></p>
            ${renderOpenBadge(company)}
            ${renderCompanyLinks(company)}
            <p class="company-updated updated">${icon('clock')}${updatedLabel(company)} · <a class="claim-link" href="#/manage/${escapeHtml(company.slug)}">Is this your company? Update it</a></p>
          </div>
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
      ${renderEmail(company, sender)}
      <div id="company-outcomes" class="company-outcomes"></div>
    </div>`;
}

export function renderCompanyNotFound(backHref) {
  return `<div class="container">
      ${renderBackLink(backHref)}
      <div class="page-head">
        <h1 class="display" id="company-title" tabindex="-1">Company not found</h1>
        <p class="page-intro">No company has this address. It may have been renamed or taken off the list.</p>
      </div>
    </div>`;
}
