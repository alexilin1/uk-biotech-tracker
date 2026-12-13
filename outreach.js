// The Outreach coach: builds a cold email from the student's answers and our
// data, and checks it against the rules in outreach-rules.js. Pure functions,
// no DOM, so the tests run them in Node. Nothing here sends anything: the page
// opens the student's own email app (Gmail, Outlook or mailto) or copies.

import { cleanUrl } from './forgiving.js';
import {
  LENGTH, SUBJECT, BANNED_PHRASES, CALL_ASKS, ATTACHMENT_WORDS, GENERIC_OPENERS, OPENER_MIN_WORDS,
  OFFERS, OFFER_FROM_SKILLS, TIMINGS, YEAR_PHRASES, COURSE_NAMES, FIELD_TECH, TONES, VARIANTS,
  DEFAULT_VARIANT, LINKEDIN_NOTE_MAX,
} from './outreach-rules.js';

/* ---------- People in our data ---------- */

const DIRECTORS_PREFIX = 'Directors (Companies House): ';
const TITLES = { dr: 'Dr', 'dr.': 'Dr', prof: 'Professor', 'prof.': 'Professor', professor: 'Professor', dame: 'Dame', sir: 'Sir', mr: 'Mr', 'mr.': 'Mr', mrs: 'Mrs', 'mrs.': 'Mrs', ms: 'Ms', 'ms.': 'Ms' };

// "Prof Rafael Carazo Salas" -> { title: 'Professor', first: 'Rafael', rest: 'Carazo Salas', name }
export function splitName(full) {
  const tokens = full.trim().split(/\s+/).filter(Boolean);
  let title = '';
  while (tokens.length > 1 && TITLES[tokens[0].toLowerCase()]) title = TITLES[tokens.shift().toLowerCase()];
  return { title, first: tokens[0] || '', rest: tokens.slice(1).join(' '), name: tokens.join(' ') };
}

// Splits on commas, semicolons and " and " that aren't inside brackets.
function splitOutside(text, pattern) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const match = text.slice(i).match(pattern);
      if (match && match.index === 0) {
        parts.push(text.slice(start, i));
        start = i + match[0].length;
        i = start - 1;
      }
    }
  }
  parts.push(text.slice(start));
  return parts.map(part => part.trim()).filter(Boolean);
}

const singular = role => role.replace(/\bco-founders\b/i, 'co-founder').replace(/\bfounders\b/i, 'founder');

// The leaders field in data.js, as people: { name, role, title, first, rest }.
// `source` is named (published founders and leaders), register (directors
// from Companies House) or none.
export function parseLeaders(leaders = '') {
  if (!leaders.trim()) return { source: 'none', people: [] };
  const register = leaders.startsWith(DIRECTORS_PREFIX);
  const text = register ? leaders.slice(DIRECTORS_PREFIX.length) : leaders;
  const people = [];
  for (const segment of splitOutside(text, /^;\s*/)) {
    let rest = segment;
    let groupRole = '';
    const prefix = rest.match(/^(co-founders?|founders?)\s+/i);
    if (prefix) {
      groupRole = singular(prefix[1].toLowerCase());
      rest = rest.slice(prefix[0].length);
    }
    const pieces = splitOutside(rest, /^(,\s*|\s+and\s+)/).map(piece => {
      const match = piece.match(/^(.*?)\s*\(([^)]*)\)$/);
      return match ? { name: match[1].trim(), role: match[2].trim() } : { name: piece, role: '' };
    });
    // "A, B (co-founders)": the plural role belongs to everyone in the group.
    const last = pieces[pieces.length - 1];
    if (last && /founders\b/i.test(last.role) && pieces.slice(0, -1).every(piece => !piece.role)) {
      const role = singular(last.role);
      pieces.forEach(piece => { piece.role = role; });
    }
    for (const piece of pieces) {
      if (!piece.name) continue;
      people.push({ ...splitName(piece.name), display: piece.name, role: piece.role || groupRole || (register ? 'director' : '') });
    }
  }
  return { source: register ? 'register' : 'named', people };
}

