// UK Biotech Tracker: filters, pages and the company dialog.
// Data comes from data.js, estimates from model.js, saved state from storage.js.

import { COMPANIES } from './data.js';
import {
  FIELDS, STAGES, TEAM_CAP, CARTA_TEAM, MONTHLY_SPEND_PER_PERSON,
  estimate, stageLabel, typicalRaisedByStage,
} from './model.js';
import { loadShortlist, saveShortlist, loadSender, saveSender } from './storage.js';

/* ---------- Data ---------- */

const typicalRaised = typicalRaisedByStage(COMPANIES);
const companies = COMPANIES.map(company => ({ ...company, estimate: estimate(company, typicalRaised) }));
const companiesBySlug = new Map(companies.map(company => [company.slug, company]));

const PAGES = ['overview', 'students', 'investors', 'estimates', 'method'];

let shortlist = loadShortlist();
let currentPage = 'overview';

/* ---------- Helpers ---------- */

const byId = id => document.getElementById(id);

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

// "Oxford and London" and "Edinburgh (Scotland)" both file under their first city.
const cityKey = city => city.split(/ and | \(|,/)[0].trim();

const fieldLabel = company => FIELDS[company.field].label;

function formatDate(date) {
  if (!date) return 'Not stated';
  const [year, month] = date.split('-');
  return month
    ? new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : year;
}

function formatUsd(amount) {
  if (amount == null) return 'n/a';
  return amount >= 1e6 ? `$${(amount / 1e6).toFixed(1)}M` : `$${Math.round(amount / 1e3)}k`;
}

function teamRange(team) {
  if (team.low === team.high) return `${team.low}${team.low === team.cap ? '+' : ''}`;
  return `${team.low}–${team.high}`;
}

function teamText(company) {
  const { team } = company.estimate;
  return team.known != null ? `${company.teamSize} (known)` : `${teamRange(team)} (est.)`;
}

// Pills are tinted in ten steps by value (0–45% accent).
const tintClass = strength => `tint-${Math.max(0, Math.min(9, Math.round(strength / 5)))}`;

const percent = (part, whole) => (whole ? part / whole * 100 : 0);

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/* ---------- Filtering and sorting ---------- */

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

const SORTS = {
  date: (a, b) => (b.roundDate || '0').localeCompare(a.roundDate || '0') || byName(a, b),
  city: (a, b) => cityKey(a.city).localeCompare(cityKey(b.city)) || byName(a, b),
  area: (a, b) => fieldLabel(a).localeCompare(fieldLabel(b)) || byName(a, b),
  intern: (a, b) => b.estimate.internChance - a.estimate.internChance || byName(a, b),
  conf: (a, b) => b.estimate.confidence - a.estimate.confidence
    || b.estimate.internChance - a.estimate.internChance || byName(a, b),
  potential: (a, b) => b.estimate.potential - a.estimate.potential || byName(a, b),
  team: (a, b) => (b.estimate.team.known ?? b.estimate.team.mid) - (a.estimate.team.known ?? a.estimate.team.mid)
    || byName(a, b),
  name: byName,
};

function visibleCompanies() {
  const filters = readFilters();
  return companies.filter(company => matches(company, filters)).sort(SORTS[filters.sort]);
}

/* ---------- Small shared pieces ---------- */

const fieldDot = company => `<span class="dot field-${company.field}"></span>`;

function companyTags(company) {
  return `${fieldDot(company)}${fieldLabel(company)} · ${stageLabel(company.stage)} · ${escapeHtml(company.city)}`;
}

const scorePill = (value, strength) => `<span class="pill ${tintClass(strength)}">${value}</span>`;

function horizontalBar(share, extraClass = '') {
  return `<svg class="bar-svg ${extraClass}" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">`
    + `<rect class="fill" width="${share.toFixed(2)}" height="10"/></svg>`;
}

function emptyState(message) {
  return `<div class="empty">${message}</div>`;
}

/* ---------- Overview ---------- */

function renderKpis() {
  const fundedThisYear = companies.filter(company => company.roundDate.startsWith('2026')).length;
  const locations = new Set(companies.map(company => cityKey(company.city))).size;
  const averageChance = Math.round(companies.reduce((sum, company) => sum + company.estimate.internChance, 0) / companies.length);
  const kpis = [
    [companies.length, 'startups tracked'],
    [locations, 'UK locations'],
    [fundedThisYear, 'announced funding in 2026'],
    [`${averageChance}%`, 'average estimated internship chance'],
  ];
  byId('kpis').innerHTML = kpis.map(([figure, label]) => `<div class="kpi card"><b>${figure}</b><span>${label}</span></div>`).join('');
}

const STAGE_CLASS = { 'Seed': 'stage-seed', 'Series A': 'stage-series-a' };

function renderWell(company) {
  const name = escapeHtml(company.name);
  return `<button class="well field-${company.field} ${STAGE_CLASS[company.stage] || ''}" data-open="${company.slug}" aria-label="${name}" title="${name}">`
    + `<span>${escapeHtml(company.name.split(' ')[0])}</span></button>`;
}

function renderPlate() {
  const rowLetters = 'ABCDEFGHIJKL';
  const rowCount = Math.ceil((companies.length + 1) / 8);
  let html = '<span></span>' + Array.from({ length: 8 }, (_, column) => `<span class="plate-label">${column + 1}</span>`).join('');
  for (let row = 0; row < rowCount; row++) {
    html += `<span class="plate-label">${rowLetters[row]}</span>`;
    for (let column = 0; column < 8; column++) {
      const company = companies[row * 8 + column];
      html += company
        ? renderWell(company)
        : '<a class="well empty" href="#method" aria-label="Empty well: suggest a startup"><span>+</span></a>';
    }
  }
  byId('plate-grid').innerHTML = html;
  byId('plate-legend').innerHTML = Object.entries(FIELDS)
    .map(([key, { label }]) => `<span><span class="dot field-${key}"></span>${label}</span>`).join('')
    + '<span><i class="ring"></i>Ring: pre-seed or stage not stated · half: seed · solid: Series A</span>';
}

function renderOverview() {
  renderKpis();
  renderPlate();
}

/* ---------- Students ---------- */

function renderInternFigure(company, className) {
  return `<button class="why-button ${className}" data-why="${company.slug}" aria-describedby="tooltip">`
    + `${company.estimate.internChance}%<i aria-hidden="true">?</i></button>`;
}

function renderCompanyCard(company) {
  const { estimate: est } = company;
  const name = escapeHtml(company.name);
  const starred = shortlist.has(company.slug);
  const teamFigure = est.team.known != null ? escapeHtml(company.teamSize) : teamRange(est.team);
  return `<article class="card company-card">
    <h3>${name}<button class="star" data-star="${company.slug}" aria-pressed="${starred}" aria-label="Shortlist ${name}">★</button></h3>
    <span class="tag">${companyTags(company)}</span>
    <p>${escapeHtml(company.description)}</p>
    ${company.leaders ? `<p class="meta">Contact: ${escapeHtml(company.leaders)}</p>` : ''}
    ${company.hiringSignal ? `<p class="meta signal">${escapeHtml(company.hiringSignal)}</p>` : ''}
    <div class="card-figures">
      <div>${renderInternFigure(company, '')}internship chance</div>
      <div><b>${teamFigure}</b>team${est.team.known != null ? ' (known)' : ' (est.)'}</div>
      <div><b>${est.potential}</b>potential /100</div>
    </div>
    <div class="actions">
      <button class="btn primary" data-open="${company.slug}">Details &amp; email</button>
      <button class="btn" data-open="${company.slug}" data-tab="estimates">Estimates</button>
    </div>
  </article>`;
}

function renderShortlist() {
  const starred = companies.filter(company => shortlist.has(company.slug));
  byId('shortlist').innerHTML = starred.length
    ? starred.map(company => `<p class="shortlist-item"><a href="#students" data-open="${company.slug}">${escapeHtml(company.name)}</a> `
      + `<span class="meta">· ${company.estimate.internChance}% · ${escapeHtml(company.city)}</span></p>`).join('')
    : '<p class="note">Nothing starred yet.</p>';
}

function renderStudents(list) {
  byId('student-list').innerHTML = list.length
    ? `<div class="cards">${list.map(renderCompanyCard).join('')}</div>`
    : emptyState('No startups match. Try clearing the search or choosing another field or location.');
  renderShortlist();
}

/* ---------- Investors ---------- */

function renderBarRows(items, maxCount) {
  return items.map(({ label, count, className }) => `<div class="bar"><span>${label}</span>`
    + `${horizontalBar(percent(count, maxCount), className)}<span>${count}</span></div>`).join('');
}

function renderInvestorStats(list) {
  const countWhere = (key, value) => list.filter(company => company[key] === value).length;
  const fieldItems = Object.entries(FIELDS)
    .map(([key, { label }]) => ({ label, count: countWhere('field', key), className: `field-${key}` }));
  const stageItems = STAGES
    .map(stage => ({ label: stageLabel(stage), count: countWhere('stage', stage), className: 'ink' }));
  const maxCount = Math.max(1, ...[...fieldItems, ...stageItems].map(item => item.count));
  const disclosed = list.filter(company => company.estimate.raised != null);
  const disclosedTotal = disclosed.reduce((sum, company) => sum + company.estimate.raised, 0);
  const averagePotential = list.length
    ? Math.round(list.reduce((sum, company) => sum + company.estimate.potential, 0) / list.length)
    : 0;
  const fundedThisYear = list.filter(company => company.roundDate.startsWith('2026')).length;
  byId('investor-stats').innerHTML = `<div class="stats">
    <div class="card stat"><h3>In this view</h3><div class="big">${list.length}</div>
      <p class="meta">${fundedThisYear} funded in 2026 · about ${formatUsd(disclosedTotal)} disclosed across ${disclosed.length} companies · average potential ${averagePotential}/100 · valuations: none disclosed</p></div>
    <div class="card stat"><h3>By field</h3>${renderBarRows(fieldItems, maxCount)}</div>
    <div class="card stat"><h3>By stage</h3>${renderBarRows(stageItems, maxCount)}</div>
  </div>`;
}

function renderCompanyRow(company) {
  return `<tr class="row" data-open="${company.slug}" tabindex="0">
    <td data-label="Company" class="company-name">${escapeHtml(company.name)}</td>
    <td data-label="Field">${fieldLabel(company)}</td>
    <td data-label="Location">${escapeHtml(company.city)}</td>
    <td data-label="Stage" class="num">${stageLabel(company.stage)}</td>
    <td data-label="Latest round">${escapeHtml(company.latestRound)}</td>
    <td data-label="Date" class="num">${formatDate(company.roundDate)}</td>
    <td data-label="Total raised">${escapeHtml(company.totalRaised || 'Not stated')}</td>
    <td data-label="Team" class="num">${escapeHtml(teamText(company))}</td>
    <td data-label="Investors">${escapeHtml(company.investors || 'Not stated')}</td>
    <td data-label="Valuation" class="num">Not disclosed</td>
    <td data-label="Potential" class="num">${scorePill(company.estimate.potential, company.estimate.potential * 0.45)}</td>
  </tr>`;
}

function renderTable(headings, rows, extraClass = '') {
  return `<div class="table-wrap ${extraClass}"><table><thead><tr>${headings.map(heading => `<th>${heading}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows}</tbody></table></div>`;
}

function renderInvestors(list) {
  renderInvestorStats(list);
  const headings = ['Company', 'Field', 'Location', 'Stage', 'Latest round', 'Date', 'Total raised', 'Team', 'Investors', 'Valuation', 'Potential'];
  byId('investor-table').innerHTML = list.length
    ? renderTable(headings, list.map(renderCompanyRow).join(''))
    : emptyState('No startups match.');
}

/* ---------- Estimates ---------- */

// One comparison row: a label, a track with an optional range and marker, and a value.
function renderCompareRow(label, { rangeFrom = 0, rangeTo, marker, fillClass = 'range' }, value) {
  const width = Math.max(0, rangeTo - rangeFrom);
  const markerLine = marker == null ? ''
    : `<line class="marker" x1="${marker.toFixed(2)}" x2="${marker.toFixed(2)}" y1="0" y2="20" vector-effect="non-scaling-stroke"/>`;
  return `<span>${label}</span>`
    + '<svg class="bar-svg" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">'
    + '<rect class="track" y="4" width="100" height="12"/>'
    + `<rect class="${fillClass}" x="${rangeFrom.toFixed(2)}" y="4" width="${width.toFixed(2)}" height="12"/>`
    + `${markerLine}</svg><span class="value">${value}</span>`;
}

function renderTeamCheck() {
  const known = companies.filter(company => company.estimate.team.known != null);
  const scaleMax = 16;
  const rows = known.map(company => {
    const { team } = company.estimate;
    const from = percent(team.low, scaleMax);
    return renderCompareRow(escapeHtml(company.name), {
      rangeFrom: from,
      rangeTo: from + Math.max(2, percent(team.high - team.low, scaleMax)),
      marker: Math.min(98, percent(team.known, scaleMax)),
    }, `${team.low}–${team.high} vs ${escapeHtml(company.teamSize)}`);
  }).join('');
  const inRange = known.filter(({ estimate: { team } }) => team.known >= team.low && team.known <= team.high).length;
  return `<div class="card"><h3>Team size vs the known teams</h3>
    <p>Only ${known.length} companies publish a team size. Our range (shaded) contains the known figure (black line) for ${inRange} of ${known.length}.</p>
    <div class="compare">${rows}</div>
    <div class="chart-key"><span><b class="key-range"></b>Our estimate range</span><span><b class="key-line"></b>Known team</span></div></div>`;
}

function averageTeam(stage) {
  const atStage = companies.filter(company => company.stage === stage);
  return atStage.length ? atStage.reduce((sum, company) => sum + company.estimate.team.mid, 0) / atStage.length : 0;
}

function renderCartaCheck() {
  const stages = ['Seed', 'Series A'];
  const scaleMax = Math.max(...stages.map(stage => Math.max(averageTeam(stage), CARTA_TEAM[stage]))) * 1.15;
  const rows = stages.map(stage => renderCompareRow(stage, {
    rangeTo: percent(averageTeam(stage), scaleMax),
    marker: percent(CARTA_TEAM[stage], scaleMax),
    fillClass: 'fill',
  }, `${averageTeam(stage).toFixed(1)} vs ${CARTA_TEAM[stage]}`)).join('');
  return `<div class="card"><h3>Average team vs Carta benchmarks</h3>
    <p>Carta's averages count staff on the day of fundraising, across all sectors. Ours assume the money has been spent on hiring, and biotech labs need more people, so ours should sit somewhat higher.</p>
    <div class="compare">${rows}</div>
    <div class="chart-key"><span><b class="key-accent"></b>Our average estimate</span><span><b class="key-line"></b>Carta average at fundraise</span></div></div>`;
}

function renderInternshipSpread() {
  const buckets = [0, 0, 0, 0];
  for (const { estimate: est } of companies) {
    buckets[est.internChance < 15 ? 0 : est.internChance < 30 ? 1 : est.internChance < 45 ? 2 : 3]++;
  }
  const largest = Math.max(...buckets);
  const average = Math.round(companies.reduce((sum, company) => sum + company.estimate.internChance, 0) / companies.length);
  const rows = ['Under 15%', '15–29%', '30–44%', '45% or more']
    .map((label, index) => renderCompareRow(label, { rangeTo: percent(buckets[index], largest), fillClass: 'fill' }, plural(buckets[index], 'startup')))
    .join('');
  const countLabel = label => companies.filter(company => company.estimate.confidenceLabel === label).length;
  return `<div class="card"><h3>Internship chance across the list</h3>
    <p>Average ${average}%. For comparison, 59% of UK employers polled by the Sutton Trust offer internships, and small firms are about half as likely as large ones, so tiny startups should land well below that.</p>
    <div class="compare">${rows}</div>
    <p class="note">Confidence: ${countLabel('high')} high, ${countLabel('medium')} medium, ${countLabel('low')} low. No startup here publishes intern numbers, so this can't yet be checked company by company.</p></div>`;
}

