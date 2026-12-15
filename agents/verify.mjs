// Agent 4: classify, verify, dedupe and score every candidate from agents 1–3.
//
//   1. Rules first (lib/rules.mjs); the optional model only for "unsure".
//   2. Verify: the employer's page loads, its title matches, it isn't
//      "no longer accepting applications", the location is UK, the dates make
//      sense. Sets employer_confirmed.
//   3. Dedupe against programmes.js and earlier postings; a new advert for a
//      programme we list is attached to that programme (programme_id).
//   4. Score and decide: auto-publish only when employer-confirmed AND
//      confidence >= config.scoring.autoPublishAt AND the employer is on the
//      site (and publishing is on). Everything else goes to the admin queue
//      with its reasons.
//
// Facts (dates, duration, pay, eligibility) come only from the advert's own
// text; when it doesn't say, the field stays empty.

import { sha } from './lib/http.mjs';
import { htmlToText, statedLocations, closingDate, openingDate, startDate, duration, pay, eligibilitySummary, titleSimilarity, normaliseTitle } from './lib/text.mjs';
import { classify, score, decide, closedNotice } from './lib/rules.mjs';
import { matchProgramme, matchPosting, findOnBoard, findOnPage } from './lib/dedupe.mjs';
import { studentLinks } from './collect-careers.mjs';

