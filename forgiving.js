// Accept messy input, give back clean output (Postel's law). Pure functions,
// used by the searches and the Outreach coach's fields.

// Lower case, no accents, "&" read as "and", punctuation as spaces:
// "Gène & Cell-Therapy" → "gene and cell therapy".
export function foldText(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}£$€%+]+/gu, ' ')
    .trim();
}

// Short forms people type, read as what they mean. Each alias may match any of
// its targets. Keys and targets are folded text.
export const ALIASES = {
  cambs: ['cambridge'], cambridgeshire: ['cambridge'], camb: ['cambridge'],
  oxon: ['oxford'], ox: ['oxford'],
  ldn: ['london'], manc: ['manchester'], brum: ['birmingham'], edin: ['edinburgh'],
  kings: ['kings college'], kcl: ['kings college'], ucl: ['ucl', 'university college london'],
  icl: ['imperial'], qub: ['queens university belfast'], crick: ['crick'],
  spinout: ['spinout', 'spin out', 'spun out', 'university'],
  dx: ['diagnostic'], diagnostics: ['diagnostic'],
  cgt: ['gene and cell therapy', 'cell therapy', 'gene therapy'],
  ml: ['machine learning', 'ai'], synbio: ['synthetic biology'],
  agritech: ['agri'], agtech: ['agri'], agri: ['agri', 'agriculture'],
  preseed: ['pre seed'], abx: ['antibiotic', 'antimicrobial'], mab: ['antibod'],
  biotech: ['bio'], therapeutics: ['therapeutic'],
};

// Phrases folded to one word before the query is split.
const PHRASES = [
  [/\bspin (out|off)s?\b|\bspun out\b|\bspinoffs?\b|\bspinouts\b/g, 'spinout'],
  [/\bpre seed\b/g, 'preseed'],
  [/\bgene (and )?cell\b|\bcell (and )?gene\b/g, 'cgt'],
];

// Edit distance (with swapped letters counting as one), stopping early past `max`.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, prev2[j - 2] + 1);
      row[j] = value;
      if (value < best) best = value;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length];
}

const tokenCache = new Map();
function tokensOf(folded) {
  let tokens = tokenCache.get(folded);
  if (!tokens) {
    if (tokenCache.size > 2000) tokenCache.clear();
    tokens = [...new Set(folded.split(' '))];
    tokenCache.set(folded, tokens);
  }
  return tokens;
}

// A typo is forgiven in words of 5 letters or more: one slip up to 7 letters,
// two from 8. The first letter has to be right, which keeps "cancer" from
// finding "dancer".
function nearWord(folded, word) {
  if (word.length < 5) return false;
  const max = word.length >= 8 ? 2 : 1;
  return tokensOf(folded).some(token => token[0] === word[0]
    && (editDistance(word, token, max) <= max
      || (token.length > word.length && editDistance(word, token.slice(0, word.length), max) <= max)));
}

// The query's words, with phrases joined ("spin out" → "spinout").
export function queryWords(query) {
  let text = foldText(query);
  for (const [pattern, word] of PHRASES) text = text.replace(pattern, word);
  return text.split(' ').filter(Boolean);
}

// One word of the query: as typed, as one of its aliases, or with a typo.
export function matchesWord(folded, word) {
  return folded.includes(word)
    || (ALIASES[word] || []).some(alias => folded.includes(alias))
    || nearWord(folded, word);
}

// Every word of the query appears somewhere in the text, in any order.
// `folded` is the text already passed through foldText.
export function matchesQuery(folded, query) {
  return queryWords(query).every(word => matchesWord(folded, word));
}

// Folds each item's text once and keeps it, so a list filters as fast as you type.
export function foldCache(textOf) {
  const cache = new WeakMap();
  return item => {
    if (!cache.has(item)) cache.set(item, foldText(textOf(item)));
    return cache.get(item);
  };
}

