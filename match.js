// "For you": a short quiz and one ranked, mixed list of startups and
// programmes, each with the reasons it matches. Pure functions, no DOM, so
// tests run them in Node. The answers live in localStorage (bt-profile) and,
// when signed in, in student_prefs.

import { FIELDS, stageLabel, monthsSince } from './model.js';
import { programmeStatus } from './programmes-model.js';

export const SKILLS = [
  ['wet-lab', 'Wet lab'],
  ['cell-culture', 'Cell culture'],
  ['molecular-biology', 'Molecular biology'],
  ['chemistry', 'Chemistry'],
  ['data-python', 'Data / Python'],
  ['ai-ml', 'AI / ML'],
  ['business', 'Business / market research'],
  ['communication', 'Communication'],
];
const SKILL_LABELS = Object.fromEntries(SKILLS);

export const QUIZ = {
  course: {
    label: 'What do you study?', single: true,
    options: [['biology', 'Biology or biomedical'], ['biochem', 'Biochemistry or molecular'], ['chemistry', 'Chemistry or pharmacy'], ['data', 'Computing, maths or data'], ['engineering', 'Engineering or physics'], ['other', 'Business or something else']],
  },
  year: {
    label: 'Which year are you in?', single: true,
    options: [['first', '1st year'], ['second', '2nd year'], ['final', 'Final year'], ['masters', "Master's"], ['phd', 'PhD'], ['graduate', 'Graduated']],
  },
  placement: {
    label: 'Does your degree include a placement year?', single: true,
    options: [['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']],
  },
  skills: { label: 'What can you bring?', options: SKILLS },
  interests: { label: 'Which fields interest you?', options: Object.entries(FIELDS).filter(([key]) => key !== 'other').map(([key, { label }]) => [key, label]) },
  places: {
    label: 'Where could you work?',
    options: [['London', 'London'], ['East of England', 'Cambridge & East'], ['South East', 'Oxford & South East'], ['Scotland', 'Scotland'], ['North', 'North of England'], ['Midlands', 'Midlands'], ['South West', 'South West & Wales'], ['Northern Ireland', 'Northern Ireland'], ['remote', 'Remote is fine']],
  },
  timing: { label: 'When?', options: [['summer', 'Summer'], ['year', 'Year in industry'], ['term', 'Part-time in term']] },
  visa: { label: 'Will you need visa sponsorship to work in the UK?', single: true, options: [['no', 'No'], ['yes', 'Yes']] },
};

export const EMPTY_ANSWERS = { course: '', year: '', placement: '', skills: [], interests: [], places: [], timing: [], visa: '' };

// Keeps only known values, so an old or hand-edited profile can't break the page.
export function cleanAnswers(raw) {
  const answers = { ...EMPTY_ANSWERS };
  for (const [key, question] of Object.entries(QUIZ)) {
    const allowed = new Set(question.options.map(([value]) => value));
    const value = raw?.[key];
    if (question.single) answers[key] = typeof value === 'string' && allowed.has(value) ? value : '';
    else answers[key] = Array.isArray(value) ? [...new Set(value.filter(item => allowed.has(item)))] : [];
  }
  return answers;
}

export const hasAnswers = answers => Object.values(cleanAnswers(answers)).some(value => (Array.isArray(value) ? value.length : value));

/* ---------- Places ---------- */

// The quiz's broad areas, by the UK regions used in data.js.
const AREA_REGIONS = {
  London: ['London'],
  'East of England': ['East of England'],
  'South East': ['South East'],
  Scotland: ['Scotland'],
  North: ['North West', 'North East', 'Yorkshire and the Humber'],
  Midlands: ['East Midlands', 'West Midlands'],
  'South West': ['South West', 'Wales'],
  'Northern Ireland': ['Northern Ireland'],
};

// Programme sites (free text) to regions.
const SITE_REGIONS = [
  [/london/i, 'London'],
  [/stevenage|ware\b|cambridge|babraham|luton|welwyn|hoddesdon|norwich|hertford/i, 'East of England'],
  [/oxford|abingdon|harwell|milton park|reading|bracknell|jealott|winnersh|maidenhead|high wycombe|marlow|slough|basingstoke|weybridge|tadworth|walton oaks|sandwich|kent|folkestone|pirbright|surrey|fareham|portsdown/i, 'South East'],
  [/salisbury|porton|bristol|exeter|cardiff|wales|swansea/i, 'South West'],
  [/macclesfield|liverpool|cheadle|manchester|port sunlight|wirral|ditton/i, 'North West'],
  [/newcastle|east boldon|durham|sunderland/i, 'North East'],
  [/leeds|hull|snaith|sheffield|york/i, 'Yorkshire and the Humber'],
  [/church stretton|craven arms|birmingham|coventry/i, 'West Midlands'],
  [/rushden|nottingham|leicester/i, 'East Midlands'],
  [/edinburgh|glasgow|dundee|aberdeen|scotland/i, 'Scotland'],
  [/northern ireland|belfast|craigavon/i, 'Northern Ireland'],
];

export function programmeRegions(programme) {
  const regions = new Set();
  let remote = false;
  let anywhere = false;
  for (const site of programme.locations || []) {
    if (/remote/i.test(site)) remote = true;
    if (/varies|sites|across|team/i.test(site) && !SITE_REGIONS.some(([pattern]) => pattern.test(site))) anywhere = true;
    for (const [pattern, region] of SITE_REGIONS) if (pattern.test(site)) regions.add(region);
  }
  return { regions, remote, anywhere };
}

