// Render functions: each takes data and returns an HTML string. No state, no events.

import { FIELDS, CARTA_TEAM, MONTHLY_SPEND_PER_PERSON, stageLabel } from './model.js';
import { escapeHtml, formatDate, formatUsd, plural, percent, capitalise, sourceHost, initials } from './format.js';

export const fieldLabel = company => FIELDS[company.field].label;

// Stages in reading order, with "not stated" last.
export const STAGE_ORDER = ['Pre-seed', 'Seed', 'Series A', 'Grant', 'Early'];

// "UK" in the data means the source names no city.
export const placeLabel = company => (company.city && company.city !== 'UK' ? company.city : 'City not stated');

const fieldDot = field => `<span class="dot field-${field}" aria-hidden="true"></span>`;

export function teamRange(team) {
  if (team.low === team.high) return `${team.low}${team.low === team.cap ? '+' : ''}`;
  return `${team.low}–${team.high}`;
}

/* ---------- Company list ---------- */

const STAR_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="star-fill" d="M10 2.6l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 7.9l5-.7z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';

export const companyHref = company => `#/company/${company.slug}`;

export const starTitle = starred => (starred ? 'Remove from shortlist' : 'Add to shortlist');

// A toggle: its name stays the same and aria-pressed carries the state.
// The labelled version, with visible text, is used on the company page.
export function renderStarButton(company, starred, labelled = false) {
  const name = labelled ? '' : ` aria-label="Shortlist ${escapeHtml(company.name)}"`;
  const text = labelled ? '<span>Shortlist</span>' : '';
  return `<button class="star-button${labelled ? ' labelled' : ''}" type="button" data-star="${company.slug}" aria-pressed="${starred}"${name} title="${starTitle(starred)}">${STAR_ICON}${text}</button>`;
}

export function renderMonogram(company) {
  return `<span class="monogram field-${company.field}" aria-hidden="true">${escapeHtml(initials(company.name))}</span>`;
}

/* ---------- Figures: internship chance, potential, confidence ---------- */

// A thin 0–100 bar, so figures compare at a glance down the list.
export function renderBar(value) {
  return '<svg class="figure-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">'
    + `<rect class="bar-track" width="100" height="4"/><rect class="bar-value" width="${Math.max(0, Math.min(100, value))}" height="4"/></svg>`;
}

const CONFIDENCE_LEVELS = { low: 1, medium: 2, high: 3 };

// Three steps, filled up to the confidence level.
export function renderConfidenceMarker(level) {
  const filled = CONFIDENCE_LEVELS[level];
  const steps = [0, 1, 2].map(step => `<rect class="${step < filled ? 'on' : 'off'}" x="${step * 4}" y="${6 - step * 3}" width="3" height="${4 + step * 3}"/>`).join('');
  return `<svg class="confidence-marker" viewBox="0 0 11 10" role="img" aria-label="${capitalise(level)} confidence"><title>${capitalise(level)} confidence</title>${steps}</svg>`;
}

const signed = points => (points > 0 ? `+${points}` : `${points}`);

// The model labels the team factor "Team of about N"; say where N comes from.
function factorLabel(company, factor) {
  if (factor.key !== 'team') return factor.label;
  const { team } = company.estimate;
  return team.known != null ? `Published team of ${company.teamSize}` : `Estimated team of about ${team.mid}`;
}

function renderInternFigure(company) {
  const { estimate } = company;
  return `<div class="figure-line">
      <button class="why-button figure-value main" type="button" data-why="${company.slug}" aria-describedby="tooltip" aria-label="Internship chance ${estimate.internChance}%, likely ${estimate.internLow} to ${estimate.internHigh}%">${estimate.internChance}%</button>
      <span class="figure-range" aria-hidden="true">${estimate.internLow}–${estimate.internHigh}%</span>
      ${renderConfidenceMarker(estimate.confidenceLabel)}
    </div>
    ${renderBar(estimate.internChance)}`;
}

