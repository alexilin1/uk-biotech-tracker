// What the site remembers in this browser: the shortlist (bt-stars), the
// outreach tracker (bt-tracker), the student's details for the email draft
// (bt-me), the Outreach coach's drafts and sent emails (bt-outreach), saved internship and placement applications (bt-applications) and
// display choices. Nothing leaves the browser unless the student signs in:
// then sync.js copies the three lists to the account (see onListsSaved).

import { blankEntry, cleanEntry } from './tracker.js';
import { cleanApplication } from './applications.js';

const SHORTLIST_KEY = 'bt-stars';
const SENDER_KEY = 'bt-me';
const THEME_KEY = 'bt-theme';
const DENSITY_KEY = 'bt-density';
const TRACKER_KEY = 'bt-tracker';
const APPLICATIONS_KEY = 'bt-applications';
const OUTREACH_KEY = 'bt-outreach';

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

// sync.js listens for changes to the lists (shortlist, tracker, applications).
let listsListener = null;
export function onListsSaved(listener) {
  listsListener = listener;
}
const listsSaved = () => listsListener?.();

// The three lists as stored, without filling anything in.
export function readLists() {
  const shortlist = loadShortlist();
  const stored = read(TRACKER_KEY, {});
  const tracker = {};
  for (const [slug, entry] of Object.entries(stored && typeof stored === 'object' ? stored : {})) tracker[slug] = cleanEntry(entry);
  return { shortlist, tracker, applications: loadApplications() };
}

export function saveShortlist(slugs) {
  write(SHORTLIST_KEY, [...slugs]);
  listsSaved();
}

export function loadSender() {
  const sender = read(SENDER_KEY, {});
  return sender && typeof sender === 'object' ? sender : {};
}

export function saveSender(sender) {
  write(SENDER_KEY, sender);
}

// '' follows the system; 'light' or 'dark' overrides it (applied early by the inline script in index.html).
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

// The tracker: { slug: { status, changed: 'YYYY-MM-DD' or '', note } }.
// bt-stars stays the list of shortlisted companies; every one of them gets an
// entry here ('Not contacted', no date) the first time this runs, so nothing
// shortlisted before the tracker existed is lost. Unstarring keeps the entry.
export function loadTracker(shortlist) {
  const stored = read(TRACKER_KEY, {});
  const tracker = {};
  for (const [slug, entry] of Object.entries(stored && typeof stored === 'object' ? stored : {})) {
    tracker[slug] = cleanEntry(entry);
  }
  let added = false;
  for (const slug of shortlist) {
    if (!tracker[slug]) {
      tracker[slug] = blankEntry();
      added = true;
    }
  }
  if (added) {
    write(TRACKER_KEY, tracker);
    listsSaved();
  }
  return tracker;
}

export function saveTracker(tracker) {
  write(TRACKER_KEY, tracker);
  listsSaved();
}

// Saved programmes: { programmeId: { stage, changed, note, added } }. Separate
// from the startup tracker, so neither can overwrite the other.
export function loadApplications() {
  const stored = read(APPLICATIONS_KEY, {});
  const applications = {};
  for (const [id, entry] of Object.entries(stored && typeof stored === 'object' ? stored : {})) {
    applications[id] = cleanApplication(entry);
  }
  return applications;
}

export function saveApplications(applications) {
  write(APPLICATIONS_KEY, applications);
  listsSaved();
}

// The Outreach coach (app-outreach.js): { drafts: { "<kind>:<id>": answers } }.
export function loadOutreach() {
  const stored = read(OUTREACH_KEY, {});
  const value = stored && typeof stored === 'object' ? stored : {};
  return { ...value, drafts: value.drafts && typeof value.drafts === 'object' ? value.drafts : {} };
}

export function saveOutreach(outreach) {
  write(OUTREACH_KEY, outreach);
}
