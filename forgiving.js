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

// Postel's law for every form: fields marked data-clean="url" or "email" are
// tidied when you leave them, and show the cleaned value, so "lab.ac.uk/news"
// and "Dr Ada <ada@lab.ac.uk>" are accepted rather than refused.
const CLEANERS = { url: cleanUrl, email: cleanEmail };
function tidy(input) {
  const clean = CLEANERS[input?.dataset?.clean];
  if (!clean) return;
  const cleaned = clean(input.value.trim().replace(/\s+/g, ' '));
  if (cleaned === input.value) return;
  input.value = cleaned;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export function setupForgivingInputs(root = document) {
  root.addEventListener('focusout', event => tidy(event.target));
  // Enter submits without leaving the field: tidy the whole form first.
  root.addEventListener('submit', event => event.target.querySelectorAll?.('[data-clean]').forEach(tidy), true);
}
