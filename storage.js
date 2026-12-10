// What the site remembers in this browser: the shortlist (bt-stars) and the
// student's details for the email draft (bt-me). Nothing leaves the browser.

const SHORTLIST_KEY = 'bt-stars';
const SENDER_KEY = 'bt-me';
const THEME_KEY = 'bt-theme';
const DENSITY_KEY = 'bt-density';

// Until December 2026 the shortlist stored each company's position in the
// list. These are the companies in that original order, so old shortlists
// still point at the right companies after the list grows or is re-sorted.
const LEGACY_ORDER = [
  'octopath-ai', 'epilepsygtx', 'houdini-bio', 'cambiotics', 'cardiatec', 'tolemy-bio',
  'ambitious-bio', 'outsee', 'camgene-therapeutics', 'biotryp-therapeutics', 'siftr-bio', 'nk-io',
  'korecyte-bio', 'big-picture-bio', 'outpost-bio', 'kiin-bio', 'sable-bio', 'neobe-therapeutics',
  'entelo-bio', 'respiro-diagnostics', 'imperagen', 'cytotrait', 'biocaptiva', 'concinnity-genetics',
  'glox-therapeutics', 'kodiform-therapeutics', 'singula-bio', 'orfonyx-bio', 'sandbox-bioscience', 'scarlet-therapeutics',
  'cellvoyant', 'tilebio', 'entourage-ai', 'glen-clova-scientific', 're-aim-therapeutics', 'recondria-therapeutics',
  'biotix', 'eterna-biologics', 'helical', 'scindo', 'imphatec', 'syntato',
  'tagomics', 'silvia-bio', 'healome-therapeutics', 'forge-genetics', 'qmatter', 'biotalife-healthcare',
  'bloomsbury-genetic-therapies', 'axovia-therapeutics', 'nuclide-therapeutics', 'prosemble', 'orthogonal-peptides', 'neela-biotech',
  '52north', 'pharmenable', 'semarion', 'yellowstone-biosciences', 'icosphere-biosciences', 'cirrus-therapeutics',
  'nunabio', 'atelerix', 'metallobio', 'sulantrix', 'awen-oncology', 'ternary-therapeutics',
];

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or storage full: the shortlist just won't persist.
  }
}

// Returns a Set of company slugs. Old numeric entries are translated.
export function loadShortlist() {
  const stored = read(SHORTLIST_KEY, []);
  const slugs = (Array.isArray(stored) ? stored : [])
    .map(entry => typeof entry === 'number' ? LEGACY_ORDER[entry] : entry)
    .filter(entry => typeof entry === 'string' && entry);
  return new Set(slugs);
}

export function saveShortlist(slugs) {
  write(SHORTLIST_KEY, [...slugs]);
}

export function loadSender() {
  const sender = read(SENDER_KEY, {});
  return sender && typeof sender === 'object' ? sender : {};
}

export function saveSender(sender) {
  write(SENDER_KEY, sender);
}

// '' follows the system; 'light' or 'dark' overrides it (applied early by theme.js).
export function loadTheme() {
  const theme = read(THEME_KEY, '');
  return theme === 'light' || theme === 'dark' ? theme : '';
}

export function saveTheme(theme) {
  write(THEME_KEY, theme);
}

// List rows: 'comfortable' (default) or 'compact'.
export function loadDensity() {
  return read(DENSITY_KEY, '') === 'compact' ? 'compact' : 'comfortable';
}

export function saveDensity(density) {
  write(DENSITY_KEY, density);
}
