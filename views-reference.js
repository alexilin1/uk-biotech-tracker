// Reference pages: "By field" and the checks on the Method page.

import { FIELDS, CARTA_TEAM, stageLabel } from './model.js';
import { escapeHtml, plural, percent } from './format.js';
import { icon } from './icons.js';
import { specimen } from './illustrations.js';
import { STAGE_ORDER, companyHref, fieldDot, renderFieldChip } from './ui.js';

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
    return `<tr>${row(renderFieldChip(field), group)}</tr>`;
  }).join('');
  const stageHeads = STAGE_ORDER.map(stage => `<th scope="col">${stageLabel(stage)}</th>`).join('');
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="Fields summary, scrolls sideways"><table class="data-table">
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
      <div class="field-group-head field-${field}">
        ${specimen(field, 'specimen-art field-group-art')}
        <h2 id="field-${field}">${fieldDot(field)}${label}</h2>
        <span class="count">${group.length}</span>
        <a class="text-link" href="#/?field=${field}">Show in list${icon('arrow-right')}</a>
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