// An email address as people paste it: "Dr Ada Lovelace <ada@lab.ac.uk>",
// "mailto:ada@lab.ac.uk", " ada@lab.ac.uk. " → "ada@lab.ac.uk".
export function cleanEmail(value) {
  let text = String(value ?? '').trim();
  const angled = text.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angled) text = angled[1];
  return text.replace(/^mailto:/i, '').replace(/\?.*$/, '').replace(/^[<("'\s]+|[>)"'.,;:\s]+$/g, '');
}

// A link as people type it: "github.com/me/project" → "https://github.com/me/project".
// Leaves anything that isn't a web address alone.
export function cleanUrl(value) {
  const text = String(value ?? '').trim().replace(/^<|>$/g, '').replace(/[.,;]+$/, '');
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (/^\/\//.test(text)) return `https:${text}`;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return `https://${text}`;
  return text;
}

/* ---------- Dates and money as people type them ---------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthOf = word => MONTHS.indexOf(String(word).slice(0, 3).toLowerCase());
const pad = n => String(n).padStart(2, '0');
const isoOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const validDay = (y, m, d) => {
  const date = new Date(y, m, d);
  return date.getFullYear() === y && date.getMonth() === m && date.getDate() === d ? date : null;
};

// "15 jan", "15th January 2027", "Jan 15", "15/1/27", "2027-01-15", "today"
// → "2027-01-15" (UK day-month order). With no year, the date nearest to
// `today` in the direction asked: prefer 'past' (when you applied), 'future'
// (when an event starts) or 'near'. Returns '' when it can't tell.
export function parseLooseDate(value, { today = new Date(), prefer = 'near' } = {}) {
  const text = String(value ?? '').trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[,]/g, ' ').replace(/\s+/g, ' ');
  if (!text) return '';
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const shift = days => isoOf(new Date(base.getFullYear(), base.getMonth(), base.getDate() + days));
  if (text === 'today') return shift(0);
  if (text === 'yesterday') return shift(-1);
  if (text === 'tomorrow') return shift(1);
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) return validDay(+match[1], match[2] - 1, +match[3]) ? `${match[1]}-${pad(match[2])}-${pad(match[3])}` : '';
  let day; let month; let year = null;
  if ((match = text.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/))) {
    [, day, month, year] = match;
    month -= 1;
  } else if ((match = text.match(/^(?:[a-z]+ )?(\d{1,2}) ([a-z]+)(?: (\d{2}|\d{4}))?$/))) {
    [, day, , year] = match;
    month = monthOf(match[2]);
  } else if ((match = text.match(/^([a-z]+) (\d{1,2})(?: (\d{2}|\d{4}))?$/))) {
    [, , day, year] = match;
    month = monthOf(match[1]);
  } else return '';
  day = Number(day);
  if (month < 0 || month > 11) return '';
  if (year) {
    year = Number(year.length === 2 ? `20${year}` : year);
    const date = validDay(year, month, day);
    return date ? isoOf(date) : '';
  }
  const options = [-1, 0, 1].map(offset => validDay(base.getFullYear() + offset, month, day)).filter(Boolean);
  const pool = options.filter(date => (prefer === 'past' ? date <= base : prefer === 'future' ? date >= base : true));
  const pick = (pool.length ? pool : options).sort((a, b) => Math.abs(a - base) - Math.abs(b - base))[0];
  return pick ? isoOf(pick) : '';
}

// "1.5m", "£1.5M", "$2 million", "250k", "1,500,000", "£1.2bn" → { amount, currency }.
// The currency is '£' unless the text says $ or €. Returns null when there is no amount.
export function parseMoney(value) {
  const text = String(value ?? '').trim().toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1');
  const match = text.match(/(?:([£$€])\s*)?(\d+(?:\.\d+)?)\s*(k|m|mn|bn|b|thousand|million|billion)?\b/);
  if (!match) return null;
  const scale = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 }[match[3]] || 1;
  const currency = match[1] || (/\busd\b|dollar/.test(text) ? '$' : /\beur\b|euro/.test(text) ? '€' : '£');
  return { amount: Number(match[2]) * scale, currency, match: match[0] };
}

// Money the way the site writes it: "£1.5M", "£250k", "£2.1bn".
export function formatMoney(amount, currency = '£') {
  if (amount >= 1e9) return `${currency}${+(amount / 1e9).toFixed(1)}bn`;
  if (amount >= 1e6) return `${currency}${+(amount / 1e6).toFixed(amount >= 1e7 ? 0 : 1)}M`;
  if (amount >= 1e3) return `${currency}${Math.round(amount / 1e3)}k`;
  return `${currency}${Math.round(amount)}`;
}

// Rewrites the amount inside a phrase: "1.5m seed round" → "£1.5M seed round".
export function cleanMoneyText(value) {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ').replace(/(\d),(?=\d{3}\b)/g, '$1');
  const match = text.match(/(?:([£$€])\s*)?(\d+(?:\.\d+)?)\s*(k|m|mn|bn|b|thousand|million|billion)?\b/i);
  const money = match && parseMoney(match[0]);
  if (!money || money.amount < 1000) return text;
  const currency = match[1] || money.currency;
  return text.slice(0, match.index) + formatMoney(money.amount, currency) + text.slice(match.index + match[0].length);
}

// Postel's law for every form: fields marked data-clean="url" or "email" are
// tidied when you leave them, and show the cleaned value, so "lab.ac.uk/news"
// and "Dr Ada <ada@lab.ac.uk>" are accepted rather than refused.
const displayDate = (value, prefer) => {
  const iso = parseLooseDate(value, { prefer });
  if (!iso) return String(value ?? '').trim();
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const CLEANERS = {
  url: cleanUrl, email: cleanEmail, money: cleanMoneyText,
  date: (value, input) => displayDate(value, input?.dataset.prefer),
};

// The ISO date in a forgiving date field ('' if it can't be read).
export const dateFieldValue = input => parseLooseDate(input?.value, { prefer: input?.dataset.prefer });
function tidy(input) {
  const clean = CLEANERS[input?.dataset?.clean];
  if (!clean) return;
  const cleaned = clean(input.value.trim().replace(/\s+/g, ' '), input);
  if (cleaned === input.value) return;
  input.value = cleaned;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export function setupForgivingInputs(root = document) {
  root.addEventListener('focusout', event => tidy(event.target));
  // Enter submits without leaving the field: tidy the whole form first.
  root.addEventListener('submit', event => event.target.querySelectorAll?.('[data-clean]').forEach(tidy), true);
}