function renderPotentialSpread() {
  const buckets = Array(10).fill(0);
  for (const { estimate: est } of companies) buckets[Math.min(9, Math.floor(est.potential / 10))]++;
  const largest = Math.max(...buckets);
  const top = [...companies].sort((a, b) => b.estimate.potential - a.estimate.potential).slice(0, 3);
  const scores = companies.map(company => company.estimate.potential);
  const bars = buckets.map((count, index) => {
    const height = Math.max(1.5, percent(count, largest));
    return `<rect x="${index * 10 + 0.4}" y="${(100 - height).toFixed(2)}" width="9.2" height="${height.toFixed(2)}"><title>${plural(count, 'startup')}</title></rect>`;
  }).join('');
  return `<div class="card"><h3>Potential scores</h3>
    <p>Scores range from ${Math.min(...scores)} to ${Math.max(...scores)}. Highest: ${top.map(company => `${escapeHtml(company.name)} (${company.estimate.potential})`).join(', ')}. For context, about 1 in 4 seed-funded startups in Carta's 2022 cohort raised a Series A within roughly four years.</p>
    <svg class="histogram" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Number of startups by potential score, in bands of ten">${bars}</svg>
    <div class="histogram-axis">${buckets.map((_, index) => `<span>${index * 10}</span>`).join('')}</div></div>`;
}

