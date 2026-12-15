// Text helpers: HTML to text, title normalising and fuzzy matching, and
// pulling facts the advert states (dates, duration, pay). Every extractor
// returns '' when the text doesn't say: nothing is ever guessed.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', pound: '£', hellip: '…' };

export function decodeEntities(text) {
  return String(text || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

export function htmlToText(html) {
  return decodeEntities(String(html || '')
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v ]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

// The words of a title that identify a role, for dedupe: lower case, no
// punctuation, no years or cycle words, no filler.
const FILLER = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'for', 'to', 'at', 'with', 'uk', 'gb', 'job', 'role', 'position', 'opportunity', 'programme', 'program', 'scheme', 'student', 'students', 'undergraduate', 'm', 'f', 'd', 'x', 'all', 'genders', 'fixed', 'term', 'contract', 'ftc', 'temporary']);
export function normaliseTitle(title) {
  return decodeEntities(title).toLowerCase()
    .replace(/\b20\d\d(\s*[-–/]\s*(20)?\d\d)?\b/g, ' ')
    .replace(/\b(\d+)\s*-?\s*months?\b/g, '$1month')
    .replace(/[^a-z0-9&]+/g, ' ')
    .split(' ').filter(word => word && !FILLER.has(word)).join(' ');
}

function bigrams(text) {
  const s = ` ${text} `;
  const out = new Map();
  for (let i = 0; i < s.length - 1; i += 1) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}

// Dice coefficient on character bigrams of the normalised titles, 0..1.
export function titleSimilarity(a, b) {
  const x = normaliseTitle(a);
  const y = normaliseTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x);
  const B = bigrams(y);
  let overlap = 0;
  let total = 0;
  for (const [g, n] of A) { overlap += Math.min(n, B.get(g) || 0); total += n; }
  for (const n of B.values()) total += n;
  return (2 * overlap) / total;
}

export function normaliseEmployer(name) {
  return decodeEntities(name).toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(plc|ltd|limited|llc|inc|uk|gmbh|ag|sa|group|holdings|the|company|co|pharmaceuticals?|biosciences?|therapeutics|biotech(nology)?)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

/* ---------- Dates ---------- */

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthIndex = word => MONTHS.findIndex(m => m.startsWith(word.toLowerCase().slice(0, 3)));
const pad = n => String(n).padStart(2, '0');

// "31 January 2027", "31st Jan 2027", "2027-01-31", "31/01/2027" -> YYYY-MM-DD or ''.
export function parseDate(text) {
  const s = String(text || '').trim();
  let m = s.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\.?,?\\s+(20\\d\\d)\\b`, 'i'));
  if (m) return valid(+m[3], monthIndex(m[2]) + 1, +m[1]);
  m = s.match(new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d\\d)\\b`, 'i'));
  if (m) return valid(+m[3], monthIndex(m[1]) + 1, +m[2]);
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/);
  if (m) return valid(+m[3], +m[2], +m[1]); // UK order
  return '';
}

function valid(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCMonth() === mo - 1 ? `${y}-${pad(mo)}-${pad(d)}` : '';
}

// A date stated right after one of the labels, e.g. "Closing date: 31 January 2027".
export function labelledDate(text, labels) {
  const s = String(text || '');
  for (const label of labels) {
    const re = new RegExp(`${label}[^\\n.]{0,25}?[:\\-–]?\\s*([^\\n]{0,40})`, 'i');
    const m = s.match(re);
    if (m) {
      const date = parseDate(m[1]);
      if (date) return date;
    }
  }
  return '';
}

export const closingDate = text => labelledDate(text, ['closing date', 'applications close', 'application deadline', 'deadline for applications', 'closes on', 'apply by', 'deadline']);
export const openingDate = text => labelledDate(text, ['applications open', 'opens on', 'opening date']);