// Which person to suggest first: the CSO or head of research for lab work,
// the CTO for data work, otherwise the CEO, then a founder.
export function recommendedIndex(people, offer) {
  const find = pattern => people.findIndex(person => pattern.test(person.role));
  const order = offer === 'lab' ? [/\bCSO\b|scientific|research/i, /\bCEO\b|chief executive/i, /founder/i]
    : offer === 'data' ? [/\bCTO\b|technology/i, /\bCEO\b|chief executive/i, /founder/i]
      : [/\bCEO\b|chief executive/i, /founder/i, /\bCSO\b/i];
  for (const pattern of order) {
    const index = find(pattern);
    if (index >= 0) return index;
  }
  return people.length ? 0 : -1;
}

/* ---------- Words from our data ---------- */

export const hasOwnDescription = company => Boolean(company.description) && !/^(UKRI-funded project:|Focus:|Registered for )/.test(company.description);

const CUT_AT = /,|;|:| – | - | \(| that | which | who | for | to | with | using | in | from | by | designed | built | made | aimed | based | founded | developing | delivering /;
const isAcronym = word => /^[A-Z0-9]{2,}|^[A-Z]-/.test(word);

// A short name for what the company makes: "your one-off gene therapy",
// "Orbit" (a product name), "your new gene-editing tool". Falls back to the
// field ("your gene therapy") when the description doesn't start with one.
export function techPhrase(company) {
  if (hasOwnDescription(company)) {
    const description = company.description.trim();
    const head = description.split(CUT_AT)[0].trim();
    let words = head.split(/\s+/).filter(Boolean);
    // "Orbit, an AI control panel…": a product name, used as it is.
    if (words.length === 1 && /^[A-Z][\w-]+$/.test(words[0]) && !/(ing|er)$/.test(words[0]) && !isAcronym(words[0]) && description.startsWith(`${words[0]},`)) return words[0];
    if (/^(a|an|the)$/i.test(words[0] || '')) words = words.slice(1);
    const usable = words.length >= 1 && words.length <= 4
      && !/ing$/i.test(words[0]) // "Making…", "Discovering…": a verb, not a thing
      && !/^(faster|cheaper|better|new)$/i.test(words[words.length - 1])
      && !(words.length === 1 && isAcronym(words[0]));
    if (usable) {
      const phrase = words.map((word, i) => (i === 0 && !isAcronym(word) ? word.charAt(0).toLowerCase() + word.slice(1) : word)).join(' ');
      return words.length <= 3 ? `your ${phrase}` : phrase;
    }
  }
  return FIELD_TECH[company.field] || FIELD_TECH.other;
}

// "Mar 2027" from "2027-03"
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthText = yearMonth => {
  const match = /^(\d{4})-(\d{2})/.exec(yearMonth || '');
  return match ? `${MONTHS[Number(match[2]) - 1]} ${match[1]}` : '';
};

// Facts from our data the student can build "One specific thing I noticed"
// on, each with where it comes from. Shown as prompts, never sent as-is.
export function openerPrompts(company) {
  const prompts = [];
  if (company.latestRound) {
    const when = monthText(company.roundDate);
    prompts.push({ kind: 'round', text: `Their latest round: ${company.latestRound}${when ? ` (${when})` : ''}`, source: company.sourceUrl });
  }
  if (hasOwnDescription(company)) prompts.push({ kind: 'tech', text: `What they do: ${company.description}`, source: company.sourceUrl });
  if (company.hiringSignal) prompts.push({ kind: 'hiring', text: `Hiring: ${company.hiringSignal}`, source: company.sourceUrl });
  if (company.grants) prompts.push({ kind: 'grants', text: `Grants: ${company.grants}`, source: '' });
  return prompts;
}

// An example opener from our data, for the student to rewrite in their own words.
export function exampleOpener(company) {
  const what = hasOwnDescription(company) ? company.description.charAt(0).toLowerCase() + company.description.slice(1) : '';
  if (company.latestRound && what) return `I read about your ${company.latestRound} and your work on ${what}.`;
  if (company.latestRound) return `I read about your ${company.latestRound}.`;
  if (what) return `I've been reading about your work on ${what}.`;
  return '';
}

/* ---------- The student ---------- */

// The profile (bt-profile answers) and the saved sender details (bt-me), as
// the builder's starting values.
export function senderDefaults(sender = {}, answers = {}) {
  const skills = answers.skills || [];
  const offerFromSkills = OFFER_FROM_SKILLS.find(([skill]) => skills.includes(skill))?.[1];
  const timingFromProfile = (answers.timing || []).find(key => TIMINGS.some(timing => timing.key === key));
  return {
    name: sender.name || '',
    course: sender.course || COURSE_NAMES[answers.course] || '',
    year: sender.year ?? answers.year ?? '',
    uni: sender.uni || '',
    proof: sender.proof ?? sender.hook ?? '',
    proofLink: sender.proofLink || '',
    offer: OFFERS[sender.offer] ? sender.offer : offerFromSkills || 'research',
    timing: TIMINGS.some(timing => timing.key === sender.timing) ? sender.timing : timingFromProfile || 'summer',
    tone: TONES[sender.tone] ? sender.tone : 'warm',
  };
}

export function introPhrase({ course, year }) {
  const template = YEAR_PHRASES[year] || YEAR_PHRASES[''];
  const filled = template.replace('{course}', course || '[your course]');
  return filled.replace(/\s+/g, ' ');
}

/* ---------- Building the email ---------- */

export const fill = (template, values) => template.replace(/\{(\w+)\}/g, (match, key) => (values[key] ? values[key] : match));

const sentence = text => {
  const trimmed = (text || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?…]$/.test(capital) ? capital : `${capital}.`;
};

export function greetingLine(tone, recipient, company) {
  const style = TONES[tone] || TONES.warm;
  if (!recipient || !recipient.first) return fill(style.teamGreeting, { company });
  // Formal: "Dr Kullmann", "Professor Carazo Salas", "Dame Catherine"; no title: the full name.
  const { title, first, rest, name } = recipient;
  const greetingName = !title ? name : ['Dame', 'Sir'].includes(title) ? `${title} ${first}` : `${title} ${rest || first}`;
  return fill(style.greeting, { first, greetingName });
}

function proofSentence(proof, link) {
  const text = (proof || '').trim().replace(/[.\s]+$/, '');
  const url = cleanUrl(link);
  if (text && url) return `${sentence(text).replace(/\.$/, '')} (${url}).`;
  if (text) return sentence(text);
  if (url) return `Here's an example of my work: ${url}.`;
  return '[One thing you’ve done, with a link to it.]';
}

export const offerWork = (offer, field) => (OFFERS[offer] ? OFFERS[offer].work[field] || OFFERS[offer].work.other : '');
export const timingText = key => (TIMINGS.find(timing => timing.key === key) || TIMINGS[0]).text;

// A programme's name as the body reads it: "Year in industry placement | Translational
// Medicine" becomes "Year in industry placement (Translational Medicine)".
export const programmeBodyName = name => {
  const [main, ...rest] = (name || '').split(/\s+\|\s+/);
  return rest.length ? `${main} (${rest.join(', ')})` : main;
};

// A programme's name short enough for a 2–6 word subject: the part before " | ",
// without brackets or the year. If that is still over 4 words, the company and
// what it is ("Immunocore placement", "Pfizer internship").
const PROGRAMME_NOUNS = [[/year[\s-]in[\s-]industry/i, 'Year in Industry'], [/summer school/i, 'summer school'], [/placement|sandwich/i, 'placement'], [/intern/i, 'internship'], [/open day/i, 'open day'], [/programme|program|scheme/i, 'programme']];
export function programmeShortName(name, company = '') {
  const main = (name || '').split(/\s+\|\s+/)[0]
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[,\s]*\b20\d\d(\s*[–/-]\s*\d{2,4})?\b/g, ' ')
    .replace(/[\s,:–-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (wordCount(main) <= 4) return main;
  const noun = (PROGRAMME_NOUNS.find(([pattern]) => pattern.test(name)) || [null, 'programme'])[1];
  const named = `${company} ${noun}`.trim();
  return wordCount(named) <= 4 ? named : noun;
}

// The subject options for a variant (always the variant's own list, filled in).
export function subjectOptions(variantKey, values) {
  const variant = VARIANTS[variantKey] || VARIANTS[DEFAULT_VARIANT];
  return variant.subjects.map(template => fill(template, values).replace(/\s+/g, ' ').trim());
}

// target: { name, field, origin, description, latestRound, ... } (a company),
//   or { name, programme } for a programme at a big company.
// recipient: one of parseLeaders().people, a typed name ({ name }), or null.
// sender: senderDefaults(). inputs: the per-email answers.
// Returns { subjects, body }.
export function buildEmail({ variant: variantKey = DEFAULT_VARIANT, target, recipient = null, sender, inputs = {} }) {
  const variant = VARIANTS[variantKey] ? variantKey : DEFAULT_VARIANT;
  const company = target.name;
  const tone = TONES[sender.tone] ? sender.tone : 'warm';
  const who = recipient && recipient.first ? recipient : recipient && recipient.name ? splitName(recipient.name) : null;
  const name = sender.name || '[your name]';
  const intro = `I'm ${name}, ${introPhrase(sender)} at ${sender.uni || '[your university]'}`;
  const opener = sentence(inputs.noticed) || `[One specific thing you noticed about ${company}.]`;
  const proof = proofSentence(sender.proof, sender.proofLink);
  const offer = `I'd love to help with ${offerWork(sender.offer, target.field) || '[what you could help with]'}, ${timingText(sender.timing)}. Happy to send my CV.`;
  const close = `${(TONES[tone] || TONES.warm).signOff}\n${name}`;
  const greeting = greetingLine(tone, who, variant === 'bigco' && !who ? `${company} early careers` : company);
  const courseShort = (sender.course || 'biotech').split(/\s+/).slice(0, 2).join(' ');
  const values = {
    company, courseShort: courseShort.toLowerCase(), tech: techPhrase(target),
    programme: programmeShortName(inputs.programme || target.programme, company) || 'the programme',
    event: inputs.event || 'the event', original: inputs.original || 'your email',
  };

  let paragraphs;
  if (variant === 'spinout') {
    const group = (inputs.group || '').trim() || '[the university group]';
    paragraphs = [opener, `${intro}, and I've followed the research from ${group} that ${company} grew out of. ${proof}`, offer, VARIANTS.spinout.question];
  } else if (variant === 'bigco') {
    const applied = inputs.appliedOn ? ` on ${inputs.appliedOn}` : ' [when you applied]';
    // After a colon the question keeps the student's own first letter.
    const asked = (inputs.question || '').trim().replace(/\s+/g, ' ').replace(/[.?!\s]+$/, '');
    const question = asked ? `${asked}?` : '[one specific question about the programme?]';
    const programme = programmeBodyName(inputs.programme || target.programme) || 'programme';
    paragraphs = [`I applied for the ${programme}${applied} and have one quick question: ${question}`, `${intro}. ${proof}`, 'Thank you for your time.'];
  } else if (variant === 'advice') {
    const area = (inputs.area || '').trim() || target.areaLabel || 'biotech';
    paragraphs = [opener, `${intro}, and I'm working out how to get into ${area}. I'm not asking for a job, just advice from someone who has done it.`, VARIANTS.advice.question];
  } else if (variant === 'event') {
    const event = (inputs.event || '').trim() || '[the event]';
    const topic = (inputs.eventTopic || '').trim();
    const met = `It was great to speak with you at ${event}${topic ? ` about ${topic.replace(/[.\s]+$/, '')}` : ''}.`;
    const noticed = sentence(inputs.noticed);
    paragraphs = [noticed ? `${met} ${noticed}` : met, `${intro}. ${proof}`, offer, VARIANTS.event.question];
  } else if (variant === 'reply') {
    const summary = (inputs.replySummary || '').trim().replace(/[.\s]+$/, '');
    const availability = (inputs.availability || '').trim().replace(/[.\s]+$/, '') || '[when you’re available]';
    paragraphs = [`Thank you for getting back to me${summary ? `: ${summary.charAt(0).toLowerCase()}${summary.slice(1)}` : ''}.`,
      `I've attached my CV, and I'm available ${availability}.`, VARIANTS.reply.question];
  } else {
    paragraphs = [opener, `${intro}. ${proof}`, offer, VARIANTS.founder.question];
  }
  return {
    subjects: subjectOptions(variant, values),
    body: [greeting, ...paragraphs, close].join('\n\n'),
  };
}

/* ---------- Checking it ---------- */

// Words in the body. A link counts as one word.
export const wordCount = text => (text || '').split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

export function lengthBand(words, { followUp = false } = {}) {
  if (followUp) return words < LENGTH.followUpMax ? 'green' : 'red';
  if (words > LENGTH.amberMax) return 'red';
  if (words > LENGTH.greenMax) return 'amber';
  return words >= LENGTH.greenMin ? 'green' : 'amber';
}

const lower = text => (text || '').toLowerCase().replace(/[’‘]/g, "'");
const paragraphsOf = body => (body || '').split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
const questionCount = body => ((body || '').match(/\?/g) || []).length;
const hasUrl = text => /\bhttps?:\/\/[^\s)]+|\b[\w-]+\.(?:com|io|org|net|dev|uk|ac\.uk|me|bio|ai|co)(?:\/[^\s)]*)?/i.test(text || '');
const placeholderIn = text => /\[[^\]]*\]|\{[a-z]+\}/i.test(text || '');