function placeMatch(answers, regions, { remote = false, anywhere = false } = {}) {
  if (!answers.places.length) return { known: false };
  if (remote && answers.places.includes('remote')) return { known: true, ok: true, label: 'Remote' };
  if (anywhere) return { known: false };
  for (const area of answers.places) {
    const hit = (AREA_REGIONS[area] || []).find(region => regions.has(region));
    if (hit) return { known: true, ok: true };
  }
  return { known: true, ok: false };
}

/* ---------- Year groups ---------- */

const YEAR_GROUPS = {
  first: ['first'],
  second: ['second', 'penultimate'],
  final: ['final', 'penultimate'],
  masters: ['final', 'graduate'],
  phd: ['graduate'],
  graduate: ['graduate'],
};

/* ---------- Scores ---------- */

// Points are a ranking aid, not a probability. Each reason is shown to the student.
const POINTS = { skill: 12, interest: 15, place: 10, placeMiss: -15, recent: 8, openToInterns: 25, timing: 20, timingMiss: -12, open: 10 };

export function scoreStartup(company, answers, { now = new Date(), opening } = {}) {
  const reasons = [];
  let score = 0;
  const skills = (company.skills || []).filter(skill => answers.skills.includes(skill)).slice(0, 3);
  for (const skill of skills) {
    score += POINTS.skill;
    reasons.push(SKILL_LABELS[skill]);
  }
  if (answers.interests.includes(company.field)) {
    score += POINTS.interest;
    reasons.push(FIELDS[company.field].label);
  }
  const place = placeMatch(answers, new Set([company.region].filter(Boolean)));
  if (place.ok) {
    score += POINTS.place;
    reasons.push(company.city || company.region);
  } else if (place.known) score += POINTS.placeMiss;
  const months = company.roundDate?.includes('-') ? monthsSince(company.roundDate) : null;
  if (months != null && months <= 6) {
    score += POINTS.recent;
    const stage = company.stage === 'Grant' || company.stage === 'Early' ? 'Funded' : `${stageLabel(company.stage)}-funded`;
    reasons.push(`${stage} in the last 6 months`);
  }
  const chance = company.estimate?.internChance ?? 0;
  score += Math.round(chance / 3);
  reasons.push(`Internship chance ${chance}%`);
  const open = Boolean(opening?.open);
  if (open) {
    score += POINTS.openToInterns;
    reasons.unshift('Open to interns (confirmed by the founders)');
  }
  return { kind: 'startup', item: company, score, reasons, openToInterns: open, available: true, why: '' };
}

const TYPE_TIMING = { 'Summer internship': 'summer', 'Year in industry': 'year' };

export function scoreProgramme(programme, answers, { now = new Date() } = {}) {
  const reasons = [];
  let score = 0;
  const status = programmeStatus(programme, now);
  const timing = TYPE_TIMING[programme.type];
  if (answers.timing.length) {
    if (timing && answers.timing.includes(timing)) {
      score += POINTS.timing;
      reasons.push(programme.type);
    } else if (timing) score += POINTS.timingMiss;
  }
  const skills = (programme.skills || []).filter(skill => answers.skills.includes(skill)).slice(0, 3);
  for (const skill of skills) {
    score += POINTS.skill;
    reasons.push(SKILL_LABELS[skill]);
  }
  const { regions, remote, anywhere } = programmeRegions(programme);
  const place = placeMatch(answers, regions, { remote, anywhere });
  if (place.ok) {
    score += POINTS.place;
    reasons.push(place.label || programme.locations[0]);
  } else if (place.known) score += POINTS.placeMiss;
  if (['open', 'closing'].includes(status.group)) {
    score += POINTS.open;
    reasons.push(status.label);
  }

  // Reasons it can't work for this student, from what the employer publishes.
  const notes = [];
  const groups = programme.eligibility?.yearGroups || [];
  if (answers.year && groups.length && !groups.some(group => (YEAR_GROUPS[answers.year] || []).includes(group))) notes.push('not for your year group');
  if (answers.placement === 'no' && programme.type === 'Year in industry' && programme.eligibility?.placementDegree === 'required') notes.push('needs a placement year in your degree');
  if (answers.visa === 'yes' && programme.internationalEligible === 'no') notes.push('no visa sponsorship');
  const closed = status.group === 'closed';
  if (closed) notes.push('closed for this round');
  return { kind: 'programme', item: programme, score, reasons, status, available: notes.length === 0, why: notes.join(', ') };
}

// One ranked list: available matches first by score, then the rest.
export function rankMatches(companies, programmes, answers, { now = new Date(), openings = new Map() } = {}) {
  const clean = cleanAnswers(answers);
  const results = [
    ...companies.map(company => scoreStartup(company, clean, { now, opening: openings.get(company.slug) })),
    ...programmes.map(programme => scoreProgramme(programme, clean, { now })),
  ];
  return results.sort((a, b) => Number(b.available) - Number(a.available) || b.score - a.score
    || (a.item.name || a.item.company).localeCompare(b.item.name || b.item.company));
}