function renderEstimateRow(company) {
  const { estimate: est } = company;
  return `<tr class="row" data-open="${company.slug}" data-tab="estimates" tabindex="0">
    <td data-label="Company" class="company-name">${escapeHtml(company.name)}</td>
    <td data-label="Field">${fieldLabel(company)}</td>
    <td data-label="Location">${escapeHtml(company.city)}</td>
    <td data-label="Money used" class="num">${formatUsd(est.amountUsed)}${est.amountAssumed ? ' (stage typical)' : ''}</td>
    <td data-label="Team estimate" class="num">${teamRange(est.team)}</td>
    <td data-label="Known team" class="num">${escapeHtml(company.teamSize || 'Not stated')}</td>
    <td data-label="Internship chance" class="num">${renderInternFigure(company, `pill ${tintClass(est.internChance * 0.7)}`)}</td>
    <td data-label="Confidence" class="num"><span class="confidence ${est.confidenceLabel}">${est.confidenceLabel} · ${est.confidence}</span></td>
    <td data-label="Potential" class="num">${scorePill(est.potential, est.potential * 0.45)}</td>
  </tr>`;
}

function renderEstimates(list) {
  byId('estimate-charts').innerHTML = renderTeamCheck() + renderCartaCheck() + renderInternshipSpread() + renderPotentialSpread();
  const headings = ['Company', 'Field', 'Location', 'Money used', 'Team estimate', 'Known team', 'Internship chance', 'Confidence', 'Potential'];
  byId('estimate-table').innerHTML = list.length
    ? renderTable(headings, list.map(renderEstimateRow).join(''), 'spaced')
    : emptyState('No startups match.');
}