// The name after "Hi" or "Dear" on the first line, or null for "… team,".
export function greetingName(body) {
  const first = (body || '').split('\n').find(line => line.trim()) || '';
  const match = first.match(/^\s*(?:hi|hello|dear|hey)\s+(.+?)\s*[,!]?\s*$/i);
  if (!match || /\bteam\b/i.test(match[1])) return null;
  return match[1];
}

// Is every word of the greeting's name spelled exactly as in a known name?
export function nameMatches(name, knownNames) {
  const words = name.split(/\s+/).filter(word => !TITLES[word.toLowerCase()]);
  return knownNames.some(known => {
    const parts = known.split(/\s+/);
    return words.length > 0 && words.every(word => parts.includes(word));
  });
}

// For a name that doesn't match: the closest known name ignoring case and accents.
const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function closestName(name, knownNames) {
  const words = name.split(/\s+/).filter(word => !TITLES[word.toLowerCase()]).map(fold);
  return knownNames.find(known => words.some(word => fold(known).split(/\s+/).includes(word))) || knownNames[0] || '';
}

export const CHECK_LABELS = {
  opener: 'Specific opener',
  group: 'Mentions the university group',
  applied: 'Says you’ve applied',
  ownQuestion: 'A specific question',
  event: 'Names the event',
  thanks: 'Thanks them',
  availability: 'Gives your availability',
  question: 'One question',
  length: `${LENGTH.greenMin}–${LENGTH.greenMax} words`,
  proof: 'Proof link',
  placeholders: 'No placeholders left',
  banned: 'No banned phrases',
  noAttachment: 'No attachment mention',
  noJobAsk: 'Asks for advice, not a job',
  name: 'Name spelled as in our data',
  subject: 'Subject line',
};

