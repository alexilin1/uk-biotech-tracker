#!/usr/bin/env node
// Suggests new weights for the internship-chance model from approved outcome
// reports. It only prints a suggestion: a person decides whether to change
// model.js (and says so on the Method page).
//
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/calibrate.mjs
//   node scripts/calibrate.mjs --file reports.json     ([{ company_slug, outcome }])
//
// The keys are read from the environment only; nothing is written anywhere.
//
// How: each report is one example. The target is 100 when the student got a
// call, interview, internship or project, else 0. The features are the
// model's own factors for that company (team-size band, hiring news, recent
// funding, spinout, old funding). A least-squares fit is pulled towards the
// current points (ridge, as if each factor already had LAMBDA reports agreeing
// with the model), so a handful of reports can't swing a weight.

import { readFileSync } from 'node:fs';
import { COMPANIES } from '../data.js';
import { estimate, typicalRaisedByStage } from '../model.js';
import { isSuccess, calibrationBands, CALIBRATION_MIN_REPORTS } from '../outcomes-model.js';

export const LAMBDA = 10;

// The model's factors as named features, with today's points.
export const FEATURES = [
  { key: 'team10', label: 'Team of 2–4 (base)', current: 10 },
  { key: 'team18', label: 'Team of 5–9 (base)', current: 18 },
  { key: 'team28', label: 'Team of 10–19 (base)', current: 28 },
  { key: 'team38', label: 'Team of 20+ (base)', current: 38 },
  { key: 'hiring', label: 'Hiring or growth news', current: 15 },
  { key: 'recent', label: 'Funded in the last 12 months', current: 10 },
  { key: 'spinout', label: 'University spinout', current: 5 },
  { key: 'old', label: 'Last funding over two years ago', current: -5 },
];

export function featuresOf(estimateResult) {
  const row = Object.fromEntries(FEATURES.map(feature => [feature.key, 0]));
  for (const factor of estimateResult.internFactors) {
    if (factor.key === 'team') row[`team${factor.points}`] = 1;
    else if (factor.key in row) row[factor.key] = 1;
  }
  return FEATURES.map(feature => row[feature.key]);
}

// Solves A x = b (Gaussian elimination with partial pivoting).
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(M[row][col]) > Math.abs(M[pivot][col])) pivot = row;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = M[row][col] / M[col][col];
      for (let k = col; k <= n; k += 1) M[row][k] -= factor * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

// examples: [{ features: [0/1…], target: 0|100 }]. Returns suggested points per feature.
export function suggestWeights(examples, lambda = LAMBDA) {
  const n = FEATURES.length;
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? lambda : 0)));
  const b = FEATURES.map(feature => lambda * feature.current);
  for (const { features, target } of examples) {
    for (let i = 0; i < n; i += 1) {
      if (!features[i]) continue;
      b[i] += features[i] * target;
      for (let j = 0; j < n; j += 1) A[i][j] += features[i] * features[j];
    }
  }
  const weights = solve(A, b);
  return FEATURES.map((feature, i) => ({
    ...feature,
    reports: examples.filter(example => example.features[i]).length,
    suggested: Math.round(weights[i]),
  }));
}

export function buildExamples(reports, companies = COMPANIES) {
  const typical = typicalRaisedByStage(companies);
  const bySlug = new Map(companies.map(company => [company.slug, estimate(company, typical)]));
  return reports.filter(report => bySlug.has(report.company_slug)).map(report => ({
    slug: report.company_slug,
    chance: bySlug.get(report.company_slug).internChance,
    features: featuresOf(bySlug.get(report.company_slug)),
    target: isSuccess(report.outcome) ? 100 : 0,
  }));
}

async function loadReports(args) {
  const file = args.includes('--file') ? args[args.indexOf('--file') + 1] : null;
  if (file) return JSON.parse(readFileSync(file, 'utf8'));
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (from your password manager, never committed), or pass --file reports.json.');
  const headers = key.startsWith('sb_') ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };
  const response = await fetch(`${url}/rest/v1/outcome_reports?select=company_slug,outcome&status=eq.approved&limit=20000`, { headers });
  if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
  return response.json();
}

async function main() {
  const reports = await loadReports(process.argv.slice(2));
  const examples = buildExamples(reports);
  console.log(`Approved reports for companies on the site: ${examples.length}`);
  if (examples.length < CALIBRATION_MIN_REPORTS) {
    console.log(`Not enough yet: suggestions need at least ${CALIBRATION_MIN_REPORTS}.`);
    return;
  }
  const chances = new Map(examples.map(example => [example.slug, example.chance]));
  const bands = calibrationBands(reports.filter(report => chances.has(report.company_slug)), slug => chances.get(slug));
  console.log('\nPredicted vs reported (share with a call, interview, internship or project):');
  for (const band of bands.bands) console.log(`  ${band.band.padEnd(8)} reports ${String(band.reports).padEnd(14)} predicted ${band.predicted ?? '–'}%  reported ${band.reported ?? '–'}%`);
  console.log(`\nSuggested points (ridge λ=${LAMBDA}: each weight starts as if ${LAMBDA} reports agreed with today's value):`);
  for (const row of suggestWeights(examples)) {
    const change = row.suggested - row.current;
    console.log(`  ${row.label.padEnd(34)} now ${String(row.current).padStart(3)}  suggested ${String(row.suggested).padStart(3)}  (${change >= 0 ? '+' : ''}${change}; ${row.reports} reports)`);
  }
  console.log('\nThe founders’ +30 is left out: it comes from the companies, not public data. Students who report are self-selected: change model.js by hand, and note it on the Method page.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