export function renderCompanyRow(company, starred) {
  const { estimate } = company;
  return `<li class="company-row">
    <div class="company-cell">
      ${renderMonogram(company)}
      <div class="company-text">
        <h2 class="company-name"><a class="company-open" href="${companyHref(company)}">${escapeHtml(company.name)}</a></h2>
        <p class="company-description">${escapeHtml(company.description)}</p>
      </div>
    </div>
    <div class="cell-stack place-cell">
      <span class="field-label">${fieldDot(company.field)}${fieldLabel(company)}</span>
      <span class="secondary">${escapeHtml(placeLabel(company))} · ${stageLabel(company.stage)}</span>
    </div>
    <div class="cell-stack round-cell">
      <span>${escapeHtml(company.latestRound || 'Not stated')}</span>
      <span class="secondary">${formatDate(company.roundDate, 'Date not stated')}</span>
    </div>
    <div class="figures">
      <div class="figure-cell intern-cell"><span class="mobile-label">Internship chance</span>${renderInternFigure(company)}</div>
      <div class="figure-cell potential-cell"><span class="mobile-label">Potential</span><span class="figure-value">${estimate.potential}</span>${renderBar(estimate.potential)}</div>
      <div class="figure-cell confidence-cell"><span class="mobile-label">Confidence</span><span class="figure-value">${estimate.confidence}</span>${renderBar(estimate.confidence)}</div>
    </div>
    <div class="star-cell">${renderStarButton(company, starred)}</div>
  </li>`;
}

const LIST_HEAD = `<div class="list-head" aria-hidden="true">
  <span>Company</span><span>Field and place</span><span class="round-head">Latest round</span>
  <span class="figure-head">Internship chance</span><span class="figure-head">Potential</span><span class="figure-head">Confidence</span><span></span>
</div>`;

export function renderCompanyList(list, shortlist) {
  if (!list.length) {
    return '<p class="empty-state">No companies match. Try a shorter search or clear a filter.</p>';
  }
  return `${LIST_HEAD}<ol class="company-rows">${list.map(company => renderCompanyRow(company, shortlist.has(company.slug))).join('')}</ol>`;
}

// Points behind the internship chance, with a note if the total was kept within 5–65%.
function renderInternPoints(company) {
  const { estimate } = company;
  const rows = estimate.internFactors
    .map(factor => `<div><dt>${escapeHtml(factorLabel(company, factor))}</dt><dd>${signed(factor.points)}</dd></div>`).join('');
  const kept = estimate.internTotal !== estimate.internChance
    ? `<div class="points-note"><dt>Kept between 5% and 65%</dt><dd>${estimate.internChance}</dd></div>` : '';
  return `<dl class="points">${rows}${kept}</dl>`;
}

export function renderTooltip(company) {
  const { estimate } = company;
  return `<p class="tip-title">Why ${estimate.internChance}%</p>${renderInternPoints(company)}`
    + `<p class="tip-range">Likely ${estimate.internLow}–${estimate.internHigh}% · ${estimate.confidenceLabel} confidence</p>`;
}

/* ---------- By field ---------- */

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
}

function renderFieldSummary(companies) {
  const fieldKeys = Object.keys(FIELDS).filter(field => companies.some(company => company.field === field));
  const row = (label, group) => {
    const stageCells = STAGE_ORDER.map(stage => `<td>${group.filter(company => company.stage === stage).length || '–'}</td>`).join('');
    const middle = median(group.map(company => company.estimate.internChance));
    return `<td>${label}</td><td>${group.length}</td>${stageCells}<td>${middle == null ? '–' : `${middle}%`}</td>`;
  };
  const body = fieldKeys.map(field => {
    const group = companies.filter(company => company.field === field);
    return `<tr>${row(`<span class="field-label">${fieldDot(field)}${FIELDS[field].label}</span>`, group)}</tr>`;
  }).join('');
  const stageHeads = STAGE_ORDER.map(stage => `<th scope="col">${stageLabel(stage)}</th>`).join('');
  return `<div class="table-scroll"><table class="data-table">
    <thead><tr><th scope="col">Field</th><th scope="col">Companies</th>${stageHeads}<th scope="col">Median internship chance</th></tr></thead>
    <tbody>${body}</tbody>
    <tfoot><tr>${row('All fields', companies)}</tr></tfoot>
  </table></div>`;
}

