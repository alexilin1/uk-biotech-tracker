// Small render pieces shared by every view: labels, chips, monograms, bars, stars.
// Each returns an HTML string. No state, no events.

import { FIELDS } from './model.js';
import { escapeHtml, capitalise, initials } from './format.js';
import { icon } from './icons.js';
import { STATUSES, STATUS_LABELS, needsFollowUp } from './tracker.js';
import { isNew } from './freshness.js';

// For companies added in the last 30 days (see freshness.js).
export const renderNewBadge = company => (isNew(company) ? '<span class="new-badge">New</span>' : '');

// "octopath.ai" for a company whose website is confirmed (has its source), else ''.
export function siteDomainOf(company) {
  if (!company?.website || !company.websiteSource) return '';
  try {
    return new URL(company.website).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

// "Mar 2027": when the founders' answer was given.
export const openingMonth = opening => new Date(opening.confirmed_at || opening.created_at || Date.now())
  .toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'Europe/London' });

// For companies whose verified founders say they're open to interns (see model.js).
export const renderOpenBadge = company => (company.estimate?.confirmedOpen
  ? `<span class="open-badge">${icon('check')}Open to interns · confirmed by the founders, ${escapeHtml(openingMonth(company.opening))}</span>`
  : '');

export const fieldLabel = company => FIELDS[company.field].label;

// Stages in reading order, with "not stated" last.
export const STAGE_ORDER = ['Pre-seed', 'Seed', 'Series A', 'Grant', 'Early'];

// UK regions, south to north, then the nations.
export const REGION_ORDER = ['London', 'East of England', 'South East', 'South West', 'East Midlands', 'West Midlands',
  'North West', 'North East', 'Yorkshire and the Humber', 'Scotland', 'Wales', 'Northern Ireland'];

// "UK" in the data means the source names no city.
export const placeLabel = company => (company.city && company.city !== 'UK' ? company.city : 'City not stated');

export const companyHref = company => `#/company/${company.slug}`;

export const fieldDot = field => `<span class="dot field-${field}" aria-hidden="true"></span>`;

// A field name on a tint of its colour.
export function renderFieldChip(field, extra = '') {
  return `<span class="field-chip field-${field}">${fieldDot(field)}${FIELDS[field].label}${extra}</span>`;
}

export function renderMonogram(company, size = '') {
  return `<span class="monogram ${size} field-${company.field}" aria-hidden="true">${escapeHtml(initials(company.name))}</span>`;
}

export function teamRange(team) {
  if (team.low === team.high) return `${team.low}${team.low === team.cap ? '+' : ''}`;
  return `${team.low}–${team.high}`;
}

/* ---------- Shortlist star ---------- */

export const starTitle = starred => (starred ? 'Remove from shortlist' : 'Add to shortlist');

// A toggle: its name stays the same and aria-pressed carries the state.
// The labelled version, with visible text, is used on the company page.
export function renderStarButton(company, starred, labelled = false) {
  const name = labelled ? '' : ` aria-label="Shortlist ${escapeHtml(company.name)}"`;
  const text = labelled ? '<span>Shortlist</span>' : '';
  return `<button class="star-button${labelled ? ' labelled' : ''}" type="button" data-star="${company.slug}" aria-pressed="${starred}"${name} title="${starTitle(starred)}">${icon('star')}${text}</button>`;
}

/* ---------- Figures: internship chance, potential, confidence ---------- */

// A thin 0–100 bar, so figures compare at a glance. The internship bar uses the brand colour.
export function renderBar(value, kind = '') {
  return `<svg class="figure-bar ${kind}" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">`
    + `<rect class="bar-track" width="100" height="4" rx="2"/><rect class="bar-value" width="${Math.max(0, Math.min(100, value))}" height="4" rx="2"/></svg>`;
}

const CONFIDENCE_LEVELS = { low: 1, medium: 2, high: 3 };

// Three steps, filled up to the confidence level.
export function renderConfidenceMarker(level) {
  const filled = CONFIDENCE_LEVELS[level];
  const steps = [0, 1, 2].map(step => `<rect class="${step < filled ? 'on' : 'off'}" x="${step * 4}" y="${6 - step * 3}" width="3" height="${4 + step * 3}" rx="1"/>`).join('');
  return `<svg class="confidence-marker" viewBox="0 0 11 10" role="img" aria-label="${capitalise(level)} confidence"><title>${capitalise(level)} confidence</title>${steps}</svg>`;
}

export const signed = points => (points > 0 ? `+${points}` : `${points}`);

// The model labels the team factor "Team of about N"; say where N comes from.
function factorLabel(company, factor) {
  if (factor.key !== 'team') return factor.label;
  const { team } = company.estimate;
  return team.known != null ? `Published team of ${company.teamSize}` : `Estimated team of about ${team.mid}`;
}

// Points behind the internship chance, with a note if the total was kept within 5–65%.
export function renderInternPoints(company) {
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

// The internship chance as a button that opens "Why 35%", with its range and confidence.
export function renderInternFigure(company) {
  const { estimate } = company;
  return `<div class="figure-line">
      <button class="why-button figure-value main" type="button" data-why="${company.slug}" aria-describedby="tooltip" aria-label="Internship chance ${estimate.internChance}%, likely ${estimate.internLow} to ${estimate.internHigh}%">${estimate.internChance}%</button>
      <span class="figure-range" aria-hidden="true">${estimate.internLow}–${estimate.internHigh}%</span>
      ${renderConfidenceMarker(estimate.confidenceLabel)}
    </div>
    ${renderBar(estimate.internChance, 'brand')}`;
}

/* ---------- Outreach status (see tracker.js) ---------- */

// The status as a small pill, plus "Follow up" when an email has gone unanswered for a week.
export function renderStatusBadges(entry, now = new Date()) {
  if (!entry) return '';
  const status = entry.status === 'none' ? '' : `<span class="status-pill status-${entry.status}">${STATUS_LABELS[entry.status]}</span>`;
  const followUp = renderFollowUpBadge(entry, now);
  return status || followUp ? `<span class="status-badges">${status}${followUp}</span>` : '';
}

export function renderFollowUpBadge(entry, now = new Date()) {
  return needsFollowUp(entry, now) ? `<span class="follow-up-badge">${icon('bell-ring')}Follow up</span>` : '';
}

export function renderStatusSelect(company, entry) {
  const current = entry?.status || 'none';
  const options = STATUSES.map(status =>
    `<option value="${status.key}"${status.key === current ? ' selected' : ''}>${status.label}</option>`).join('');
  return `<select class="input status-select status-${current}" data-status="${company.slug}" aria-label="Outreach status for ${escapeHtml(company.name)}">${options}</select>`;
}
