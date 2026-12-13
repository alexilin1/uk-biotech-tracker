#!/usr/bin/env node
// Makes the image shown when the site is shared (Open Graph / Twitter):
// og-image.svg, the home page's headline, gel figure (drawn from the data) and
// one engraved plate,
// then og-image.png (1200×630) rendered from it with Playwright.
//
//   node scripts/make-og-image.mjs
//
// Run it again when the number of companies changes. Playwright is only
// needed for the PNG; without it, the SVG is still written.

import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { COMPANIES } from '../data.js';
import { STAGES, estimate, typicalRaisedByStage } from '../model.js';
import { amountRanges, bandPosition, fieldOrder } from '../gel.js';

/* ---------- The gel figure, as on the home page ---------- */

// Light stains from styles.css (--stain-*), on paper.
const STAIN = {
  ther: '#5e4b91', gene: '#ae3d63', ai: '#2b66a0', dx: '#80620a',
  micro: '#4c7434', ind: '#23756c', tools: '#71563f', other: '#666158',
};

function renderGel(companies, { x, y, width, height }) {
  const ranges = amountRanges(companies);
  const lanes = fieldOrder(companies);
  const ladder = 64;
  const laneWidth = (width - ladder) / lanes.length;
  const top = y + 30;
  const run = height - 64;
  const rungs = [...STAGES].reverse().map((stage, i) => {
    const ry = top + (i + 0.5) / STAGES.length * run;
    return `<text x="${x + ladder - 14}" y="${ry + 4}" text-anchor="end" class="mono small">${stage}</text><line x1="${x + ladder - 10}" x2="${x + ladder}" y1="${ry}" y2="${ry}" stroke="#8f8778"/>`;
  }).join('');
  const body = lanes.map(({ field, count }, i) => {
    const lx = x + ladder + i * laneWidth + 4;
    const lw = laneWidth - 8;
    const bands = companies.filter(company => company.field === field)
      .map(company => `<rect x="${lx.toFixed(1)}" y="${(top + bandPosition(company, ranges) * run).toFixed(1)}" width="${lw.toFixed(1)}" height="2.4" fill="${STAIN[field]}" opacity="0.85"/>`).join('');
    return `<rect x="${lx.toFixed(1)}" y="${y + 8}" width="${lw.toFixed(1)}" height="8" fill="none" stroke="#8f8778"/>${bands}
      <text x="${(lx + lw / 2).toFixed(1)}" y="${y + height - 12}" text-anchor="middle" class="mono small ink">${field.toUpperCase()}</text>
      <text x="${(lx + lw / 2).toFixed(1)}" y="${y + height + 6}" text-anchor="middle" class="mono small">${count}</text>`;
  }).join('');
  return `<rect x="${x + ladder}" y="${y}" width="${width - ladder}" height="${height + 16}" fill="#ece6da" stroke="#8f8778"/>${rungs}${body}`;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const typical = typicalRaisedByStage(COMPANIES);
const companies = COMPANIES.map(company => ({ ...company, estimate: estimate(company, typical) }));

// Pl. 1, the engraved tube rack (assets/illustrations), nested as its own
// <svg>: ink in the page's ink colour, its orange in the signal colour.
const plate = readFileSync(join(root, 'assets/illustrations/plate-companies.svg'), 'utf8')
  .replace(/ width="\d+" height="\d+"/, ' x="492" y="290" width="128" height="150"')
  .replace(' aria-hidden="true"', '')
  .replace('fill="currentColor"', 'fill="#17150f"')
  .replace('var(--colour-signal, #FF4F00)', '#ff4f00');

// IBM Plex is embedded so the image looks the same wherever it's rendered.
const sans = readFileSync(join(root, 'fonts/ibm-plex-sans-latin-wght-normal.woff2')).toString('base64');
const mono = readFileSync(join(root, 'fonts/ibm-plex-mono-latin-400-normal.woff2')).toString('base64');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <style>
    @font-face { font-family: "Plex"; src: url(data:font/woff2;base64,${sans}) format("woff2"); font-weight: 100 700; }
    @font-face { font-family: "Plex Mono"; src: url(data:font/woff2;base64,${mono}) format("woff2"); }
    text { font-family: "Plex", system-ui, sans-serif; fill: #17150f; }
    .mono { font-family: "Plex Mono", ui-monospace, monospace; fill: #666054; letter-spacing: 0.04em; }
    .small { font-size: 13px; }
    .ink { fill: #17150f; }
  </style>
  <rect width="1200" height="630" fill="#f4f1ea"/>
  <line x1="72" x2="1128" y1="118" y2="118" stroke="#17150f" stroke-width="2"/>
  <g transform="translate(72 64)">
    <rect width="30" height="34" fill="none" stroke="#17150f" stroke-width="2"/>
    <rect x="6" y="8" width="7" height="2" fill="#17150f"/><rect x="17" y="8" width="7" height="2" fill="#17150f"/>
    <rect x="6" y="16" width="7" height="2" fill="#ff4f00"/><rect x="17" y="22" width="7" height="2" fill="#17150f"/>
  </g>
  <text x="118" y="90" font-size="26" font-weight="600">UK Biotech Tracker</text>
  <text x="1128" y="90" text-anchor="end" class="mono" font-size="16">AN INDEX OF UK EARLY-STAGE BIOTECH</text>
  <text font-size="58" font-weight="600" letter-spacing="-1.5">
    <tspan x="72" y="236">Find the UK biotech</tspan>
    <tspan x="72" y="304">startups worth</tspan>
    <tspan x="72" y="372">knocking on.</tspan>
  </text>
  <text x="72" y="470" font-size="26" fill="#47433a"><tspan font-family="Plex Mono" fill="#b33800">${companies.length}</tspan> early-stage startups, each with</text>
  <text x="72" y="506" font-size="26" fill="#47433a">an estimated internship chance.</text>
  <text x="72" y="576" class="mono" font-size="15">FIG. 1  EVERY STARTUP AS A BAND, ONE LANE PER FIELD</text>
  ${plate}
  ${renderGel(companies, { x: 640, y: 160, width: 488, height: 400 })}
</svg>
`;

writeFileSync(join(root, 'og-image.svg'), svg);
console.log('Wrote og-image.svg');

// A local install, or a global one found through NODE_PATH.
let playwright;
try {
  playwright = await import('playwright');
} catch {
  try {
    playwright = createRequire(import.meta.url)('playwright');
  } catch {
    console.log('Playwright is not installed, so og-image.png was not updated.');
    process.exit(0);
  }
}
const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<!DOCTYPE html><html><body style="margin:0">${svg}</body></html>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(root, 'og-image.png') });
await browser.close();
console.log('Wrote og-image.png');