const EMPLOYER_SOURCES = new Set(['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'teamtailor', 'careers_page']);

export const contentHash = p => sha(JSON.stringify([p.title, p.locations, (p.text || '').slice(0, 20000), p.closesDate || '', p.pay || '']));

// Does the page carry the role's title? Its <title>/<h1>, or the words of the
// title somewhere in the text.
export function titleOnPage(title, html, text) {
  const heads = [...String(html || '').matchAll(/<(title|h1)[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => htmlToText(m[2]));
  if (heads.some(head => titleSimilarity(title, head) >= 0.6 || normaliseTitle(head).includes(normaliseTitle(title)))) return true;
  const words = normaliseTitle(title).split(' ').filter(word => word.length > 2);
  const body = normaliseTitle(text || '');
  return words.length > 0 && words.filter(word => body.includes(word)).length / words.length >= 0.8;
}

function facts(posting) {
  const text = posting.text || '';
  return {
    closesDate: posting.closesDate || closingDate(text),
    opensDate: posting.opensDate || openingDate(text),
    startDate: posting.startDate || startDate(text),
    duration: posting.duration || duration(`${posting.title}\n${text}`),
    pay: posting.pay || pay(text),
    eligibilitySummary: eligibilitySummary(text),
  };
}

export function toRow(posting, extra = {}) {
  return {
    source: posting.source,
    source_job_id: String(posting.sourceJobId).slice(0, 200),
    employer: posting.employer.slice(0, 160),
    company_slug: posting.companySlug || null,
    title: posting.title.slice(0, 200),
    type: posting.type || null,
    function: posting.function || null,
    locations: (posting.locations || []).slice(0, 8).map(l => l.slice(0, 120)),
    start_date: posting.startDate || null,
    duration: posting.duration || null,
    opens_date: /^\d{4}-\d\d-\d\d$/.test(posting.opensDate || '') ? posting.opensDate : null,
    closes_date: /^\d{4}-\d\d-\d\d$/.test(posting.closesDate || '') ? posting.closesDate : null,
    pay: posting.pay || null,
    eligibility_summary: posting.eligibilitySummary || null,
    apply_url: posting.applyUrl || null,
    source_url: posting.sourceUrl || null,
    submitted_url: posting.submittedUrl || null,
    employer_confirmed: Boolean(posting.employerConfirmed),
    confidence: posting.confidence ?? 0,
    confidence_reasons: posting.reasons || [],
    programme_id: posting.programmeId || null,
    content_hash: posting.contentHash || null,
    ...extra,
  };
}

export function createVerifier(ctx) {
  const { http, config, programmes, employerIndex, atsIndex = new Map(), careersPages = {}, classifier = null, publishingEnabled = true, log = () => {} } = ctx;
  const now = ctx.now || new Date().toISOString();
  const today = now.slice(0, 10);
  const counts = { checked: 0, pagesFetched: 0, notStudent: 0, llmCalls: 0, confirmedOnBoard: 0, onlyOnJobBoard: 0, autoPublished: 0, queued: 0, duplicates: 0, programmeUpdates: 0, unchanged: 0 };
  let autoToday = 0;

  // Agent 3 and 5 finds: look for the same role on the employer's own board or page.
  function employerCopy(posting) {
    const employer = posting.companySlug ? employerIndex.bySlug.get(posting.companySlug) : employerIndex.find(posting.employer);
    if (!employer) return { employer: null };
    const onBoard = findOnBoard(posting.title, atsIndex.get(employer.slug) || []);
    if (onBoard) return { employer, board: onBoard.job };
    const page = careersPages[employer.slug];
    if (page) {
      const onPage = findOnPage(posting.title, studentLinks(page.html, page.url, config));
      if (onPage) return { employer, page: onPage.job };
    }
    return { employer };
  }

  async function checkPage(posting) {
    const url = posting.sourceUrl || posting.applyUrl;
    if (!url || counts.pagesFetched >= config.caps.maxVerifyPerRun) return { checked: false };
    counts.pagesFetched += 1;
    const response = await http.get(url, { source: posting.source === 'careers_page' ? 'careers_page' : posting.source });
    if (response.blockedByRobots) return { checked: false, why: 'robots.txt disallows the job page' };
    if (!response.ok) return { checked: true, gone: response.status === 404 || response.status === 410, status: response.status };
    const text = htmlToText(response.body);
    return { checked: true, ok: true, html: response.body, text, closed: closedNotice(text, config) };
  }

  // -> { row, action: 'insert'|'update'|'skip', note } ; row is null for skips.
  async function process(input, rows) {
    counts.checked += 1;
    let posting = { ...input };
    const existing = rows.find(row => row.source === posting.source && row.source_job_id === String(posting.sourceJobId));
    posting.contentHash = contentHash(posting);
    if (existing && (existing.content_hash === posting.contentHash || ['rejected', 'duplicate', 'expired'].includes(existing.status))) {
      counts.unchanged += 1;
      return { action: 'update', row: { id: existing.id, last_seen: now }, before: existing, note: 'seen again' };
    }

    const reasons = [];
    // Job-board finds are discovery only.
    if (!EMPLOYER_SOURCES.has(posting.source) && posting.source !== 'submission') {
      const copy = employerCopy(posting);
      if (copy.board) { counts.confirmedOnBoard += 1; return { action: 'skip', note: `also on ${copy.employer.name}'s own board; that copy is used` }; }
      if (copy.page) {
        posting = { ...posting, source: 'careers_page', sourceJobId: `${copy.employer.slug}:${sha(copy.page.sourceUrl).slice(0, 16)}`, employer: copy.employer.name, companySlug: copy.employer.slug, applyUrl: copy.page.applyUrl, sourceUrl: copy.page.sourceUrl, employerConfirmed: true, text: '', pay: '', closesDate: '' };
        reasons.push(`found via ${input.source === 'reed' ? 'Reed' : 'Adzuna'}, confirmed on the employer's careers page`);
      } else {
        posting.companySlug = copy.employer?.slug || '';
        reasons.push(`only found on ${input.source === 'reed' ? 'Reed' : 'Adzuna'}, not yet on the employer's own site`);
        counts.onlyOnJobBoard += 1;
      }
    }

    // Verify on the employer's page.
    let page = { checked: false };
    if (posting.employerConfirmed) {
      page = await checkPage(posting);
      if (page.checked && page.gone) return { action: 'skip', note: `page answered ${page.status}` };
      if (page.ok) {
        if (posting.needsPage || !posting.text) posting.text = page.text.slice(0, 30000);
        if (!posting.locations?.length) posting.locations = statedLocations(page.text);
        if (!titleOnPage(posting.title, page.html, page.text)) reasons.push("title not found on the employer's page");
        if (page.closed) posting.closedNotice = page.closed;
      } else if (page.why) reasons.push(page.why);
      else if (page.checked) reasons.push(`employer's page answered ${page.status || 'nothing'}`);
    }
    delete posting.needsPage;
    Object.assign(posting, Object.fromEntries(Object.entries(facts(posting)).filter(([, v]) => v)));

    const known = Boolean(posting.companySlug && employerIndex.bySlug.has(posting.companySlug));
    const result = classify(posting, config, today);
    if (posting.closedNotice) result.closed = posting.closedNotice;
    let llm = null;
    if (result.verdict === 'unsure' && classifier?.enabled) {
      llm = await classifier.classify(posting);
      if (llm) {
        counts.llmCalls += 1;
        reasons.push(`model: ${llm.isStudentRole ? 'student role' : 'not a student role'}${llm.reason ? ` (${llm.reason})` : ''}`);
        if (llm.isStudentRole && !result.type) result.type = llm.type;
        if (llm.isStudentRole && (!result.function || result.function === 'Other')) result.function = llm.function;
        if (llm.isUk === true && result.uk === 'unknown') result.uk = 'uk';
        if (llm.isUk === false) result.uk = 'not_uk';
      }
    }
    if (result.verdict === 'not_student' || llm?.isStudentRole === false || result.uk === 'not_uk') {
      counts.notStudent += 1;
      return { action: 'skip', note: 'not a UK student role' };
    }
    if (result.verdict === 'unsure' && !llm) reasons.push('the rules could not tell if this is a student role');

    posting.type = result.type || 'Other';
    posting.function = result.function || 'Other';
    const { confidence, reasons: why } = score(posting, result, { config, employerSource: posting.employerConfirmed, knownEmployer: known, llm });
    posting.confidence = result.verdict === 'unsure' && !llm?.isStudentRole ? Math.min(confidence, config.scoring.autoPublishAt - 1) : confidence;
    if (result.closed) return { action: 'skip', note: `page says "${result.closed}"` };

    // Dedupe.
    const programme = matchProgramme(posting, programmes);
    const listed = programme && programmes.find(p => p.id === programme.id);
    const same = url => url && [listed?.applyUrl, listed?.sourceUrl, listed?.careersHubUrl].some(u => u && u.replace(/\/$/, '') === url.replace(/\/$/, ''));
    if (listed && (same(posting.applyUrl) || same(posting.sourceUrl))) return { action: 'skip', note: `already listed as programme ${listed.id}` };
    if (programme) {
      posting.programmeId = programme.id;
      reasons.push(`${programme.newCycle ? 'new round of' : 'advert for'} the listed programme ${programme.id}`);
      counts.programmeUpdates += 1;
    }
    const dupe = matchPosting(posting, rows);
    if (dupe && dupe.row.employer_confirmed && dupe.row.id !== existing?.id) {
      counts.duplicates += 1;
      return { action: existing ? 'update' : 'insert', row: toRow(posting, { ...(existing ? { id: existing.id } : { first_seen: now }), status: 'duplicate', review_note: `Same role as posting ${dupe.row.id}`, last_seen: now, last_checked: now }), before: existing, note: 'duplicate' };
    }

    const decision = decide(posting, { config, knownEmployer: known, publishingEnabled });
    let status = decision.status;
    if (status === 'auto_published' && autoToday >= config.caps.maxAutoPublishPerDay) { status = 'queued'; decision.why.push('daily auto-publish cap reached'); }
    // Never undo an admin's decision, and never re-publish something expired.
    if (existing && ['approved', 'auto_published'].includes(existing.status)) status = existing.status;
    if (status === 'auto_published' && existing?.status !== 'auto_published') autoToday += 1;
    if (status === 'auto_published') counts.autoPublished += 1; else counts.queued += 1;
    posting.reasons = [...why, ...reasons, ...decision.why.map(w => `queued: ${w}`)];
    const row = toRow(posting, {
      ...(existing ? { id: existing.id } : { first_seen: now }),
      status, last_seen: now, last_checked: now,
      ...(status === 'auto_published' && !existing?.published_at ? { published_at: now } : {}),
    });
    // A duplicate from a job board that the employer's copy replaces.
    const replaced = dupe && !dupe.row.employer_confirmed && posting.employerConfirmed ? { id: dupe.row.id, status: 'duplicate', review_note: 'Found on the employer\'s own site' } : null;
    return { action: existing ? 'update' : 'insert', row, before: existing, replaced, note: status };
  }

  return { process, counts, employerCopy };
}
