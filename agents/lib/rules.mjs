// Agent 4, part 1: the rules. Is this a student role (internship, placement,
// year in industry, spring week, insight day)? Is it in the UK? Which of our
// types and functions? And how sure are we (0–100, with the reasons)?

const has = (text, word) => {
  const w = word.toLowerCase();
  // Whole-word match for short words ("intern" shouldn't match "international").
  if (/^[a-z]+$/.test(w) && w.length <= 8) return new RegExp(`\\b${w}s?\\b`).test(text);
  return text.includes(w);
};

export function lower(text) {
  return ` ${String(text || '').toLowerCase().replace(/\s+/g, ' ')} `;
}

export function studentSignals(posting, config) {
  const title = lower(posting.title);
  const body = lower(posting.text);
  const words = config.keywords.student;
  return {
    inTitle: words.filter(word => has(title, word)),
    inBody: words.filter(word => has(body, word)),
    // Exclusions only from the title: adverts for student roles often mention
    // "your manager" or "senior scientists" in the body.
    excluded: config.keywords.exclude.filter(word => has(title, word.trim()) || (/phd required|graduates? only/.test(word) && body.includes(word))),
  };
}

// The type, and whether the title itself says it (only then does it count
// towards confidence: page text often carries the site's whole navigation).
export function mapTypeWithSource(posting, config) {
  const title = lower(posting.title);
  for (const [type, words] of Object.entries(config.keywords.types)) if (words.some(word => has(title, word))) return { type, fromTitle: true };
  const type = mapType(posting, config);
  return { type, fromTitle: false };
}

export function mapType(posting, config) {
  const title = lower(posting.title);
  const body = lower(posting.text);
  for (const [type, words] of Object.entries(config.keywords.types)) if (words.some(word => has(title, word))) return type;
  // From the body only when the title names a placement, internship or
  // student role and the body points to exactly one type. "Work experience"
  // and anything ambiguous stay untyped rather than guessed.
  if (/\b(placements?|intern(ship)?s?|students?|studentships?|trainees?)\b/.test(title)) {
    const fromBody = Object.entries(config.keywords.types)
      .filter(([type, words]) => type !== 'Summer internship' && type !== 'Graduate scheme' && words.some(word => has(body, word)))
      .map(([type]) => type);
    if (fromBody.length === 1) return fromBody[0];
  }
  if (/\bintern(ship)?s?\b/.test(title)) return /\bsummer\b/.test(body) ? 'Summer internship' : 'Other';
  if (/\bplacement\b/.test(title)) return 'Other';
  return '';
}

export function mapFunction(posting, config) {
  const title = lower(posting.title);
  for (const [fn, words] of Object.entries(config.keywords.functions)) if (words.some(word => has(title, word.trim()))) return fn;
  const body = lower(posting.text).slice(0, 2000);
  let best = '';
  let bestCount = 0;
  for (const [fn, words] of Object.entries(config.keywords.functions)) {
    const count = words.filter(word => has(body, word.trim())).length;
    if (count > bestCount) { best = fn; bestCount = count; }
  }
  return bestCount >= 2 ? best : 'Other';
}

// 'uk' | 'not_uk' | 'unknown', from the posting's stated locations (and its
// title, which often carries the city).
export function ukStatus(posting, config) {
  const where = lower([...(posting.locations || []), posting.country || ''].join(' | '));
  const title = lower(posting.title);
  const isUk = text => config.uk.places.some(place => has(text, place));
  const notUk = text => config.uk.notUk.some(place => has(text, place));
  if (where.trim()) {
    if (isUk(where)) return 'uk';
    if (notUk(where)) return 'not_uk';
    if (/remote/.test(where) && /\b(uk|united kingdom|emea|europe)\b/.test(where)) return 'uk';
  }
  if (isUk(title)) return 'uk';
  if (notUk(title)) return 'not_uk';
  // Many careers sites put the job's city in its address, e.g.
  // /job/Kuala-Lumpur-HR-Intern/…: used only to rule a role out.
  const url = lower(decodeURIComponent(String(posting.applyUrl || posting.sourceUrl || '').replace(/^https?:\/\/[^/]+/, '')).replace(/[-_/+%]+/g, ' '));
  if (notUk(url) || /\b(singapore|kuala lumpur|shanghai|montvale|nj|bangkok|jakarta|dubai|manila|sao paulo|tokyo|seoul|sydney|hong kong)\b/.test(url)) return 'not_uk';
  return 'unknown';
}