export function renderFieldsView(companies) {
  const groups = Object.entries(FIELDS).map(([field, { label }]) => {
    const group = companies.filter(company => company.field === field).sort((a, b) => a.name.localeCompare(b.name));
    if (!group.length) return '';
    const names = group.map(company => `<li><a class="name-link" href="${companyHref(company)}">${escapeHtml(company.name)}</a></li>`).join('');
    return `<section class="field-group" aria-labelledby="field-${field}">
      <div class="field-group-head">
        <h2 id="field-${field}"><span class="field-label">${fieldDot(field)}${label}</span></h2>
        <span class="count">${group.length}</span>
        <a href="#/?field=${field}">Show in list</a>
      </div>
      <ul class="name-columns">${names}</ul>
    </section>`;
  }).join('');
  return renderFieldSummary(companies) + groups;
}

/* ---------- Method: checks against known data ---------- */

// A label, a bar (track, optional range or fill, optional marker) and a value.
function renderCheckRow(label, { from = 0, to, marker, kind = 'range' }, value) {
  const width = Math.max(0, to - from);
  const markerLine = marker == null ? ''
    : `<line class="marker" x1="${marker.toFixed(2)}" x2="${marker.toFixed(2)}" y1="0" y2="16" vector-effect="non-scaling-stroke"/>`;
  return `<span>${label}</span>`
    + '<svg class="chart-bar" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true">'
    + '<rect class="track" y="4" width="100" height="8"/>'
    + `<rect class="${kind}" x="${from.toFixed(2)}" y="4" width="${width.toFixed(2)}" height="8"/>`
    + `${markerLine}</svg><span class="value">${value}</span>`;
}

function renderTeamCheck(companies) {
  const known = companies.filter(company => company.estimate.team.known != null);
  if (!known.length) return '';
  const scaleMax = Math.max(16, ...known.map(company => Math.max(company.estimate.team.high, company.estimate.team.known))) * 1.05;
  const rows = known.map(company => {
    const { team } = company.estimate;
    const from = percent(team.low, scaleMax);
    return renderCheckRow(escapeHtml(company.name), {
      from,
      to: from + Math.max(1.5, percent(team.high - team.low, scaleMax)),
      marker: percent(team.known, scaleMax),
    }, `${team.low}–${team.high} vs ${escapeHtml(company.teamSize)}`);
  }).join('');
  const inRange = known.filter(({ estimate: { team } }) => team.known >= team.low && team.known <= team.high).length;
  return `<div class="check">
    <h3>Team size against published teams</h3>
    <p class="check-caption">${plural(known.length, 'company publishes', 'companies publish')} a team size. Our range contains it for ${inRange} of ${known.length}.</p>
    <div class="check-rows">${rows}</div>
    <p class="check-key"><span><span class="key-swatch range"></span>Our range</span><span><span class="key-swatch marker"></span>Published team</span></p>
  </div>`;
}

function averageTeam(companies, stage) {
  const atStage = companies.filter(company => company.stage === stage);
  return atStage.length ? atStage.reduce((sum, company) => sum + company.estimate.team.mid, 0) / atStage.length : 0;
}

function renderCartaCheck(companies) {
  const stages = ['Seed', 'Series A'];
  const scaleMax = Math.max(...stages.map(stage => Math.max(averageTeam(companies, stage), CARTA_TEAM[stage]))) * 1.1;
  const rows = stages.map(stage => renderCheckRow(stage, {
    to: percent(averageTeam(companies, stage), scaleMax),
    marker: percent(CARTA_TEAM[stage], scaleMax),
    kind: 'fill',
  }, `${averageTeam(companies, stage).toFixed(1)} vs ${CARTA_TEAM[stage]}`)).join('');
  return `<div class="check">
    <h3>Average team against Carta</h3>
    <p class="check-caption">Carta counts staff on the day of fundraising, across all sectors. We assume the money has been spent on hiring, and labs need more people, so ours should sit higher.</p>
    <div class="check-rows">${rows}</div>
    <p class="check-key"><span><span class="key-swatch fill"></span>Our average estimate</span><span><span class="key-swatch marker"></span>Carta average at fundraise</span></p>
  </div>`;
}

