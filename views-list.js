// The home page: hero visual, "Recently funded" cards and the company list.

import { FIELDS, stageLabel } from './model.js';
import { escapeHtml, formatDate, sourceHost, specimenLabel } from './format.js';
import { icon } from './icons.js';
import {
  placeLabel, companyHref, renderFieldChip, renderStarButton, renderBar, renderInternFigure, renderStatusBadges, renderNewBadge, renderOpenBadge,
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

// A ledger line: date, company, amount, internship chance. Static: the old
// scrolling strip is gone (nothing on the page moves by itself).
function renderFundedLine(company) {
  return `<li class="ledger-line field-${company.field}">
    <span class="ledger-date">${formatDate(company.roundDate)}</span>
    <span class="ledger-name"><a href="${companyHref(company)}">${escapeHtml(company.name)}</a><span class="ledger-meta"><span class="swatch" aria-hidden="true"></span>${escapeHtml(FIELDS[company.field].label)} · ${escapeHtml(company.city)}</span></span>
    <span class="ledger-amount">${escapeHtml(roundAmount(company))}</span>
    <span class="ledger-chance"><span class="visually-hidden">Internship chance </span>${company.estimate.internChance}%</span>
  </li>`;
}

export function renderRecentCards(companies) {
  return recentlyFunded(companies, 6).map(renderFundedLine).join('');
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
      <div class="company-text">
        <h${headingLevel} class="company-name"><a class="company-open" href="${companyHref(company)}">${escapeHtml(company.name)}</a>${renderNewBadge(company)}${renderWebsiteLink(company)}</h${headingLevel}>
        ${renderOpenBadge(company)}
        <span class="row-status" data-row-status="${company.slug}">${starred ? renderStatusBadges(entry) : ''}</span>
        <p class="company-description">${escapeHtml(company.description)}</p>
        <p class="specimen" aria-label="Companies House number, city and field">${escapeHtml(specimenLabel(company))}</p>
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

// Column heads sort the list (Jakob's law: click a heading, get an arrow).
// Each column has one direction: the useful one.
const SORT_HEADS = [
  ['name', 'Company', 'A–Z', 'company-head'],
  ['area', 'Field and place', 'by field', ''],
  ['date', 'Latest round', 'newest first', 'round-head'],
  ['intern', 'Internship', 'highest first', 'figure-head'],
  ['potential', 'Potential', 'highest first', 'figure-head'],
  ['conf', 'Confidence', 'highest first', 'figure-head'],
];

function renderListHead(sort) {
  const heads = SORT_HEADS.map(([key, label, direction, className]) => {
    const on = sort === key;
    return `<button class="sort-head ${className}" type="button" data-sort-key="${key}" aria-pressed="${on}" title="Sort by ${label.toLowerCase()}, ${direction}">`
      + `<span>${label}</span><span class="sort-arrow" aria-hidden="true">${on ? (key === 'name' || key === 'area' ? '↑' : '↓') : '↕'}</span>`
      + `<span class="visually-hidden">, sort ${direction}</span></button>`;
  }).join('');
  return `<div class="list-head" role="group" aria-label="Sort the list">${heads}<span></span></div>`;
}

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

// An empty lane: a gel with nothing on it.
export const EMPTY_GEL = `<svg class="empty-gel" viewBox="0 0 120 80" aria-hidden="true" focusable="false">
      <rect x="0.5" y="0.5" width="119" height="79" rx="2" class="empty-gel-plate"/>
      <rect x="14" y="8" width="20" height="5" class="empty-gel-well"/><rect x="50" y="8" width="20" height="5" class="empty-gel-well is-chosen"/><rect x="86" y="8" width="20" height="5" class="empty-gel-well"/>
      <path d="M14 28h20M14 44h20M14 58h20M86 24h20M86 40h20M86 64h20" class="empty-gel-band"/>
      <path d="M60 22v44" class="empty-gel-lane"/>
    </svg>`;

export function renderEmptyState(total) {
  return `<div class="empty-state">
    ${EMPTY_GEL}
    <h3>Nothing ran in this lane</h3>
    <p>No company matches all of these filters. Try a shorter search, or clear the filters to see all ${total}.</p>
    <button class="button primary" type="button" data-clear-filters>${icon('funnel-x')}Clear filters</button>
  </div>`;
}

// With groupLabel, the list is split under headings (it must already be sorted by that label).
// The list, or its first `count` rows when it is drawn in pieces (renderListSlice
// adds the rest).
export function renderCompanyList(list, shortlist, { groupLabel, total, tracker, sort } = {}, count = list.length) {
  if (!list.length) return renderEmptyState(total);
  return renderListHead(sort) + renderListSlice(list, shortlist, { groupLabel, tracker }, 0, count).html;
}

// Rows from..to of the same list, for drawing a long list in pieces (the first
// screen at once, the rest in later tasks). `rows` continues the last open list
// (a group that started in an earlier piece); `html` holds whole new groups.
// Group headings always show the group's full count.
export function renderListSlice(list, shortlist, { groupLabel, tracker } = {}, from, to) {
  const end = Math.min(to, list.length);
  if (!groupLabel) {
    const rows = list.slice(from, end).map(company => renderCompanyRow(company, shortlist.has(company.slug), 3, tracker?.[company.slug])).join('');
    return from === 0 ? { rows: '', html: `<ol class="company-rows">${rows}</ol>` } : { rows, html: '' };
  }
  let rows = '';
  let html = '';
  let start = 0;
  for (const group of groupRuns(list, groupLabel)) {
    const stop = start + group.members.length;
    if (stop > from && start < end) {
      const members = group.members.slice(Math.max(0, from - start), end - start);
      const items = members.map(company => renderCompanyRow(company, shortlist.has(company.slug), 4, tracker?.[company.slug])).join('');
      if (start < from) rows += items;
      else {
        html += `<section class="list-group">
      <h3 class="group-head">${escapeHtml(group.label)}<span class="count">${group.members.length}</span></h3>
      <ol class="company-rows">${items}</ol>
    </section>`;
      }
    }
    start = stop;
  }
  return { rows, html };
}