export function closedNotice(text, config) {
  const s = lower(text);
  return config.expiry.closedPhrases.find(phrase => s.includes(phrase)) || '';
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function datesSensible(posting, today = todayIso()) {
  const { opensDate, closesDate } = posting;
  if (closesDate && closesDate < today) return false;
  if (opensDate && closesDate && opensDate > closesDate) return false;
  // More than 18 months out is more likely a parsing slip than a real deadline.
  if (closesDate && closesDate > new Date(Date.parse(today) + 548 * 86400000).toISOString().slice(0, 10)) return false;
  return true;
}

// The rules' verdict: 'student' (clearly a student role), 'not_student'
// (clearly not, or not UK) or 'unsure' (the LLM, if enabled, or the queue).
export function classify(posting, config, today = todayIso()) {
  const signals = studentSignals(posting, config);
  const uk = ukStatus(posting, config);
  const { type, fromTitle } = mapTypeWithSource(posting, config);
  const fn = mapFunction(posting, config);
  let verdict;
  if (signals.excluded.length && !signals.inTitle.some(word => /placement|intern|year in industry|spring|insight/.test(word))) verdict = 'not_student';
  else if (signals.excluded.length) verdict = 'unsure';
  else if (uk === 'not_uk') verdict = 'not_student';
  else if (signals.inTitle.length && type) verdict = 'student';
  else if (signals.inTitle.length || signals.inBody.length >= 2) verdict = 'unsure';
  else verdict = 'not_student';
  // "Graduate scheme" is not a student placement; it's kept, but never auto-published.
  return { verdict, signals, uk, typeFromTitle: fromTitle, type: type || (verdict === 'student' ? 'Other' : ''), function: fn, closed: closedNotice(posting.text, config), datesOk: datesSensible(posting, today) };
}

// Confidence 0–100 and the reasons, from config.scoring.
export function score(posting, result, { config, employerSource, knownEmployer, llm = null }) {
  const { points, penalties } = config.scoring;
  const reasons = [];
  let total = 0;
  const add = (value, reason) => { total += value; reasons.push(`${value > 0 ? '+' : ''}${value} ${reason}`); };
  if (employerSource) add(points.employerSource, "on the employer's own careers site or job board");
  if (result.signals.inTitle.length) add(points.studentKeywordInTitle, `title says "${result.signals.inTitle[0]}"`);
  else if (result.signals.inBody.length) add(points.studentKeywordInBody, `advert says "${result.signals.inBody[0]}"`);
  if (result.type && result.type !== 'Other' && result.typeFromTitle) add(points.typeMapped, `title says it's a ${result.type.toLowerCase()}`);
  else if (result.type && result.type !== 'Other') reasons.push(`type ${result.type} read from the page, not the title`);
  if (result.uk === 'uk') add(points.ukLocation, 'UK location');
  else if (result.uk === 'unknown') add(penalties.noLocation, 'location not stated');
  if (knownEmployer) add(points.knownEmployer, 'employer already on the site');
  if (result.datesOk && (posting.closesDate || posting.opensDate)) add(points.datesSensible, 'dates make sense');
  if (llm?.isStudentRole === true && llm?.isUk !== false) add(points.llmAgrees, 'model check agrees');
  if (result.signals.excluded.length) add(penalties.excludedWord, `title says "${result.signals.excluded[0].trim()}"`);
  if (result.uk === 'not_uk') add(penalties.notUk, 'not in the UK');
  if (!result.datesOk && posting.closesDate && posting.closesDate < todayIso()) add(penalties.closingDatePassed, 'closing date has passed');
  if (result.closed) add(penalties.closedNotice, `page says "${result.closed}"`);
  if (result.type === 'Graduate scheme') reasons.push('graduate scheme: never auto-published');
  return { confidence: Math.max(0, Math.min(100, total)), reasons };
}

// What happens to a checked posting.
export function decide(posting, { config, knownEmployer, publishingEnabled }) {
  const reasons = [];
  if (!publishingEnabled) reasons.push('publishing is switched off');
  if (!posting.employerConfirmed) reasons.push("not yet found on the employer's own site");
  if (posting.confidence < config.scoring.autoPublishAt) reasons.push(`confidence ${posting.confidence} is below ${config.scoring.autoPublishAt}`);
  if (!knownEmployer) reasons.push('employer is not on the site yet');
  if (posting.type === 'Graduate scheme') reasons.push('graduate scheme');
  return reasons.length ? { status: 'queued', why: reasons } : { status: 'auto_published', why: [] };
}
