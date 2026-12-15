// The placement agents, offline: every parser, ATS detection, robots.txt, the
// keyword rules, dedupe and merge, scoring thresholds, expiry, the LinkedIn
// path, and a test that fails if anything requests a linkedin.com URL.
// Fixtures: tests/fixtures/agents (made-up employers, each API's shape).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectBoards, boardEndpoint, parseBoard, parseSmartRecruitersDetail } from '../../agents/lib/ats.mjs';
import { parseRobots, robotsAllows } from '../../agents/lib/robots.mjs';
import { createHttp, isBlockedUrl, BlockedHostError, userAgent } from '../../agents/lib/http.mjs';
import { classify, score, decide, ukStatus, mapType } from '../../agents/lib/rules.mjs';
import { statedLocations, closingDate, startDate, duration, pay, eligibilitySummary, normaliseTitle, titleSimilarity, parseDate } from '../../agents/lib/text.mjs';
import { matchProgramme, matchPosting, cycleYear } from '../../agents/lib/dedupe.mjs';
import { employerIndex } from '../../agents/lib/sites.mjs';
import { memoryStore } from '../../agents/lib/store.mjs';
import { snapshot } from '../../agents/lib/snapshot.mjs';
import { healthReport } from '../../agents/lib/health.mjs';
import { createClassifier, CLASSIFY_SCHEMA } from '../../agents/lib/llm.mjs';
import { parseReed, parseAdzuna, collectJobBoards } from '../../agents/collect-jobboards.mjs';
import { collectAts } from '../../agents/collect-ats.mjs';
import { collectCareers, studentLinks } from '../../agents/collect-careers.mjs';
import { createVerifier } from '../../agents/verify.mjs';
import { processSubmissions } from '../../agents/submissions.mjs';
import { expirePostings } from '../../agents/expire.mjs';
import { run } from '../../agents/run.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIX = join(ROOT, 'tests/fixtures/agents');
const fixture = name => readFileSync(join(FIX, name), 'utf8');
const json = name => JSON.parse(fixture(name));
const baseConfig = JSON.parse(readFileSync(join(ROOT, 'agents/config.json'), 'utf8'));
const config = structuredClone(baseConfig);
const TODAY = '2026-12-15';
const NOW = `${TODAY}T05:00:00.000Z`;

// A fake network: URL -> { status, body, headers }. Records every request and
// throws on LinkedIn, so any attempt fails the test even if the guard broke.
function fakeFetch(routes) {
  const requested = [];
  const impl = async (url, init = {}) => {
    requested.push(url);
    if (/linkedin\.com|lnkd\.in|licdn\.com/i.test(url)) throw new Error(`LinkedIn was requested: ${url}`);
    const route = typeof routes === 'function' ? routes(url, init) : routes[url];
    if (!route) return new Response('not found', { status: 404 });
    return new Response(route.body ?? '', { status: route.status || 200, headers: route.headers || {} });
  };
  return { impl, requested };
}
const http = (routes, extra = {}) => {
  const fake = fakeFetch(routes);
  return { ...createHttp({ config, fetchImpl: fake.impl, wait: async () => {}, ...extra }), requested: fake.requested };
};

const EMPLOYERS = [
  { slug: 'example-bio', name: 'Example Bio', kind: 'startup', pages: ['https://examplebio.co.uk/careers'], careersHub: '' },
  { slug: 'example-gen', name: 'Example Genomics', kind: 'startup', pages: [], careersHub: '' },
  { slug: 'example-pharma', name: 'Example Pharma', kind: 'programme', pages: ['https://examplepharma.co.uk/early-careers'], careersHub: 'https://examplepharma.co.uk/early-careers' },
];
const index = employerIndex(EMPLOYERS);
const PROGRAMMES = [{ id: 'example-pharma-chemistry-placement', companySlug: 'example-pharma', company: 'Example Pharma', programmeName: 'Industrial Placement: Medicinal Chemistry', type: 'Year in industry', function: 'R&D lab', cycle: 'Placement 2027–28' }];

/* ---------- Parsers ---------- */

test('Greenhouse parser keeps facts and decodes the HTML content', () => {
  const jobs = parseBoard({ ats: 'greenhouse', token: 'examplebio' }, json('greenhouse.json'));
  assert.equal(jobs.length, 3);
  assert.equal(jobs[0].sourceJobId, 'examplebio:1001');
  assert.deepEqual(jobs[0].locations, ['Cambridge, United Kingdom', 'Cambridge']);
  assert.match(jobs[0].text, /Closing date: 31 January 2027/);
  assert.equal(jobs[0].applyUrl, 'https://job-boards.greenhouse.io/examplebio/jobs/1001');
});

