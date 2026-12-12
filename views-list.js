// The home page: hero visual, "Recently funded" cards and the company list.

import { FIELDS, stageLabel } from './model.js';
import { escapeHtml, formatDate, sourceHost } from './format.js';
import { icon } from './icons.js';
import {
  placeLabel, companyHref, renderFieldChip, renderMonogram, renderStarButton, renderBar, renderInternFigure, renderStatusBadges, renderNewBadge, renderOpenBadge,
} from './ui.js';

/* ---------- Hero: field chips ---------- */

// Fields, largest first.
function fieldGroups(companies) {
  return Object.keys(FIELDS)
    .map(field => ({ field, members: companies.filter(company => company.field === field) }))
    .filter(group => group.members.length)
    .sort((a, b) => b.members.length - a.members.length);
}

// One button per field: a shortcut to the field filter.
export function renderFieldLegend(companies) {
  return fieldGroups(companies).map(group => `<li><button class="field-chip field-${group.field}" type="button" data-field-filter="${group.field}">`
    + `<span class="dot" aria-hidden="true"></span>${FIELDS[group.field].label}<span class="chip-count">${group.members.length}</span></button></li>`).join('');
}

/* ---------- Just funded ---------- */

// Latest rounds with a month, newest first.
export function recentlyFunded(companies, count = 10) {
  return companies
    .filter(company => /^\d{4}-\d{2}$/.test(company.roundDate))
    .sort((a, b) => b.roundDate.localeCompare(a.roundDate) || b.estimate.internChance - a.estimate.internChance)
    .slice(0, count);
}

// "£2.1M pre-seed" -> "£2.1M"; the round's own words when there's no amount.
const roundAmount = company => (company.latestRound.match(/[£$€]\s?[\d.]+\s?[MmKk]?/) || [company.latestRound])[0].replace(/\s/g, '');

function renderFundedCard(company, copy) {
  // The second copy only makes the strip loop seamlessly: hidden from screen readers and the keyboard.
  const link = copy ? ' tabindex="-1"' : '';
  return `<li class="funded-card field-${company.field}"${copy ? ' aria-hidden="true"' : ''}>
    ${renderMonogram(company)}
    <span class="funded-text"><a class="card-link" href="${companyHref(company)}"${link}>${escapeHtml(company.name)}</a><span class="funded-date">${formatDate(company.roundDate)} · ${company.estimate.internChance}% internship chance</span></span>
    <span class="funded-amount">${escapeHtml(roundAmount(company))}</span>
  </li>`;
}

export function renderRecentCards(companies) {
  const recent = recentlyFunded(companies);
  return recent.map(company => renderFundedCard(company, false)).join('') + recent.map(company => renderFundedCard(company, true)).join('');
}

/* ---------- Company list ---------- */

// A small external-link icon after the name when the company has a confirmed website.
const renderWebsiteLink = company => (company.website
  ? `<a class="row-website" href="${escapeHtml(company.website)}" target="_blank" rel="noopener" aria-label="${escapeHtml(company.name)} website" title="${escapeHtml(sourceHost(company.website))}">${icon('external-link')}</a>`
  : '');

// entry: the company's outreach tracker entry, shown as a badge when it is shortlisted.
export function renderCompanyRow(company, starred, headingLevel = 3, entry = null) {
  const { estimate } = company;
  return `<li class="company-row field-${company.field}">
    <div class="company-cell">
      ${renderMonogram(company)}
      <div class="company-text">
        <h${headingLevel} class="company-name"><a class="company-open" href="${companyHref(company)}">${escapeHtml(company.name)}</a>${renderNewBadge(company)}${renderWebsiteLink(company)}</h${headingLevel}>
        ${renderOpenBadge(company)}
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
      <div class="figure-cell potential-cell"><span class="mobile-label">Potential</span><span class="figure-value">${estimate.potential}</span>${renderBar(estimate.potential, 'potential')}</div>
      <div class="figure-cell confidence-cell"><span class="mobile-label">Confidence</span><span class="figure-value">${estimate.confidence}</span>${renderBar(estimate.confidence, 'confidence')}</div>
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
    <svg class="empty-cell" viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <circle class="empty-cell-halo" cx="80" cy="60" r="44"/>
      <circle class="empty-cell-membrane" cx="80" cy="60" r="30"/>
      <circle class="empty-cell-nucleus" cx="73" cy="55" r="10"/>
      <circle class="empty-cell-dot" cx="93" cy="70" r="3.5"/>
      <circle class="empty-cell-dot faint" cx="26" cy="24" r="2.5"/>
      <circle class="empty-cell-dot faint" cx="138" cy="96" r="2"/>
    </svg>
    <h3>A lonely cell: no companies match</h3>
    <p>Try a shorter search, or clear the filters to see all ${total}.</p>
    <button class="button primary" type="button" data-clear-filters>${icon('funnel-x')}Clear filters</button>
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