function renderInternshipSpread(companies) {
  const buckets = [0, 0, 0, 0];
  for (const { estimate } of companies) {
    const chance = estimate.internChance;
    buckets[chance < 15 ? 0 : chance < 30 ? 1 : chance < 45 ? 2 : 3]++;
  }
  const largest = Math.max(1, ...buckets);
  const average = Math.round(companies.reduce((sum, company) => sum + company.estimate.internChance, 0) / companies.length);
  const rows = ['Under 15%', '15–29%', '30–44%', '45% or more']
    .map((label, index) => renderCheckRow(label, { to: percent(buckets[index], largest), kind: 'fill' }, plural(buckets[index], 'company', 'companies')))
    .join('');
  const countAt = level => companies.filter(company => company.estimate.confidenceLabel === level).length;
  return `<div class="check">
    <h3>Internship chance across the list</h3>
    <p class="check-caption">Average ${average}%. Confidence is high for ${countAt('high')}, medium for ${countAt('medium')} and low for ${countAt('low')}. No company publishes intern numbers, so this can't yet be checked company by company.</p>
    <div class="check-rows">${rows}</div>
  </div>`;
}

function renderPotentialSpread(companies) {
  const buckets = Array(10).fill(0);
  for (const { estimate } of companies) buckets[Math.min(9, Math.floor(estimate.potential / 10))]++;
  const largest = Math.max(1, ...buckets);
  const scores = companies.map(company => company.estimate.potential);
  const bars = buckets.map((count, index) => {
    const height = Math.max(1, percent(count, largest));
    return `<rect x="${index * 10 + 0.5}" y="${(100 - height).toFixed(2)}" width="9" height="${height.toFixed(2)}"><title>${index * 10}–${index * 10 + 9}: ${plural(count, 'company', 'companies')}</title></rect>`;
  }).join('');
  return `<div class="check">
    <h3>Potential scores</h3>
    <p class="check-caption">From ${Math.min(...scores)} to ${Math.max(...scores)}, in bands of ten.</p>
    <svg class="histogram" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Number of companies by potential score, in bands of ten">${bars}</svg>
    <div class="histogram-axis">${buckets.map((_, index) => `<span>${index * 10}</span>`).join('')}</div>
  </div>`;
}

export function renderMethodChecks(companies) {
  return renderTeamCheck(companies) + renderCartaCheck(companies) + renderInternshipSpread(companies) + renderPotentialSpread(companies);
}

/* ---------- Email draft ---------- */

// Descriptions built from records rather than the company's own words
// (see scripts/add-research-companies.mjs). They don't read as a pitch.
const PROJECT_DESCRIPTION = /^UKRI-funded project: (“[^”]*”)/;
const FOCUS_DESCRIPTION = /^Focus: (.*?) \(BIA directory\)/;
export const hasOwnDescription = company => !/^(UKRI-funded project:|Focus:|Registered for )/.test(company.description);

function introduction(company) {
  if (hasOwnDescription(company)) {
    return `I came across ${company.name} through your recent funding news and was excited by what you're building: ${company.description}.`;
  }
  const project = company.description.match(PROJECT_DESCRIPTION);
  const focus = company.description.match(FOCUS_DESCRIPTION);
  const interest = project ? ` and was interested in your UKRI-funded project, ${project[1]}`
    : focus ? ` and was interested in your work in ${focus[1]}` : '';
  return `I came across ${company.name} while looking into early-stage UK biotech companies${interest}.`;
}

export function draftEmail(company, sender) {
  const name = sender.name || '[your name]';
  const course = sender.course || '[your course]';
  const university = sender.uni || '[your university]';
  return `Subject: Student keen to help ${company.name}

Hi ${company.name} team,

I'm ${name}, a ${course} student at ${university}. ${introduction(company)}

I'd love to help in an internship or a short project, for example over the summer or part-time during term. I could support with [lab work / research / data analysis / market research].

Would you be open to a quick 15-minute call? I've attached my CV.

Best wishes,
${name}`;
}