test('Lever, Ashby, Workable, Recruitee, Teamtailor and SmartRecruiters parsers', () => {
  const lever = parseBoard({ ats: 'lever', token: 'examplegen' }, json('lever.json'));
  assert.equal(lever[0].title, 'Summer Internship - Bioinformatics');
  assert.deepEqual(lever[0].locations, ['London']);
  assert.match(lever[0].text, /28 February 2027/);
  const ashby = parseBoard({ ats: 'ashby', token: 'exampletx' }, json('ashby.json'));
  assert.equal(ashby[0].pay, '£21K');
  assert.equal(ashby[0].sourceUrl, 'https://jobs.ashbyhq.com/exampletx/9f8e');
  const workable = parseBoard({ ats: 'workable', token: 'examplelabs' }, json('workable.json'));
  assert.equal(workable[0].sourceJobId, 'examplelabs:ABC123');
  assert.ok(workable[0].locations.includes('Manchester, England, United Kingdom'));
  const recruitee = parseBoard({ ats: 'recruitee', token: 'examplecro' }, json('recruitee.json'));
  assert.equal(recruitee[0].closesDate, '2027-02-15');
  const tt = parseBoard({ ats: 'teamtailor', token: 'exampledx' }, fixture('teamtailor.rss'));
  assert.equal(tt[0].title, 'Summer Student - Formulation Science');
  assert.deepEqual(tt[0].locations, ['Dundee']);
  assert.match(tt[0].text, /eight week summer student/);
  const sr = parseBoard({ ats: 'smartrecruiters', token: 'ExamplePharma' }, json('smartrecruiters.json'));
  assert.equal(sr[0].applyUrl, 'https://jobs.smartrecruiters.com/ExamplePharma/744000001');
  assert.ok(sr[0].locations.includes('United Kingdom'));
  assert.match(parseSmartRecruitersDetail(json('smartrecruiters-detail.json')), /12 month placement/);
});

test('Reed and Adzuna parsers keep the minimum, and never a predicted salary', () => {
  const reed = parseReed(json('reed.json'));
  assert.equal(reed[0].closesDate, '2027-01-15');
  assert.equal(reed[0].pay, '£21,000 a year');
  assert.equal(reed[0].employerConfirmed, false);
  assert.equal(reed[1].pay, '');
  const adzuna = parseAdzuna(json('adzuna.json'));
  assert.equal(adzuna[0].title, 'Summer Internship - Biotech');
  assert.equal(adzuna[0].pay, '', 'Adzuna predicted salaries are not stated pay');
});

test('job boards are skipped without keys and use the API with them', async () => {
  const none = await collectJobBoards({ http: http({}), config, env: {} });
  assert.equal(none.candidates.length, 0);
  const on = structuredClone(config);
  on.sources.reed.enabled = true;
  on.sources.reed.ignoreRobots = true;
  on.jobBoardSearches = ['"placement year" biology'];
  const h = http(url => (url.startsWith('https://www.reed.co.uk/api/') ? { body: fixture('reed.json') } : null));
  const result = await collectJobBoards({ http: h, config: on, env: { REED_API_KEY: 'test' } });
  assert.equal(result.candidates.length, 2);
  assert.ok(h.requested.every(url => !url.includes('robots.txt')), 'ignoreRobots skips robots.txt only when switched on');
});

/* ---------- Board detection ---------- */

test('detects every supported ATS from links on a careers page', () => {
  const html = `
    <a href="https://boards.greenhouse.io/examplebio">Jobs</a>
    <script src="https://boards.greenhouse.io/embed/job_board/js?for=otherbio"></script>
    <a href="https://jobs.lever.co/examplegen/">Lever</a>
    <a href="https://jobs.eu.lever.co/eucompany">EU Lever</a>
    <iframe src="https://jobs.ashbyhq.com/ExampleTx/embed"></iframe>
    <a href="https://jobs.smartrecruiters.com/ExamplePharma">SR</a>
    <a href="https://apply.workable.com/example-labs/">Workable</a>
    <a href="https://examplecro.recruitee.com/">Recruitee</a>
    <a href="https://exampledx.teamtailor.com/jobs">TT</a>`;
  const found = detectBoards(html);
  const keys = found.map(b => `${b.ats}:${b.token}`);
  for (const key of ['greenhouse:examplebio', 'greenhouse:otherbio', 'lever:examplegen', 'lever:eucompany', 'ashby:ExampleTx', 'smartrecruiters:ExamplePharma', 'workable:example-labs', 'recruitee:examplecro', 'teamtailor:exampledx']) assert.ok(keys.includes(key), key);
  assert.equal(found.find(b => b.token === 'eucompany').region, 'eu');
  assert.equal(boardEndpoint(found.find(b => b.token === 'eucompany')), 'https://api.eu.lever.co/v0/postings/eucompany?mode=json');
  assert.equal(boardEndpoint({ ats: 'greenhouse', token: 'examplebio' }), 'https://boards-api.greenhouse.io/v1/boards/examplebio/jobs?content=true');
  assert.equal(boardEndpoint({ ats: 'ashby', token: 'ExampleTx' }), 'https://api.ashbyhq.com/posting-api/job-board/ExampleTx?includeCompensation=true');
  assert.deepEqual(detectBoards('<a href="https://jobs.lever.co/api">x</a><a href="https://example.com">y</a>'), []);
});