/* ---------- Page rendering and routing ---------- */

const PAGE_RENDERERS = {
  overview: () => renderOverview(),
  students: list => renderStudents(list),
  investors: list => renderInvestors(list),
  estimates: list => renderEstimates(list),
};

function render() {
  const list = visibleCompanies();
  byId('shortlist-count').textContent = shortlist.size;
  byId('result-count').textContent = `${list.length} of ${companies.length} startups`;
  PAGE_RENDERERS[currentPage]?.(list);
}

function route() {
  const requested = location.hash.slice(1);
  currentPage = PAGES.includes(requested) ? requested : 'overview';
  document.querySelectorAll('[data-page]').forEach(section => {
    section.hidden = section.dataset.page !== currentPage;
  });
  document.querySelectorAll('#nav-links a').forEach(link => {
    if (link.getAttribute('href') === `#${currentPage}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const filterBox = byId('filter-box');
  const slot = document.querySelector(`[data-page="${currentPage}"] .slot`);
  if (slot) {
    slot.appendChild(filterBox);
    filterBox.hidden = false;
  } else {
    filterBox.hidden = true;
  }
  render();
  window.scrollTo(0, 0);
}

/* ---------- Email draft ---------- */

function draftEmail(company, sender) {
  const name = sender.name || '[your name]';
  const course = sender.course || '[your course]';
  const university = sender.uni || '[your university]';
  return `Subject: Student keen to help ${company.name}

Hi ${company.name} team,

I'm ${name}, a ${course} student at ${university}. I came across ${company.name} through your recent funding news and was excited by what you're building: ${company.description}.

I'd love to help in an internship or a short project, for example over the summer or part-time during term. I could support with [lab work / research / data analysis / market research].

Would you be open to a quick 15-minute call? I've attached my CV.

Best wishes,
${name}`;
}

/* ---------- Company dialog ---------- */

function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

function renderFacts(company) {
  const facts = [
    company.leaders && ['Founders & leaders', escapeHtml(company.leaders)],
    company.origin && ['Origin', escapeHtml(company.origin)],
    ['Founded', escapeHtml(company.founded || 'Not stated')],
    ['Latest round', escapeHtml(company.latestRound)],
    ['Date', formatDate(company.roundDate)],
    ['Total raised', escapeHtml(company.totalRaised || 'Not stated')],
    ['Investors', escapeHtml(company.investors || 'Not stated')],
    ['Valuation', 'Not publicly disclosed'],
    ['Team & hiring', escapeHtml([company.teamSize ? `${company.teamSize} people` : '', company.hiringSignal].filter(Boolean).join('. ') || 'Not published')],
    ['Source', `<a href="${escapeHtml(company.sourceUrl)}" target="_blank" rel="noopener">${escapeHtml(sourceHost(company.sourceUrl))}</a>`],
  ].filter(Boolean);
  return `<dl class="facts">${facts.map(([term, detail]) => `<dt>${term}</dt><dd>${detail}</dd>`).join('')}</dl>`;
}

function renderDetailOverview(company) {
  const sender = loadSender();
  const starred = shortlist.has(company.slug);
  return `<p>${escapeHtml(company.description)}</p>
    ${renderFacts(company)}
    <h3 class="subhead">Write my email</h3>
    <div class="sender-fields">
      <input id="sender-name" placeholder="Your name" value="${escapeHtml(sender.name || '')}" aria-label="Your name">
      <input id="sender-course" placeholder="Your course" value="${escapeHtml(sender.course || '')}" aria-label="Your course">
      <input id="sender-university" placeholder="Your university" value="${escapeHtml(sender.uni || '')}" aria-label="Your university">
    </div>
    <textarea class="email-draft" id="email-draft" aria-label="Email draft"></textarea>
    <div class="actions">
      <button class="btn primary" id="copy-email">Copy email</button>
      <button class="btn" data-star="${company.slug}" aria-pressed="${starred}">${starred ? '★ Shortlisted' : '☆ Shortlist'}</button>
    </div>
    <p class="note form-note" id="copy-message">Find the founders on the company site or LinkedIn, then fill in the bracket with what you can actually offer.</p>`;
}

function renderBreakdownRows(parts, withMax) {
  return parts.map(part => `<span>${escapeHtml(part.label)}</span><b>${withMax ? `${part.points} / ${part.max}` : `${part.points > 0 ? '+' : ''}${part.points}`}</b>`).join('');
}

function renderDetailEstimates(company) {
  const { estimate: est } = company;
  const { team } = est;
  const teamSummary = team.known != null
    ? `${escapeHtml(company.teamSize)} known · model ${team.low}–${team.high}`
    : team.low === team.high ? `about ${teamRange(team)} (at the cap)` : `about ${team.mid} (${team.low}–${team.high})`;
  return `<div class="breakdown"><div class="breakdown-title"><span>Team size</span><span>${teamSummary}</span></div>
      <span>Money used for the estimate</span><b>${formatUsd(est.amountUsed)}${est.amountAssumed ? ' (typical for stage)' : ''}</b>
      <span>Spend per employee per month</span><b>$${MONTHLY_SPEND_PER_PERSON / 1000}k</b>
      <span>Assumed runway</span><b>18–30 months</b>
      <span>Cap for ${stageLabel(company.stage).toLowerCase()}</span><b>${TEAM_CAP[company.stage]}</b></div>
    <div class="breakdown"><div class="breakdown-title"><span>Internship chance</span><span>${est.internChance}% (likely range ${est.internLow}–${est.internHigh}%)</span></div>
      <span class="full-width reason">Why: ${escapeHtml(est.internReason)}.</span>
      ${renderBreakdownRows(est.internFactors, false)}
      <span class="note full-width">Capped between 5% and 65%. A rough guide to how likely a well-written request is to succeed.</span></div>
    <div class="breakdown"><div class="breakdown-title"><span>How reliable this estimate is</span><span class="confidence ${est.confidenceLabel}">${est.confidenceLabel} · ${est.confidence}/100</span></div>
      ${renderBreakdownRows(est.confidenceParts, true)}
      <span class="note full-width">Capped at 75, because no startup here publishes intern numbers, so the model itself can't be fully checked. Lower confidence means a wider likely range.</span></div>
    <div class="breakdown"><div class="breakdown-title"><span>Potential score</span><span>${est.potential}/100</span></div>
      ${renderBreakdownRows(est.potentialParts, true)}
      <span class="note full-width">Based only on public signals. Not a forecast or investment advice.</span></div>`;
}

function wireEmailForm(company) {
  const fields = [['sender-name', 'name'], ['sender-course', 'course'], ['sender-university', 'uni']];
  const draft = byId('email-draft');
  draft.value = draftEmail(company, loadSender());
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
  byId('tab-panel').innerHTML = `<div class="stack">${tab === 'estimates' ? renderDetailEstimates(company) : renderDetailOverview(company)}</div>`;
  if (tab !== 'estimates') wireEmailForm(company);
}

function openCompany(slug, tab) {
  const company = companiesBySlug.get(slug);
  if (!company) return;
  byId('dialog-title').textContent = company.name;
  byId('dialog-tags').innerHTML = companyTags(company);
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
  const { estimate: est } = companiesBySlug.get(owner.dataset.why);
  const reason = est.internReason.charAt(0).toUpperCase() + est.internReason.slice(1);
  tooltip.innerHTML = `<b>Why ${est.internChance}%:</b> ${escapeHtml(reason)}.`
    + `<span class="range">Likely range ${est.internLow}–${est.internHigh}% · ${est.confidenceLabel} confidence (${est.confidence}/100)</span>`;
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
  render();
}

document.addEventListener('click', event => {
  const whyButton = event.target.closest('[data-why]');
  if (whyButton) {
    event.stopPropagation();
    event.preventDefault();
    if (tooltipWasOpen) hideTooltip();
    else showTooltip(whyButton);
    tooltipWasOpen = false;
    return;
  }
  if (tooltipOwner) hideTooltip();
  const target = event.target.closest('[data-star],[data-open]');
  if (!target) return;
  if (target.dataset.star !== undefined) {
    toggleStar(target.dataset.star);
  } else {
    event.preventDefault();
    openCompany(target.dataset.open, target.dataset.tab);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('tr.row')) openCompany(event.target.dataset.open, event.target.dataset.tab);
});

byId('dialog-close').addEventListener('click', () => byId('company-dialog').close());
byId('company-dialog').addEventListener('click', event => {
  if (event.target === byId('company-dialog')) byId('company-dialog').close();
});

['search', 'filter-field', 'filter-location', 'filter-stage', 'sort'].forEach(id => byId(id).addEventListener('input', render));

byId('shortlist-only').addEventListener('click', () => {
  const button = byId('shortlist-only');
  button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
  render();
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
  byId('filter-stage').insertAdjacentHTML('beforeend', STAGES.map(stage => option(stage, stageLabel(stage))).join(''));
  document.querySelectorAll('[data-company-count]').forEach(element => {
    element.textContent = companies.length;
  });
}

fillFilterOptions();
window.addEventListener('hashchange', route);
route();