/* ---------- Company page ---------- */

export function renderCompanyTags(company) {
  return `<span class="field-label">${fieldDot(company.field)}${fieldLabel(company)}</span> · ${escapeHtml(placeLabel(company))} · ${stageLabel(company.stage)}`;
}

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
const externalLink = (url, text) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

function renderPlace(company) {
  const city = company.city && company.city !== 'UK' ? company.city : '';
  const parts = city === company.region ? [city] : [city, company.region].filter(Boolean);
  return escapeHtml(parts.join(', ') || 'Not stated') + note(company.locationNote);
}

function renderPeople(company) {
  if (company.leaders.startsWith(DIRECTORS_PREFIX)) {
    return ['Directors', escapeHtml(company.leaders.slice(DIRECTORS_PREFIX.length)) + note('From Companies House')];
  }
  return ['Founders and leaders', escapeHtml(company.leaders)];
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

function renderFacts(company) {
  const sources = [company.sourceUrl, ...(company.moreSources || [])];
  const facts = [
    company.leaders && renderPeople(company),
    company.origin && ['Origin', escapeHtml(company.origin)],
    ['Founded', escapeHtml(company.founded || 'Not stated')],
    ['Location', renderPlace(company)],
    company.companyNumber && ['Companies House', externalLink(COMPANIES_HOUSE + company.companyNumber, company.companyNumber)],
    ['Latest round', escapeHtml(company.latestRound || 'Not stated') + note(formatDate(company.roundDate, 'Date not stated'))],
    ['Total raised', escapeHtml(company.totalRaised || 'Not stated')],
    ['Investors', escapeHtml(company.investors || 'Not stated')],
    company.grants && ['Grants', escapeHtml(company.grants)],
    ['Team size', escapeHtml(teamSizeLabel(company)) + note(teamSizeNote(company))],
    company.hiringSignal && ['Hiring', escapeHtml(company.hiringSignal)],
    [sources.length > 1 ? 'Sources' : 'Source', renderSources(sources)],
  ].filter(Boolean);
  return `<dl class="facts">${facts.map(([term, detail]) => `<div><dt>${term}</dt><dd>${detail}</dd></div>`).join('')}</dl>`;
}

const TIPS = `<ul class="tips">
  <li>Write to a founder directly: teams this small rarely run intern schemes.</li>
  <li>Say what you could do (lab support, data analysis, literature reviews) and mention their latest funding.</li>
  <li>Suggest something small, such as a 4–8 week summer project or part-time work in term.</li>
  <li>In the UK, interns doing real work must usually be paid at least the minimum wage. Don't offer to work for free.</li>
</ul>`;

function renderSenderField(id, label, value) {
  return `<div class="sender-field"><label for="${id}">${label}</label><input class="input" id="${id}" value="${escapeHtml(value || '')}" autocomplete="off"></div>`;
}

function renderEmailSection(sender) {
  return `${TIPS}
    <div class="sender-fields">
      ${renderSenderField('sender-name', 'Your name', sender.name)}
      ${renderSenderField('sender-course', 'Your course', sender.course)}
      ${renderSenderField('sender-university', 'Your university', sender.uni)}
    </div>
    <label class="visually-hidden" for="email-draft">Email draft</label>
    <textarea class="email-draft" id="email-draft"></textarea>
    <div class="actions">
      <button class="button primary" id="copy-email" type="button">Copy email</button>
      <p class="form-message" id="copy-message" aria-live="polite">Fill in the brackets with what you can offer.</p>
    </div>`;
}

// What the confidence score rests on: each input, published or not.
const CONFIDENCE_INPUTS = {
  amount: 'Funding amount', date: 'Funding date', team: 'Team size', hiring: 'Hiring news', founded: 'Founding year',
};

function renderConfidenceInputs(company) {
  const rows = company.estimate.confidenceParts.filter(part => CONFIDENCE_INPUTS[part.key]).map(part => {
    const known = part.points > 0;
    const label = part.key === 'date' && known && part.points < part.max ? 'Funding date (year only)' : CONFIDENCE_INPUTS[part.key];
    return `<div class="${known ? 'known' : 'unknown'}"><dt><span class="check-mark" aria-hidden="true">${known ? '✓' : '✗'}</span>${label}`
      + `<span class="visually-hidden">${known ? ', published' : ', not published'}</span></dt><dd>${signed(part.points)}</dd></div>`;
  }).join('');
  return `<dl class="points inputs"><div><dt>Starting point</dt><dd>+10</dd></div>${rows}</dl>`;
}

function renderPotentialPoints(company) {
  return `<dl class="points">${company.estimate.potentialParts
    .map(part => `<div><dt>${escapeHtml(part.label)}</dt><dd>${part.points}<span class="points-max"> / ${part.max}</span></dd></div>`).join('')}</dl>`;
}

function renderEstimate(id, label, figure, value, body) {
  return `<section class="estimate" aria-labelledby="estimate-${id}">
      <h2 class="estimate-label" id="estimate-${id}">${label}</h2>
      <p class="estimate-figure">${figure}</p>
      ${renderBar(value)}
      ${body}
    </section>`;
}

function renderEstimates(company) {
  const { estimate } = company;
  const intern = renderEstimate('intern', 'Internship chance',
    `<span class="estimate-value">${estimate.internChance}%</span><span class="figure-range">likely ${estimate.internLow}–${estimate.internHigh}%</span>${renderConfidenceMarker(estimate.confidenceLabel)}`,
    estimate.internChance,
    `<h3 class="estimate-subhead">Why ${estimate.internChance}%</h3>${renderInternPoints(company)}
      <p class="estimate-link"><a href="#/method/internship">How we estimate this</a></p>`);
  const potential = renderEstimate('potential', 'Potential',
    `<span class="estimate-value">${estimate.potential}</span><span class="figure-range">out of 100</span>`,
    estimate.potential,
    `<h3 class="estimate-subhead">Public signals of momentum</h3>${renderPotentialPoints(company)}`);
  const confidence = renderEstimate('confidence', 'Confidence',
    `<span class="estimate-value">${estimate.confidence}</span><span class="figure-range">out of 100 · ${estimate.confidenceLabel}</span>`,
    estimate.confidence,
    `<h3 class="estimate-subhead">What's published</h3>${renderConfidenceInputs(company)}`);
  return `<div class="estimates">${intern}${potential}${confidence}</div>`;
}

const renderBackLink = href => `<a class="back-link" href="${escapeHtml(href)}">← All companies</a>`;

export function renderCompanyPage(company, { sender, starred, backHref }) {
  return `${renderBackLink(backHref)}
    <header class="detail-head">
      <span class="monogram large field-${company.field}" aria-hidden="true">${escapeHtml(initials(company.name))}</span>
      <div class="detail-title">
        <h1 id="company-title" tabindex="-1">${escapeHtml(company.name)}</h1>
        <p class="detail-tags">${renderCompanyTags(company)}</p>
      </div>
      ${renderStarButton(company, starred, true)}
    </header>
    ${company.statusNote ? `<p class="notice">${escapeHtml(company.statusNote)}</p>` : ''}
    <p class="detail-description">${escapeHtml(company.description)}</p>
    ${renderEstimates(company)}
    <div class="detail-grid">
      <section class="detail-section" aria-labelledby="facts-title">
        <h2 class="section-title" id="facts-title">Company</h2>
        ${renderFacts(company)}
      </section>
      <section class="detail-section" aria-labelledby="write-title">
        <h2 class="section-title" id="write-title">Write to them</h2>
        ${renderEmailSection(sender)}
      </section>
    </div>`;
}

export function renderCompanyNotFound(backHref) {
  return `${renderBackLink(backHref)}
    <div class="page-head">
      <h1 id="company-title" tabindex="-1">Company not found</h1>
      <p class="page-intro">No company has this address. It may have been renamed or taken off the list.</p>
    </div>`;
}