/* ---------- Politeness ---------- */

test('robots.txt: longest match wins, Allow wins ties, our group or *', () => {
  const robots = parseRobots('User-agent: *\nDisallow: /api/\nAllow: /api/public\n\nUser-agent: OtherBot\nDisallow: /');
  assert.equal(robotsAllows(robots, 'https://x.com/api/private'), false);
  assert.equal(robotsAllows(robots, 'https://x.com/api/public/jobs'), true);
  assert.equal(robotsAllows(robots, 'https://x.com/careers'), true);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow: /*.pdf$'), 'https://x.com/a.pdf'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow:'), 'https://x.com/a'), true);
});

test('the fetcher obeys robots.txt, sends a contact User-Agent and spaces requests per host', async () => {
  const seen = [];
  const waits = [];
  let clock = 0;
  const fetchImpl = async (url, init) => {
    seen.push({ url, ua: init.headers['user-agent'] });
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /private', { status: 200 });
    return new Response('{}', { status: 200, headers: { etag: '"v1"' } });
  };
  const h = createHttp({ config, fetchImpl, now: () => clock, wait: async ms => { waits.push(ms); clock += ms; } });
  assert.equal((await h.get('https://x.example/private/jobs')).blockedByRobots, true);
  await h.get('https://x.example/jobs', { type: 'json' });
  await h.get('https://x.example/jobs2', { type: 'json' });
  assert.ok(waits.some(ms => ms >= 900), 'waits about a second between requests to one host');
  assert.ok(seen.every(r => r.ua.startsWith('UKBiotechTrackerBot/1.0')));
  process.env.AGENTS_CONTACT_EMAIL = 'agents@example.org';
  assert.match(userAgent(config), /contact agents@example\.org\)$/);
  delete process.env.AGENTS_CONTACT_EMAIL;
});

test('the fetcher sends ETags back and uses the cached copy on 304', async () => {
  let calls = 0;
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    calls += 1;
    if (init.headers['if-none-match'] === '"v1"') return new Response(null, { status: 304 });
    return new Response('{"jobs":[1]}', { status: 200, headers: { etag: '"v1"' } });
  };
  const h = createHttp({ config, fetchImpl, wait: async () => {} });
  const first = await h.get('https://y.example/board', { type: 'json' });
  const second = await h.get('https://y.example/board', { type: 'json' });
  assert.deepEqual(first.data, { jobs: [1] });
  assert.equal(second.notModified, true);
  assert.deepEqual(second.data, { jobs: [1] });
  assert.equal(calls, 2);
});

test('the fetcher backs off and retries on 429 and 5xx', async () => {
  let n = 0;
  const waits = [];
  const fetchImpl = async url => {
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    n += 1;
    return n < 3 ? new Response('busy', { status: 503 }) : new Response('ok', { status: 200 });
  };
  const h = createHttp({ config, fetchImpl, wait: async ms => waits.push(ms) });
  const result = await h.get('https://z.example/x', { useCache: false });
  assert.equal(result.ok, true);
  assert.ok(waits.filter(ms => ms >= 2000).length >= 2);
});

/* ---------- LinkedIn: never requested ---------- */

test('LinkedIn URLs are refused before any request is made', async () => {
  for (const url of ['https://www.linkedin.com/jobs/view/123', 'https://uk.linkedin.com/company/x', 'https://lnkd.in/abc', 'https://media.licdn.com/x.png']) {
    assert.equal(isBlockedUrl(url), true, url);
  }
  assert.equal(isBlockedUrl('https://notlinkedin.com/x'), false);
  const h = http({});
  await assert.rejects(h.get('https://www.linkedin.com/jobs/view/123'), BlockedHostError);
  assert.equal(h.requested.length, 0);
});

test('no agent source code fetches linkedin.com', () => {
  const files = [];
  const walk = dir => { for (const entry of readdirSync(dir, { withFileTypes: true })) { if (entry.name.startsWith('.')) continue; const p = join(dir, entry.name); if (entry.isDirectory()) walk(p); else if (/\.(mjs|js)$/.test(entry.name)) files.push(p); } };
  walk(join(ROOT, 'agents'));
  for (const file of files) {
    const code = readFileSync(file, 'utf8').split('\n').filter(line => !/^\s*(\/\/|\*)/.test(line)).join('\n');
    assert.doesNotMatch(code, /https?:\/\/[a-z.]*linkedin\.com/i, `${file} mentions a linkedin.com URL`);
    assert.doesNotMatch(code, /puppeteer|playwright|apify/i, `${file} uses a headless browser or scraping service`);
  }
});

/* ---------- Rules ---------- */

const posting = (title, extra = {}) => ({ title, text: '', locations: ['London, UK'], employer: 'Example Bio', ...extra });

test('rules: student keywords, exclusions, UK and type mapping', () => {
  assert.equal(classify(posting('Industrial Placement Student - Chemistry'), config).verdict, 'student');
  assert.equal(classify(posting('Industrial Placement Student - Chemistry'), config).type, 'Year in industry');
  assert.equal(classify(posting('Summer Intern, Data Science'), config).type, 'Summer internship');
  assert.equal(classify(posting('Spring Week 2027'), config).type, 'Spring week');
  assert.equal(classify(posting('Insight Day: Life at Example'), config).type, 'Insight day');
  assert.equal(classify(posting('Senior Scientist'), config).verdict, 'not_student');
  assert.equal(classify(posting('Clinical Operations Manager'), config).verdict, 'not_student');
  assert.equal(classify(posting('Summer Intern', { locations: ['Boston, MA, United States'] }), config).verdict, 'not_student');
  assert.equal(classify(posting('International Sales Executive'), config).verdict, 'not_student', '"intern" is a whole word');
  assert.equal(classify(posting('Research Assistant', { text: 'This undergraduate placement is a 12 month sandwich year.' }), config).verdict, 'unsure');
  assert.equal(classify(posting('Placement Manager'), config).verdict, 'unsure', 'a student word and an exclusion: let a person or the model decide');
  assert.equal(ukStatus(posting('Intern', { locations: [] }), config), 'unknown');
  assert.equal(ukStatus(posting('Intern', { locations: ['Remote, UK'] }), config), 'uk');
  assert.equal(ukStatus(posting('Intern', { locations: ['Dublin, Ireland'] }), config), 'not_uk');
  assert.equal(ukStatus(posting('HR Intern', { locations: [], applyUrl: 'https://careers.example.com/job/Kuala-Lumpur-HR-Intern/123/' }), config), 'not_uk');
  assert.equal(classify(posting('Summer Intern - Data', { text: 'A 12 month industrial placement' }), config).typeFromTitle, true);
  assert.equal(classify(posting('Student Placement', { text: 'A 12 month industrial placement' }), config).typeFromTitle, false);
  assert.equal(mapType(posting('Graduate Programme 2027'), config), 'Graduate scheme');
  assert.equal(classify(posting('Summer Intern'), config).function, 'Other');
  assert.equal(classify(posting('Summer Intern - Bioinformatics'), config).function, 'Data & computational');
  assert.equal(classify(posting('Regulatory Affairs Placement'), config).function, 'Regulatory');
});

test('text: stated facts only, empty when not stated', () => {
  assert.equal(closingDate('Closing date: 31 January 2027'), '2027-01-31');
  assert.equal(closingDate('Applications close on 28th Feb 2027.'), '2027-02-28');
  assert.equal(closingDate('Apply by 15/01/2027'), '2027-01-15');
  assert.equal(closingDate('We review applications as they arrive.'), '');
  assert.equal(parseDate('31 February 2027'), '');
  assert.equal(startDate('Starting in September 2027 at our site'), 'September 2027');
  assert.equal(duration('A twelve month placement'), '12 months');
  assert.equal(duration('10-week summer internship'), '10 weeks');
  assert.equal(duration('no length given'), '');
  assert.equal(pay('Salary: £22,500 per annum.'), '£22,500 per annum');
  assert.equal(pay('Competitive salary'), '');
  assert.match(eligibilitySummary('For penultimate year undergraduates studying chemistry; your degree includes a placement year. You must have the right to work in the UK.'), /^For penultimate-year students .*chemistry.*right to work/);
  assert.equal(eligibilitySummary('Join a great team.'), '');
  assert.equal(normaliseTitle('Industrial Placement 2027-28 (12 months)'), 'industrial placement 12month');
  assert.deepEqual(statedLocations('Summer Intern\nLocation: Maidenhead, Berkshire, United Kingdom Job Description: ...'), ['Maidenhead, Berkshire, United Kingdom']);
  assert.deepEqual(statedLocations('Registered office: Ramsgate Road, Sandwich'), [], 'only job-location labels count');
  assert.equal(eligibilitySummary('We work in neuroscience and oncology. You are studying chemistry.'), 'Studying chemistry.', 'subjects come from sentences about the student');
  assert.ok(titleSimilarity('Summer Internship - Data Science', 'Data Science Summer Internship 2027') > 0.7);
});

/* ---------- Dedupe and merge ---------- */

test('a new advert for a listed programme is attached to it, not added twice', () => {
  const match = matchProgramme({ companySlug: 'example-pharma', title: 'Industrial Placement - Medicinal Chemistry 2027', type: 'Year in industry', startDate: 'September 2027' }, PROGRAMMES);
  assert.equal(match.id, 'example-pharma-chemistry-placement');
  assert.equal(match.newCycle, false);
  assert.equal(matchProgramme({ companySlug: 'example-pharma', title: 'Industrial Placement - Medicinal Chemistry', type: 'Year in industry', startDate: 'September 2028' }, PROGRAMMES).newCycle, true);
  assert.equal(matchProgramme({ companySlug: 'example-pharma', title: 'Summer Internship - Finance', type: 'Summer internship' }, PROGRAMMES), null);
  assert.equal(matchProgramme({ companySlug: 'example-bio', title: 'Industrial Placement - Medicinal Chemistry', type: 'Year in industry' }, PROGRAMMES), null);
});

test('the same role from two sources is one posting; other cycles are not', () => {
  const rows = [{ id: 'r1', source: 'greenhouse', source_job_id: 'a:1', company_slug: 'example-bio', employer: 'Example Bio', title: 'Summer Internship - Data Science 2027', status: 'auto_published', employer_confirmed: true, start_date: 'June 2027' }];
  assert.equal(matchPosting({ source: 'reed', sourceJobId: '9', companySlug: 'example-bio', employer: 'Example Bio', title: 'Summer Internship – Data Science', startDate: 'June 2027' }, rows).row.id, 'r1');
  assert.equal(matchPosting({ source: 'reed', sourceJobId: '9', companySlug: 'example-bio', employer: 'Example Bio', title: 'Summer Internship - Data Science', startDate: 'June 2028' }, rows), null);
  assert.equal(matchPosting({ source: 'reed', sourceJobId: '9', companySlug: 'example-gen', employer: 'Example Genomics', title: 'Summer Internship - Data Science' }, rows), null);
  assert.equal(cycleYear({ closesDate: '2026-11-30' }), '2027');
  assert.equal(cycleYear({}), '');
});

/* ---------- Scoring thresholds ---------- */

test('auto-publish needs employer-confirmed, confidence >= 85, a known employer and publishing on', () => {
  const p = posting('Industrial Placement Student - Chemistry', { closesDate: '2027-01-31' });
  const result = classify(p, config, TODAY);
  const { confidence } = score(p, result, { config, employerSource: true, knownEmployer: true });
  assert.ok(confidence >= 85, `confidence ${confidence}`);
  const ok = { ...p, confidence, employerConfirmed: true, type: result.type };
  assert.equal(decide(ok, { config, knownEmployer: true, publishingEnabled: true }).status, 'auto_published');
  assert.equal(decide({ ...ok, employerConfirmed: false }, { config, knownEmployer: true, publishingEnabled: true }).status, 'queued');
  assert.equal(decide(ok, { config, knownEmployer: false, publishingEnabled: true }).status, 'queued');
  assert.equal(decide(ok, { config, knownEmployer: true, publishingEnabled: false }).status, 'queued', 'kill switch');
  assert.equal(decide({ ...ok, confidence: 84 }, { config, knownEmployer: true, publishingEnabled: true }).status, 'queued');
  assert.equal(decide({ ...ok, type: 'Graduate scheme' }, { config, knownEmployer: true, publishingEnabled: true }).status, 'queued');
  const jobBoard = score(p, result, { config, employerSource: false, knownEmployer: true }).confidence;
  assert.ok(jobBoard < 85, 'a job-board find alone never reaches the threshold');
});

/* ---------- The pipeline, offline ---------- */

const ROUTES = {
  'https://boards-api.greenhouse.io/v1/boards/examplebio/jobs?content=true': { body: fixture('greenhouse.json') },
  'https://api.lever.co/v0/postings/examplegen?mode=json': { body: fixture('lever.json') },
  'https://job-boards.greenhouse.io/examplebio/jobs/1001': { body: '<title>Industrial Placement Student - Analytical Chemistry (12 months, Sept 2027)</title><p>Closing date: 31 January 2027. Salary: £22,500 per annum.</p>' },
  'https://jobs.lever.co/examplegen/a1b2': { body: '<h1>Summer Internship - Bioinformatics</h1><p>Applications close on 28 February 2027.</p>' },
  'https://examplepharma.co.uk/early-careers': { body: fixture('careers-page.html') },
  'https://examplepharma.co.uk/jobs/123-industrial-placement-chemistry': { body: fixture('job-page.html') },
  'https://examplepharma.co.uk/jobs/124-summer-internship-data': { body: fixture('closed-page.html') },
};
const BOARDS = {
  generated: NOW,
  boards: [{ slug: 'example-bio', name: 'Example Bio', ats: 'greenhouse', token: 'examplebio' }, { slug: 'example-gen', name: 'Example Genomics', ats: 'lever', token: 'examplegen' }],
  none: [{ slug: 'example-pharma', name: 'Example Pharma', kind: 'programme', checked: [], reason: 'uses an ATS without a public feed', careersHub: 'https://examplepharma.co.uk/early-careers' }],
};

async function pipeline({ rows = [], publishing = true } = {}) {
  const h = http(ROUTES);
  const ats = await collectAts({ http: h, config, boards: BOARDS.boards });
  const state = {};
  const careers = await collectCareers({ http: h, config, none: BOARDS.none, state });
  const verifier = createVerifier({ http: h, config, programmes: PROGRAMMES, employerIndex: index, atsIndex: ats.index, careersPages: careers.pages, publishingEnabled: publishing, now: NOW });
  const out = [];
  for (const candidate of [...ats.candidates, ...careers.candidates]) {
    const result = await verifier.process(candidate, rows);
    if (result.row) out.push(result);
  }
  return { out, ats, careers, verifier, h, state };
}

test('pipeline: student roles from boards and careers pages, checked and scored', async () => {
  const { out, ats, careers, h } = await pipeline();
  assert.equal(ats.boardsOk.size, 2);
  assert.equal(ats.candidates.length, 2, 'senior, head-of and US roles are dropped by the rules');
  const byTitle = Object.fromEntries(out.map(r => [r.row.title, r.row]));
  const gh = byTitle['Industrial Placement Student - Analytical Chemistry (12 months, Sept 2027)'];
  assert.equal(gh.status, 'auto_published');
  assert.equal(gh.type, 'Year in industry');
  assert.equal(gh.closes_date, '2027-01-31');
  assert.equal(gh.pay, '£22,500 per annum');
  assert.equal(gh.duration, '12 months');
  assert.equal(gh.employer_confirmed, true);
  assert.ok(gh.confidence >= 85);
  const lever = byTitle['Summer Internship - Bioinformatics'];
  assert.equal(lever.type, 'Summer internship');
  assert.equal(lever.closes_date, '2027-02-28');
  const careersRow = byTitle['Industrial Placement - Medicinal Chemistry 2027'];
  assert.equal(careersRow.source, 'careers_page');
  assert.equal(careersRow.programme_id, 'example-pharma-chemistry-placement');
  assert.equal(careersRow.closes_date, '2027-01-15');
  assert.equal(careers.candidates.length, 2);
  assert.ok(!careers.candidates.some(c => /Director/.test(c.title)));
  assert.equal(byTitle['Summer Internship - Data Science'], undefined, '"no longer available" page is skipped');
  assert.ok(!h.requested.some(url => /linkedin/i.test(url)), 'the LinkedIn link on the careers page is never followed');
  for (const row of out.map(r => r.row)) {
    assert.ok(!('text' in row), 'advert text is never stored');
    assert.ok(row.title && row.employer);
  }
});

test('pipeline: the kill switch queues everything', async () => {
  const { out } = await pipeline({ publishing: false });
  assert.ok(out.length > 0);
  assert.ok(out.every(r => r.row.status === 'queued'));
  assert.ok(out[0].row.confidence_reasons.some(reason => /publishing is switched off/.test(reason)));
});

test('pipeline: an unchanged posting is only marked as seen again', async () => {
  const first = await pipeline();
  const rows = first.out.map((r, i) => ({ id: `p${i}`, ...r.row }));
  const second = await pipeline({ rows });
  assert.ok(second.out.length > 0);
  assert.ok(second.out.every(r => r.action === 'update' && Object.keys(r.row).sort().join() === 'id,last_seen'));
});

test('pipeline: a job-board find is published only through the employer\'s own copy', async () => {
  const { ats, careers, h } = await pipeline();
  const verifier = createVerifier({ http: h, config, programmes: PROGRAMMES, employerIndex: index, atsIndex: ats.index, careersPages: careers.pages, now: NOW });
  const [onEmployerPage, unknown] = parseReed(json('reed.json'));
  const a = await verifier.process(onEmployerPage, []);
  assert.equal(a.row.source, 'careers_page', 'swapped for the employer\'s copy');
  assert.equal(a.row.apply_url, 'https://examplepharma.co.uk/jobs/123-industrial-placement-chemistry');
  assert.ok(a.row.confidence_reasons.some(r => /found via Reed/.test(r)));
  const b = await verifier.process(unknown, []);
  assert.equal(b.row.status, 'queued');
  assert.equal(b.row.employer_confirmed, false);
  assert.ok(b.row.confidence_reasons.some(r => /only found on Reed/.test(r)));
  const [adzuna] = parseAdzuna(json('adzuna.json'));
  const c = await verifier.process({ ...adzuna, title: 'Summer Internship - Bioinformatics' }, []);
  assert.equal(c.action, 'skip', 'already on the employer\'s board, so the board copy is used');
});

/* ---------- LinkedIn submissions (agent 5) ---------- */

test('submissions: found on the employer\'s board without opening the LinkedIn link', async () => {
  const { ats, careers, h } = await pipeline();
  const verifier = createVerifier({ http: h, config, programmes: PROGRAMMES, employerIndex: index, atsIndex: ats.index, careersPages: careers.pages, now: NOW });
  const rows = [
    { id: 's1', source: 'submission', source_job_id: 's1', status: 'new', employer: 'Example Genomics', title: 'Bioinformatics Summer Internship', submitted_url: 'https://www.linkedin.com/jobs/view/4000000001' },
    { id: 's2', source: 'submission', source_job_id: 's2', status: 'new', employer: 'Nobody Ltd', title: 'Placement Year Scientist', submitted_url: 'https://www.linkedin.com/jobs/view/4000000002' },
  ];
  const before = h.requested.length;
  const { results, counts } = await processSubmissions({ rows, verifier, now: NOW });
  assert.equal(counts.foundOnEmployerSite, 1);
  const s1 = results.find(r => r.row.id === 's1');
  assert.equal(s1.row.status, 'duplicate');
  assert.match(s1.row.review_note, /jobs\.lever\.co\/examplegen\/a1b2/);
  const employerCopy = results.find(r => r.row.source === 'lever');
  assert.equal(employerCopy.row.employer_confirmed, true);
  const s2 = results.find(r => r.row.id === 's2');
  assert.equal(s2.row.status, 'queued');
  assert.deepEqual(s2.row.confidence_reasons.slice(0, 1), ['only seen on LinkedIn']);
  assert.ok(h.requested.slice(before).every(url => !/linkedin/i.test(url)));
});

/* ---------- Expiry (agent 6) ---------- */

test('expiry: closing date passed, vanished from a board, 404, closed notice', async () => {
  const live = (id, extra) => ({ id, status: 'auto_published', employer: 'Example Bio', title: id, company_slug: 'example-bio', ...extra });
  const rows = [
    live('past', { source: 'greenhouse', source_job_id: 'examplebio:1001', closes_date: '2026-12-01' }),
    live('vanished', { source: 'greenhouse', source_job_id: 'examplebio:9999' }),
    live('listed', { source: 'greenhouse', source_job_id: 'examplebio:1001' }),
    live('gone', { source: 'careers_page', source_job_id: 'x:1', source_url: 'https://examplepharma.co.uk/jobs/gone' }),
    live('closed', { source: 'careers_page', source_job_id: 'x:2', source_url: 'https://examplepharma.co.uk/jobs/124-summer-internship-data' }),
    live('fine', { source: 'careers_page', source_job_id: 'x:3', source_url: 'https://examplepharma.co.uk/jobs/123-industrial-placement-chemistry' }),
    { id: 'old-queued', status: 'queued', source: 'reed', source_job_id: '1', closes_date: '2026-11-01', employer: 'X', title: 'Y' },
    live('board-down', { source: 'lever', source_job_id: 'examplegen:zzz', company_slug: 'example-gen', source_url: 'https://jobs.lever.co/examplegen/zzz' }),
  ];
  const h = http(ROUTES);
  const atsIndex = new Map([['example-bio', [{ sourceJobId: 'examplebio:1001' }]]]);
  const { results, counts } = await expirePostings({ rows, http: h, config, atsIndex, boardsOk: new Set(['greenhouse:examplebio']), boards: BOARDS.boards, now: NOW });
  const status = Object.fromEntries(results.map(r => [r.row.id, r.row.status || 'checked']));
  assert.equal(status.past, 'expired');
  assert.equal(status.vanished, 'expired');
  assert.equal(status.listed, 'checked');
  assert.equal(status.gone, 'expired');
  assert.equal(status.closed, 'expired');
  assert.equal(status.fine, 'checked');
  assert.equal(status['old-queued'], 'expired');
  assert.equal(status['board-down'], 'expired', 'a board that did not answer: the page itself (404 here) decides');
  assert.equal(counts.expired, 6);
  assert.ok(results.every(r => r.row.last_checked === NOW));
});

/* ---------- Snapshot, health, model ---------- */

test('snapshot: safe columns only, attribution for job boards, recent expiries kept', () => {
  const rows = [
    { id: 'a', status: 'auto_published', source: 'greenhouse', employer: 'E', title: 'T', published_at: NOW, confidence_reasons: ['x'], content_hash: 'h', submitted_url: 'https://www.linkedin.com/jobs/view/1' },
    { id: 'b', status: 'approved', source: 'reed', employer: 'E', title: 'R', first_seen: NOW },
    { id: 'c', status: 'expired', source: 'lever', employer: 'E', title: 'X', published_at: '2026-11-01T00:00:00Z', expired_at: '2026-12-10T00:00:00Z' },
    { id: 'd', status: 'queued', source: 'lever', employer: 'E', title: 'Q' },
  ];
  const snap = snapshot(rows, new Date(NOW));
  assert.deepEqual(snap.postings.map(p => p.id).sort(), ['a', 'b', 'c']);
  const a = snap.postings.find(p => p.id === 'a');
  for (const key of ['confidence_reasons', 'content_hash', 'submitted_url', 'confidenceReasons', 'submittedUrl']) assert.ok(!(key in a), key);
  assert.equal(snap.postings.find(p => p.id === 'b').attribution.text, 'Found via Reed');
  assert.equal(snap.postings.find(p => p.id === 'c').status, 'expired');
});

test('health: a source failing 3 days in a row, or over 20% errors, needs attention', () => {
  const runs = d => ({ started_at: `2026-12-${d}T05:00:00Z`, sources: { lever: { requests: 10, errors: 10 } } });
  const report = healthReport({ agentRuns: [{ sources: { lever: { requests: 10, errors: 9 }, greenhouse: { requests: 20, errors: 1 } } }], recent: [runs(13), runs(14)], config, today: TODAY });
  assert.ok(report.problems.some(p => /lever: failing for 3 days/.test(p)));
  assert.ok(report.problems.some(p => /lever: 9 of 10/.test(p)));
  assert.ok(!report.problems.some(p => /greenhouse/.test(p)));
});

test('model: off without a key; strict schema; caps respected', async () => {
  assert.equal(createClassifier({ config, apiKey: '' }).enabled, false);
  assert.equal(CLASSIFY_SCHEMA.additionalProperties, false);
  let calls = 0;
  const client = { messages: { create: async request => { calls += 1; assert.equal(request.model, 'claude-haiku-5-5'); assert.equal(request.output_config.format.type, 'json_schema'); return { stop_reason: 'end_turn', usage: { input_tokens: 500, output_tokens: 60 }, content: [{ type: 'text', text: JSON.stringify({ isStudentRole: true, type: 'Year in industry', function: 'R&D lab', ukLocation: 'yes', reason: 'A placement year for undergraduates.' }) }] }; } } };
  const capped = structuredClone(config);
  capped.llm.dailyCap = 2;
  const model = createClassifier({ config: capped, client });
  assert.equal((await model.classify(posting('Research Assistant'))).isStudentRole, true);
  await model.classify(posting('Research Assistant'));
  assert.equal(await model.classify(posting('Research Assistant')), null, 'over the daily cap');
  assert.equal(calls, 2);
  assert.ok(model.usage.usd > 0 && model.usage.usd < 0.001);
  const broke = createClassifier({ config, client, spentThisMonthUsd: 100 });
  assert.equal(await broke.classify(posting('X')), null, 'over the monthly spend cap');
});

/* ---------- The whole run, offline ---------- */

test('run --dry-run: prints adds and expiries, writes nothing, never touches LinkedIn', async () => {
  const fake = fakeFetch(ROUTES);
  const store = memoryStore({ postings: [{ id: 's9', source: 'submission', source_job_id: 's9', status: 'new', employer: 'Example Bio', title: 'Analytical Chemistry Industrial Placement', submitted_url: 'https://www.linkedin.com/jobs/view/1' }] });
  const lines = [];
  const result = await run({ dryRun: true, config, fetchImpl: fake.impl, boardsData: BOARDS, employerList: EMPLOYERS, programmes: PROGRAMMES, cacheDir: mkdtempSync(join(tmpdir(), 'agents-')), wait: async () => {}, store, log: line => lines.push(line), env: {}, now: new Date(NOW) });
  assert.ok(result.summary.inserted.length >= 3);
  assert.ok(result.summary.published.length >= 1);
  assert.equal(store.ops.length, 0, 'a dry run saves nothing');
  assert.ok(lines.some(line => /Would auto-publish/.test(line)));
  assert.ok(!fake.requested.some(url => /linkedin/i.test(url)));
  assert.equal(result.results.find(r => r.row.id === 's9').row.status, 'duplicate');
});

test('careers pages: section links are not roles, and a programme\'s own page is not listed twice', async () => {
  const links = studentLinks('<a href="/internships">Internships</a><a href="/placements">Industry placements</a><a href="/jobs/1">Summer Intern - Chemistry</a><a href="/early">Students and graduates: placements</a>', 'https://example.org/careers', config);
  assert.deepEqual(links.map(l => l.title), ['Summer Intern - Chemistry']);
  const programmes = [{ ...PROGRAMMES[0], applyUrl: 'https://examplepharma.co.uk/jobs/123-industrial-placement-chemistry', sourceUrl: 'https://examplepharma.co.uk/jobs/123-industrial-placement-chemistry' }];
  const h = http(ROUTES);
  const verifier = createVerifier({ http: h, config, programmes, employerIndex: index, now: NOW });
  const result = await verifier.process({ source: 'careers_page', sourceJobId: 'example-pharma:x', employer: 'Example Pharma', companySlug: 'example-pharma', title: 'Industrial Placement - Medicinal Chemistry 2027', locations: [], text: '', applyUrl: programmes[0].applyUrl, sourceUrl: programmes[0].sourceUrl, employerConfirmed: true, needsPage: true }, []);
  assert.equal(result.action, 'skip');
  assert.match(result.note, /already listed as programme/);
});

test('Workable: a job listed once per location is one job with every location', () => {
  const data = { jobs: [
    { shortcode: 'AB12', title: 'Machine Learning Intern', city: 'London', country: 'United Kingdom', url: 'https://apply.workable.com/example/j/AB12/' },
    { shortcode: 'AB12', title: 'Machine Learning Intern', city: 'Luxembourg', country: 'Luxembourg', url: 'https://apply.workable.com/example/j/AB12/' },
  ] };
  const jobs = parseBoard({ ats: 'workable', token: 'example' }, data);
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].locations, ['London, United Kingdom', 'Luxembourg, Luxembourg']);
});

test('type from the advert body only when the title names a student role and the body is clear', () => {
  const type = (title, text) => mapType({ title, text }, config);
  assert.equal(type('Student Placement - Clinical Programming', 'A 12 month placement starting in September.'), 'Year in industry');
  assert.equal(type('Work Experience Programme', 'Our 12-month placement students host this week.'), '', 'work experience is not a year in industry');
  assert.equal(type('Student Placement', 'Spring week and 12 month placements both run.'), 'Other', 'two types in the body: not guessed');
});