// "September 2027", "start date: 1 September 2027" -> as written, or ''.
export function startDate(text) {
  const s = String(text || '');
  const m = s.match(new RegExp(`(?:start(?:ing)? date|start(?:s|ing)? (?:in|on|from)|commenc(?:e|es|ing) (?:in|on))\\s*[:\\-–]?\\s*((?:\\d{1,2}(?:st|nd|rd|th)?\\s+)?${MONTH_RE}\\s+20\\d\\d)`, 'i'));
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

// "12 months", "12-month", "10 weeks", "six months" -> "12 months", or ''.
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fifteen: 15 };
export function duration(text) {
  const m = String(text || '').match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fifteen)\s*[- ]?\s*(month|week)s?\b/i);
  if (!m) return '';
  const n = WORDS[m[1].toLowerCase()] || Number(m[1]);
  if (!n || (m[2].toLowerCase() === 'month' && n > 15) || (m[2].toLowerCase() === 'week' && n > 26)) return '';
  return `${n} ${m[2].toLowerCase()}${n === 1 ? '' : 's'}`;
}

// Pay, only when the text states an amount in pounds: "£24,000 per year", "£12.60 per hour".
export function pay(text) {
  const m = String(text || '').match(/£\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:k\b))?(?:\s*[-–to]+\s*£?\s?\d[\d,]*(?:\.\d{1,2})?(?:\s*k\b)?)?(?:\s*(?:per|a|\/)\s*(?:annum|year|yr|hour|hr|month|week|day))?(?:\s*pro[- ]rata)?/i);
  return m ? m[0].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
}

/* ---------- Eligibility, in our own words ---------- */

// A short sentence built only from facts the advert states, never copied text.
export function eligibilitySummary(text) {
  const s = String(text || '').toLowerCase();
  const who = [];
  if (/penultimate year/.test(s)) who.push('penultimate-year students');
  else if (/(second|2nd)[- ]year/.test(s)) who.push('second-year students');
  if (/final[- ]year/.test(s)) who.push('final-year students');
  if (!who.length && /undergraduate/.test(s)) who.push('undergraduates');
  const parts = [];
  if (who.length) parts.push(`For ${who.join(' and ')}`);
  if (/(placement|sandwich) (year )?(is )?(a )?(required|compulsory|mandatory|integral) (part )?(of|for) (your|their|the) degree|degree (that )?(includes|requires) a (placement|year in industry)|as part of (your|their|a) degree/.test(s)) parts.push(parts.length ? 'on a degree that includes a placement' : 'For students on a degree that includes a placement');
  // Subjects only from sentences about the student's degree, not the
  // employer's own business ("our neuroscience pipeline").
  const study = s.split(/(?<=[.!?\n])\s+/).filter(sentence => /studying|degree in|degree subject|students? of|pursuing|majoring|background in|undergraduates? in|discipline|subject such as|subjects such as|related subject|related field/.test(sentence)).join(' ');
  const subjects = ['biology', 'biochemistry', 'chemistry', 'pharmacology', 'pharmacy', 'biomedical science', 'microbiology', 'genetics', 'neuroscience', 'bioinformatics', 'computer science', 'engineering', 'chemical engineering', 'data science', 'mathematics', 'statistics', 'physics', 'business', 'immunology'].filter(word => new RegExp(`\\b${word}\\b`).test(study));
  if (subjects.length) parts.push(`${parts.length ? 'studying' : 'Studying'} ${subjects.slice(0, 4).join(', ')}${subjects.length > 4 ? ' or similar' : ''}`);
  if (/right to work in the uk|eligible to work in the uk|no (visa )?sponsorship|unable to (offer|provide) (visa )?sponsorship/.test(s)) parts.push('must already have the right to work in the UK');
  return parts.length ? `${parts.join(' ')}.`.replace(/\s+/g, ' ').slice(0, 300) : '';
}

// "Location: Stevenage, UK" -> ['Stevenage, UK'], only when the page labels
// it as the job's location; stops at the next label on the line.
const NEXT_LABEL = /\s+(job description|description|department|category|job type|posted|date posted|apply|salary|closing|job id|requisition|function|employment type|contract|hours|team|about)\b.*$/i;
export function statedLocations(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/(?:^|\n|\s)(?:job location|work location|primary location|locations?)\s*[:\-–]\s*([^\n|]{2,120})/gi)) {
    const value = m[1].replace(NEXT_LABEL, '').replace(/\s+/g, ' ').trim().replace(/[.;,:]+$/, '');
    const short = value.length > 110 ? value.slice(0, value.lastIndexOf(',', 110)).trim() : value;
    if (short.length >= 2 && !out.includes(short)) out.push(short);
    if (out.length >= 3) break;
  }
  return out;
}
