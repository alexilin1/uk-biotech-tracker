// The home page: hero visual, "Recently funded" cards and the company list.

import { FIELDS, stageLabel } from './model.js';
import { escapeHtml, formatDate } from './format.js';
import { icon } from './icons.js';
import {
  placeLabel, companyHref, renderFieldChip, renderMonogram, renderStarButton, renderBar, renderInternFigure, renderStatusBadges, renderNewBadge,
} from './ui.js';

/* ---------- Hero: every company as a dot ---------- */

const DOT_SPACING = 8.5;

// Field groups, largest first, each with a radius big enough for its dots.
function fieldGroups(companies) {
  return Object.keys(FIELDS)
    .map(field => ({ field, members: companies.filter(company => company.field === field) }))
    .filter(group => group.members.length)
    .sort((a, b) => b.members.length - a.members.length)
    .map(group => ({ ...group, radius: DOT_SPACING * Math.sqrt(group.members.length) + 6 }));
}

// Places each group on an outward spiral at the first spot that overlaps no other.
function placeGroups(groups) {
  const placed = [];
  for (const group of groups) {
    for (let step = 0; ; step++) {
      const angle = step * 0.4;
      const x = Math.cos(angle) * step * 3.2;
      const y = Math.sin(angle) * step * 2.2;
      const clear = placed.every(other => Math.hypot(other.x - x, other.y - y) >= other.radius + group.radius + 2);
      if (clear) {
        placed.push({ ...group, x, y });
        break;
      }
    }
  }
  return placed;
}

// Dots in a sunflower spiral, like a colony on a plate. Bigger dots: higher internship chance.
function renderColony(group) {
  const members = [...group.members].sort((a, b) => b.estimate.internChance - a.estimate.internChance);
  return members.map((company, index) => {
    const distance = DOT_SPACING * 0.92 * Math.sqrt(index + 0.5);
    const angle = index * 2.39996;
    const x = group.x + Math.cos(angle) * distance;
    const y = group.y + Math.sin(angle) * distance;
    const size = 2.6 + company.estimate.internChance / 65 * 2.8;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(1)}"/>`;
  }).join('');
}

// Decorative: the legend under it carries the same information as buttons.
export function renderDotField(companies) {
  const groups = placeGroups(fieldGroups(companies));
  const left = Math.min(...groups.map(group => group.x - group.radius)) - 4;
  const top = Math.min(...groups.map(group => group.y - group.radius)) - 4;
  const width = Math.max(...groups.map(group => group.x + group.radius)) + 4 - left;
  const height = Math.max(...groups.map(group => group.y + group.radius)) + 4 - top;
  const colonies = groups.map((group, index) => `<g class="colony drift-${index % 4} field-${group.field}">${renderColony(group)}</g>`).join('');
  return `<svg class="dot-field" viewBox="${left.toFixed(0)} ${top.toFixed(0)} ${width.toFixed(0)} ${height.toFixed(0)}" aria-hidden="true" focusable="false">${colonies}</svg>`;
}

// One button per field: a shortcut to the field filter.
export function renderFieldLegend(companies) {
  return fieldGroups(companies).map(group => `<li><button class="field-chip field-${group.field}" type="button" data-field-filter="${group.field}">`
    + `<span class="dot" aria-hidden="true"></span>${FIELDS[group.field].label}<span class="chip-count">${group.members.length}</span></button></li>`).join('');
}

/* ---------- Recently funded ---------- */

// Latest rounds with a month, newest first.
export function recentlyFunded(companies, count = 6) {
  return companies
    .filter(company => /^\d{4}-\d{2}$/.test(company.roundDate))
    .sort((a, b) => b.roundDate.localeCompare(a.roundDate) || b.estimate.internChance - a.estimate.internChance)
    .slice(0, count);
}

function renderRecentCard(company) {
  return `<li class="recent-card">
    <div class="recent-head">
      ${renderMonogram(company)}
      <h3 class="recent-name"><a class="card-link" href="${companyHref(company)}">${escapeHtml(company.name)}</a>${renderNewBadge(company)}</h3>
    </div>
    ${renderFieldChip(company.field)}
    <p class="recent-round">${escapeHtml(company.latestRound)}</p>
    <div class="recent-foot">
      <span class="recent-date">${formatDate(company.roundDate)}</span>
      <span class="recent-chance"><span class="figure-value">${company.estimate.internChance}%</span><span class="recent-chance-label">internship chance</span></span>
    </div>
    ${renderBar(company.estimate.internChance, 'brand')}
  </li>`;
}

export function renderRecentCards(companies) {
  return recentlyFunded(companies).map(renderRecentCard).join('');
}

/* ---------- Company list ---------- */

// entry: the company's outreach tracker entry, shown as a badge when it is shortlisted.
export function renderCompanyRow(company, starred, headingLevel = 3, entry = null) {
  const { estimate } = company;
  return `<li class="company-row">
    <div class="company-cell">
      ${renderMonogram(company)}
      <div class="company-text">
        <h${headingLevel} class="company-name"><a class="company-open" href="${companyHref(company)}">${escapeHtml(company.name)}</a>${renderNewBadge(company)}</h${headingLevel}>
        <span class="row-status" data-row-status="${company.slug}">${starred ? renderStatusBadges(entry) : ''}</span>
        <p class="company-description">${escapeHtml(company.description)}</p>
      </div>
    </div>
    <div class="cell-stack place-cell">
      <span>${renderFieldChip(company.field)}</span>
      <span class="secondary">${escapeHtml(placeLabel(company))} · ${stageLabel(company.stage)}</span>
      ${company.founded ? `<span class="secondary founded">Founded ${escapeHtml(company.founded)}</span>` : ''}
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

const renderRows = (list, shortlist, headingLevel, tracker = {}) => `<ol class="company-rows">${list
  .map(company => renderCompanyRow(company, shortlist.has(company.slug), headingLevel, tracker[company.slug])).join('')}</ol>`;

// Consecutive companies with the same label, e.g. a region when sorted by location.
function groupRuns(list, groupLabel) {
  const groups = [];
  for (const company of list) {
    const label = groupLabel(company);
    if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, members: [] });
    groups[groups.length - 1].members.push(company);
  }
  return groups;
}

export function renderEmptyState(total) {
  return `<div class="empty-state">
    <span class="empty-icon">${icon('search-x')}</span>
    <h3>No companies match</h3>
    <p>Try a shorter search, or clear the filters to see all ${total}.</p>
    <button class="button" type="button" data-clear-filters>${icon('funnel-x')}Clear filters</button>
  </div>`;
}

// With groupLabel, the list is split under headings (it must already be sorted by that label).
export function renderCompanyList(list, shortlist, { groupLabel, total, tracker } = {}) {
  if (!list.length) return renderEmptyState(total);
  if (!groupLabel) return LIST_HEAD + renderRows(list, shortlist, 3, tracker);
  return LIST_HEAD + groupRuns(list, groupLabel).map(group => `<section class="list-group">
      <h3 class="group-head">${escapeHtml(group.label)}<span class="count">${group.members.length}</span></h3>
      ${renderRows(group.members, shortlist, 4, tracker)}
    </section>`).join('');
}
