#!/usr/bin/env node
// Makes the image shown when the site is shared (Open Graph / Twitter):
// og-image.svg, drawn from the data like the dot field on the home page,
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
import { estimate, typicalRaisedByStage } from '../model.js';
import { renderDotField } from '../views-list.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const typical = typicalRaisedByStage(COMPANIES);
const companies = COMPANIES.map(company => ({ ...company, estimate: estimate(company, typical) }));

// The dark-mode field colours from styles.css.
const FIELD_COLOURS = {
  ther: '#a78bfa', gene: '#f06595', ai: '#4dabf7', dx: '#ffa94d',
  micro: '#51cf66', ind: '#a9e34b', tools: '#3bc9db', other: '#a1aab3',
};

// The home page's dot field, placed on the right and coloured without CSS variables.
const field = renderDotField(companies)
  .replace('<svg class="dot-field"', '<svg x="700" y="80" width="460" height="470" preserveAspectRatio="xMidYMid meet"')
  .replace(/ aria-hidden="true" focusable="false"/, '');
const fills = Object.entries(FIELD_COLOURS).map(([key, colour]) => `.field-${key} { fill: ${colour}; }`).join('\n    ');

// Space Grotesk is embedded so the image looks the same wherever it's rendered.
const font = readFileSync(join(root, 'fonts/space-grotesk-latin-wght-normal.woff2')).toString('base64');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <style>
    @font-face { font-family: "Space Grotesk"; src: url(data:font/woff2;base64,${font}) format("woff2"); font-weight: 300 700; }
    text { font-family: "Space Grotesk", system-ui, sans-serif; }
    .colony { fill-opacity: 0.9; }
    ${fills}
  </style>
  <defs>
    <radialGradient id="glow" cx="0.78" cy="0.45" r="0.6">
      <stop offset="0" stop-color="#45d3b2" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#45d3b2" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#0b1513"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <g transform="translate(72 72)">
    <rect width="56" height="56" rx="16" fill="#45d3b2"/>
    <circle cx="28" cy="28" r="18.4" fill="none" stroke="#04211b" stroke-width="3"/>
    <circle cx="21.9" cy="24.5" r="5.6" fill="#b9ec4a"/>
    <circle cx="34.1" cy="32.4" r="4.2" fill="#04211b"/>
    <circle cx="31.5" cy="19.3" r="2.6" fill="#04211b"/>
    <circle cx="22.8" cy="35.9" r="2.1" fill="#04211b"/>
  </g>
  <text x="144" y="110" font-size="30" font-weight="600" fill="#e6efec">UK Biotech Tracker</text>
  <text font-size="64" font-weight="700" fill="#e6efec" letter-spacing="-1.5">
    <tspan x="72" y="262">Find the UK biotech</tspan>
    <tspan x="72" y="340">startups worth</tspan>
    <tspan x="72" y="418">writing to.</tspan>
  </text>
  <text x="72" y="500" font-size="30" font-weight="500" fill="#b4c4be"><tspan fill="#45d3b2" font-weight="700">${companies.length}</tspan> early-stage startups, each with</text>
  <text x="72" y="542" font-size="30" font-weight="500" fill="#b4c4be">an estimated internship chance</text>
  ${field}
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
