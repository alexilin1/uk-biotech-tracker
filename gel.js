// Fig. 1, the home page's gel: one lane per field, one band per startup. Like
// a real gel, bigger things travel less: Series A companies sit near the wells,
// early-stage ones run furthest. Within a stage, a known round amount places a
// band higher (bigger) or lower; unknown amounts spread evenly. Click a lane
// to show only that field; when the filters change, bands that drop out fade
// and the lanes move to their new order (pose to pose, with flip).

import { FIELDS, STAGES, parseAmountUsd, stageLabel } from './model.js';
import { escapeHtml } from './format.js';
import { flip, reducedMotion, EASE } from './motion.js';

// Top to bottom: the order bands travel, least to most.
const STAGE_ROWS = [...STAGES].reverse();
// Short rung labels (the full names are on each company's row and page).
const RUNG = { 'Series A': 'Series A', Seed: 'Seed', 'Pre-seed': 'Pre-seed', Grant: 'Grant', Early: 'Early' };
const ROW_HEIGHT = 1 / STAGE_ROWS.length;
const SPREAD = ROW_HEIGHT * 0.62;

// A steady pseudo-random number from a slug, so bands don't jump between visits.
function hash(text) {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

export function bandPosition(company, amountRange) {
  const row = Math.max(0, STAGE_ROWS.indexOf(company.stage));
  const amount = parseAmountUsd(company.latestRound);
  let within = hash(company.slug);
  if (amount && amountRange[company.stage]) {
    const [low, high] = amountRange[company.stage];
    // Bigger rounds travel less: higher in the row.
    within = high > low ? 1 - (Math.log(amount) - Math.log(low)) / (Math.log(high) - Math.log(low)) : 0.5;
  }
  return (row + 0.5) * ROW_HEIGHT + (within - 0.5) * SPREAD;
}

export function amountRanges(companies) {
  const ranges = {};
  for (const company of companies) {
    const amount = parseAmountUsd(company.latestRound);
    if (!amount) continue;
    const range = ranges[company.stage] ||= [amount, amount];
    range[0] = Math.min(range[0], amount);
    range[1] = Math.max(range[1], amount);
  }
  return ranges;
}

export const fieldOrder = companies => Object.keys(FIELDS)
  .map(field => ({ field, count: companies.filter(company => company.field === field).length }))
  .filter(lane => lane.count)
  .sort((a, b) => b.count - a.count);

// With `links`, each lane is a link to the list filtered to its field (the Fields page).
export function renderGel(companies, { links = false } = {}) {
  const ranges = amountRanges(companies);
  const ladder = STAGE_ROWS.map((stage, i) => `<span class="gel-rung" style="top:${((i + 0.5) * ROW_HEIGHT * 100).toFixed(2)}%">${escapeHtml(RUNG[stage] || stageLabel(stage))}</span>`).join('');
  const lanes = fieldOrder(companies).map(({ field, count }) => {
    const bands = companies.filter(company => company.field === field)
      .map(company => `<i data-slug="${company.slug}" style="top:${(bandPosition(company, ranges) * 100).toFixed(2)}%"></i>`).join('');
    const label = FIELDS[field].label;
    const open = links
      ? `<a class="gel-lane field-${field}" href="#/?field=${field}" data-lane="${field}" aria-label="${field.toUpperCase()} ${count}: ${escapeHtml(label)}, ${count} startups. Open the list of them">`
      : `<button class="gel-lane field-${field}" type="button" data-field-filter="${field}" data-lane="${field}" aria-pressed="false" aria-label="${field.toUpperCase()} ${count}: ${escapeHtml(label)}, ${count} startups. Show only this field">`;
    return `${open}
      <span class="gel-well" aria-hidden="true"></span>
      <span class="gel-bands" aria-hidden="true">${bands}</span>
      <span class="gel-lane-label" aria-hidden="true"><span class="gel-lane-name">${escapeHtml(field.toUpperCase())}</span><span class="gel-lane-count" data-lane-count>${count}</span></span>
    ${links ? '</a>' : '</button>'}`;
  }).join('');
  return `<div class="gel-plate">
      <div class="gel-ladder" aria-hidden="true"><span class="gel-well"></span>${ladder}</div>
      <div class="gel-lanes" role="group" aria-label="${links ? 'Fields' : 'Fields: show one'}">${lanes}</div>
    </div>
    <dl class="gel-key" aria-hidden="true">${fieldOrder(companies).map(({ field }) => `<div class="field-${field}"><dt>${field.toUpperCase()}</dt><dd>${escapeHtml(FIELDS[field].label)}</dd></div>`).join('')}</dl>`;
}

// Shows the current filters on the gel: the chosen lane is pressed, bands that
// don't match fade (a crossfade, never a move), and the lanes reorder by how
// many bands still match. `animate: false` while typing (used most, animated least).
export function updateGel(root, { visible, field, animate = true }) {
  if (!root) return;
  const lanesBox = root.querySelector('.gel-lanes');
  if (!lanesBox) return;
  const lanes = [...lanesBox.querySelectorAll('.gel-lane')];
  const counts = new Map();
  for (const lane of lanes) {
    let n = 0;
    for (const band of lane.querySelectorAll('.gel-bands i')) {
      const on = visible.has(band.dataset.slug);
      band.classList.toggle('is-out', !on);
      if (on) n++;
    }
    counts.set(lane, n);
    lane.setAttribute('aria-pressed', String(lane.dataset.lane === field));
    lane.classList.toggle('is-empty', n === 0);
    lane.querySelector('[data-lane-count]').textContent = n;
    const label = FIELDS[lane.dataset.lane].label;
    lane.setAttribute('aria-label', `${lane.dataset.lane.toUpperCase()} ${n}: ${label}, ${n} startup${n === 1 ? '' : 's'} shown. ${lane.dataset.lane === field ? 'Showing only this field; press to show all' : 'Show only this field'}`);
  }
  const order = [...lanes].sort((a, b) => counts.get(b) - counts.get(a) || lanes.indexOf(a) - lanes.indexOf(b));
  const same = order.every((lane, i) => lanesBox.children[i] === lane);
  if (same) return;
  const reorder = () => order.forEach(lane => lanesBox.append(lane));
  if (animate) flip(lanes, reorder, { duration: 250, easing: EASE.inOut });
  else reorder();
}

// The hero's staging on the first visit: the figure runs first (bands travel
// out of the wells), then the headline and the search settle in. The figure is
// allowed to take longer than UI motion; the rest stays under 250 ms.
export function revealHero(hero) {
  if (!hero || reducedMotion() || typeof Element.prototype.animate !== 'function') return;
  const lanes = hero.querySelectorAll('.gel-bands');
  lanes.forEach((bands, i) => bands.animate(
    [{ transform: 'scaleY(0.04)', opacity: 0.2 }, { transform: 'scaleY(1)', opacity: 1 }],
    { duration: 900, delay: 60 + i * 45, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
  ));
  // Not from opacity 0: the headline counts as painted from the first frame.
  const step = (selector, delay) => hero.querySelector(selector)?.animate(
    [{ transform: 'translateY(10px)', opacity: 0.35 }, { transform: 'none', opacity: 1 }],
    { duration: 250, delay, easing: EASE.out, fill: 'backwards' },
  );
  step('.hero-title', 260);
  step('.hero-pitch', 340);
  step('.hero-search', 420);
  step('.hero-for-you', 480);
}
