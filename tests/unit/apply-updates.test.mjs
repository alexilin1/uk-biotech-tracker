// scripts/apply-updates.mjs: approved corrections land in the right company,
// only allowed fields change, and every change keeps its source.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyUpdates } from '../../scripts/apply-updates.mjs';

const data = readFileSync(new URL('../../data.js', import.meta.url), 'utf8');

async function load(text) {
  const file = join(mkdtempSync(join(tmpdir(), 'apply-')), 'data.mjs');
  writeFileSync(file, text);
  return (await import(file)).COMPANIES;
}

test('applies allowed fields with their sources, skips the rest', async () => {
  const { text, applied, skipped } = applyUpdates(data, [
    { id: 'u1', company_slug: 'octopath-ai', changes: [
      { field: 'teamSize', to: '14', sourceUrl: 'https://example.org/team' },
      { field: 'careersUrl', to: 'https://octopath.ai/jobs', sourceUrl: 'https://octopath.ai/' },
      { field: 'slug', to: 'hijack', sourceUrl: 'https://example.org/x' },
      { field: 'city', to: 'Leeds' },
    ] },
    { id: 'u2', company_slug: 'no-such-company', changes: [{ field: 'city', to: 'X', sourceUrl: 'https://example.org/' }] },
  ], '2026-12-12');
  assert.deepEqual(applied, ['u1']);
  assert.equal(skipped[0].id, 'u2');
  const companies = await load(text);
  const before = await load(data);
  assert.equal(companies.length, before.length);
  const octopath = companies.find(company => company.slug === 'octopath-ai');
  assert.equal(octopath.teamSize, '14');
  assert.equal(octopath.careersUrl, 'https://octopath.ai/jobs');
  assert.equal(octopath.careersSource, 'https://octopath.ai/');
  assert.equal(octopath.city, 'London');
  assert.ok(octopath.moreSources.includes('https://example.org/team'));
  assert.equal(octopath.lastVerified, '2026-12-12');
  // Every other company is untouched.
  const others = companies.filter(company => company.slug !== 'octopath-ai');
  assert.deepEqual(others, before.filter(company => company.slug !== 'octopath-ai'));
});

test('quotes and backslashes in values stay inside the string', async () => {
  const { text } = applyUpdates(data, [{ id: 'u3', company_slug: 'octopath-ai', changes: [
    { field: 'description', to: 'AI "pathology" \\ $& tools", evil: "x', sourceUrl: 'https://example.org/d' },
  ] }]);
  const companies = await load(text);
  assert.equal(companies[0].description, 'AI "pathology" \\ $& tools", evil: "x');
  assert.equal(companies[0].evil, undefined);
});