// Checks the email. Returns [{ id, label, pass, tip }] in the variant's order.
// knownNames: the people's names from our data (plus a name the student typed).
export function checkEmail({ variant: variantKey = DEFAULT_VARIANT, subject = '', body = '', knownNames = [], inputs = {} }) {
  const variant = VARIANTS[variantKey] || VARIANTS[DEFAULT_VARIANT];
  const text = lower(body);
  const parts = paragraphsOf(body);
  const words = wordCount(body);
  const rules = {
    opener() {
      const opener = parts[1] || '';
      if (placeholderIn(opener) || wordCount(opener) < OPENER_MIN_WORDS) return 'Open with one specific thing about them: their latest round, a paper, a talk or their technology.';
      if (GENERIC_OPENERS.some(phrase => lower(opener).includes(phrase))) return 'Name something specific (a result, a round, a paper) instead of praising the company in general.';
      return '';
    },
    group: () => (inputs.group && text.includes(lower(inputs.group).trim()) ? '' : 'Name the lab or university group the company came from.'),
    applied: () => (/\bapplied\b/.test(text) && inputs.appliedOn ? '' : 'Say which programme you applied for, and when.'),
    ownQuestion: () => {
      const question = (inputs.question || '').trim();
      if (wordCount(question) < 6) return 'Ask one specific question only they can answer, e.g. about the team or the work.';
      return /\b(any advice|any tips|any updates?|what are my chances)\b/i.test(question) ? 'Make the question specific to the programme or the team.' : '';
    },
    event: () => (inputs.event && text.includes(lower(inputs.event).trim()) ? '' : 'Name the event where you met.'),
    thanks: () => (/\bthank/.test(text) ? '' : 'Thank them for replying.'),
    availability: () => (inputs.availability && /\bavailable\b/.test(text) ? '' : 'Say when you’re free, e.g. “any afternoon next week”.'),
    question() {
      const count = questionCount(body);
      if (count === 0) return 'End with one question they can answer in a sentence.';
      return count > 1 ? `Keep one question: there are ${count}.` : '';
    },
    length() {
      if (words > LENGTH.greenMax) return `${words} words: cut to ${LENGTH.greenMax} or fewer. Shorten the opener or the proof point.`;
      return words < LENGTH.greenMin ? `${words} words: a little short. Add your proof point or the offer.` : '';
    },
    proof: () => (hasUrl(body) ? '' : 'Add a link to one thing you’ve done: a project, poster, GitHub or blog.'),
    placeholders: () => (placeholderIn(body) || placeholderIn(subject) ? 'Fill in everything still in [brackets].' : ''),
    banned() {
      const found = BANNED_PHRASES.find(({ phrase }) => text.includes(phrase));
      if (found) return found.tip.replace('{company}', '…');
      if (!variant.allowCallAsk && CALL_ASKS.some(phrase => text.includes(phrase))) return 'Don’t ask for a call in a first email: ask whether they’d consider it.';
      return '';
    },
    noAttachment: () => (!variant.allowAttachment && ATTACHMENT_WORDS.some(word => text.includes(word))
      ? 'Don’t attach anything to a first email: “Happy to send my CV” is enough.' : ''),
    noJobAsk: () => (/\b(internship|vacanc|position|placement|hire me|a job with)\b/.test(text.replace("not asking for a job", ''))
      ? 'Keep it to advice: leave out internships and jobs.' : ''),
    name() {
      const name = greetingName(body);
      if (!name || !knownNames.length || nameMatches(name, knownNames)) return '';
      return `Check the spelling: our data has “${closestName(name, knownNames)}”.`;
    },
    subject() {
      const value = subject.trim();
      const count = wordCount(value);
      if (!value) return 'Add a subject: a blank one looks like spam.';
      if (count < SUBJECT.minWords || count > SUBJECT.maxWords) return `Use ${SUBJECT.minWords}–${SUBJECT.maxWords} words (now ${count}).`;
      if (SUBJECT.banned.some(phrase => lower(value).includes(phrase))) return 'Make it specific to them, not “Internship application”.';
      // Shouting: the whole subject in capitals, or two or more long words in capitals
      // (one is allowed: a company may write its name that way, e.g. BIOCAPTIVA).
      const shouted = value.split(/\s+/).filter(word => /^[A-Z][A-Z0-9-]{3,}[?!.]?$/.test(word)).length;
      if (shouted >= 2 || (count > 1 && value === value.toUpperCase() && /[A-Z]/.test(value))) return 'No capitals-only subjects.';
      return '';
    },
  };
  return variant.checks.map(id => {
    const tip = rules[id]();
    return { id, label: CHECK_LABELS[id], pass: !tip, tip };
  });
}

/* ---------- Sending (from the student's own email) ---------- */

const encode = value => encodeURIComponent(value || '');

// Links that open a new email in the student's own app. Nothing is sent by us.
export function composeLinks({ to = '', subject = '', body = '' }) {
  const crlf = body.replace(/\r?\n/g, '\r\n');
  return {
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encode(to)}&su=${encode(subject)}&body=${encode(body)}`,
    outlook: `https://outlook.office.com/mail/deeplink/compose?to=${encode(to)}&subject=${encode(subject)}&body=${encode(body)}`,
    mailto: `mailto:${encode(to)}?subject=${encode(subject)}&body=${encode(crlf)}`,
  };
}

export const isEmailAddress = value => /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+$/.test((value || '').trim());

export const linkedinFits = note => [...(note || '')].length <= LINKEDIN_NOTE_MAX;
