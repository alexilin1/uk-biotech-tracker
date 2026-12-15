// Placements the agents found (agents/, README "The placement agents"),
// layered over programmes.js the same way founders' openings are layered over
// data.js. Two inputs, same shape after normalising:
//   - data/found-postings.json, committed by each daily run (works when the
//     backend is down or not set up);
//   - /api/live's `postings` (public_live_postings), fresher when it answers.
// A posting attached to a programme we list (programmeId) updates that
// programme's dates and link; any other becomes a programme-shaped entry
// with id "found-<id>". Expired ones drop out. Pure functions plus one that
// changes the shared PROGRAMMES array in place, reversibly.

const TYPES = ['Summer internship', 'Year in industry', 'Spring week', 'Insight day', 'Other'];
const NEW_DAYS = 14;

const ATTRIBUTION = {
  reed: { text: 'Found via Reed', url: 'https://www.reed.co.uk/' },
  adzuna: { text: 'Jobs by Adzuna', url: 'https://www.adzuna.co.uk/' },
};

const day = value => String(value || '').slice(0, 10);

// A public_live_postings row (snake_case) in the snapshot's shape.
export function fromApi(row) {
  return {
    id: row.id, source: row.source, employer: row.employer, companySlug: row.company_slug || '', title: row.title,
    type: row.type || 'Other', function: row.function || 'Other', locations: row.locations || [],
    startDate: row.start_date || '', duration: row.duration || '', opensDate: row.opens_date || '', closesDate: row.closes_date || '',
    pay: row.pay || '', eligibilitySummary: row.eligibility_summary || '', applyUrl: row.apply_url || row.source_url || '',
    sourceUrl: row.source_url || '', programmeId: row.programme_id || '', employerConfirmed: Boolean(row.employer_confirmed),
    publishedAt: day(row.published_at || row.first_seen), lastChecked: day(row.last_checked || row.first_seen), status: 'live',
    ...(ATTRIBUTION[row.source] ? { attribution: ATTRIBUTION[row.source] } : {}),
  };
}

export const isLive = (posting, today) => posting.status !== 'expired' && !(posting.closesDate && posting.closesDate < today);

export function isNewPosting(posting, today) {
  if (!posting.publishedAt) return false;
  return (Date.parse(today) - Date.parse(posting.publishedAt)) / 86400000 <= NEW_DAYS;
}

const slugify = text => String(text).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'employer';

// What the page needs to say about a found posting.
export function foundInfo(posting, today) {
  return {
    source: posting.source,
    checked: posting.lastChecked || posting.publishedAt || '',
    publishedAt: posting.publishedAt || '',
    isNew: isNewPosting(posting, today),
    attribution: posting.attribution || ATTRIBUTION[posting.source] || null,
    applyUrl: posting.applyUrl || posting.sourceUrl || '',
    closesDate: posting.closesDate || '',
    opensDate: posting.opensDate || '',
  };
}

// A found posting as a programme record (programmes.js fields). Only what the
// advert stated; everything else empty, as programmes.js asks.
export function toProgramme(posting, programmes, today) {
  const sibling = programmes.find(programme => programme.companySlug === posting.companySlug && !programme.found);
  const confirmed = Boolean(posting.closesDate || posting.opensDate);
  return {
    id: `found-${posting.id}`,
    company: posting.employer,
    companySlug: posting.companySlug || slugify(posting.employer),
    companySector: sibling?.companySector || '',
    programmeName: posting.title,
    type: TYPES.includes(posting.type) ? posting.type : 'Other',
    function: posting.function || 'Other',
    duration: posting.duration || '',
    startDate: posting.startDate || '',
    locations: posting.locations || [],
    cycle: '',
    opensDate: posting.opensDate || '',
    closesDate: posting.closesDate || '',
    dateStatus: confirmed ? 'confirmed' : 'unknown',
    expectedWindow: null,
    closesEarly: '',
    applicationState: '',
    eligibility: { summary: posting.eligibilitySummary || '', yearGroups: [], subjects: '', placementDegree: 'not stated' },
    rightToWork: 'Not stated',
    internationalEligible: 'not stated',
    pay: posting.pay || '',
    places: '',
    applicationSteps: [],
    applyUrl: posting.applyUrl || posting.sourceUrl || '',
    sourceUrl: posting.sourceUrl || posting.applyUrl || '',
    moreSources: [],
    careersHubUrl: sibling?.careersHubUrl || '',
    careersHubSource: sibling?.careersHubSource || '',
    skills: [],
    lastVerified: posting.lastChecked || posting.publishedAt || today,
    notes: '',
    found: foundInfo(posting, today),
  };
}

// The fields a newer advert may change on a listed programme.
const OVERLAY = ['opensDate', 'closesDate', 'dateStatus', 'applyUrl', 'applicationState', 'sourceRemoved', 'found'];
const originals = new WeakMap();

// Layer `postings` onto `programmes` (changed in place). Safe to call again
// with newer postings: earlier layers are undone first. Returns what changed.
export function layerFoundPostings(programmes, postings, today) {
  for (let i = programmes.length - 1; i >= 0; i -= 1) if (programmes[i].id.startsWith('found-')) programmes.splice(i, 1);
  for (const programme of programmes) {
    const saved = originals.get(programme);
    if (saved) { for (const key of OVERLAY) { if (key in saved) programme[key] = saved[key]; else delete programme[key]; } originals.delete(programme); }
  }
  const byId = new Map(programmes.map(programme => [programme.id, programme]));
  const added = [];
  const updated = [];
  const seen = new Set();
  for (const posting of postings || []) {
    if (!posting?.id || seen.has(posting.id) || !isLive(posting, today)) continue;
    seen.add(posting.id);
    const listed = posting.programmeId && byId.get(posting.programmeId);
    if (listed) {
      // A new advert for a programme we list: its dates and link win when the
      // listed record has no confirmed dates, or older ones.
      const newer = listed.dateStatus !== 'confirmed' || !listed.closesDate || (posting.closesDate && posting.closesDate > listed.closesDate) || listed.sourceRemoved;
      if (!newer || listed.found) continue;
      originals.set(listed, Object.fromEntries(OVERLAY.filter(key => key in listed).map(key => [key, listed[key]])));
      if (posting.closesDate || posting.opensDate) {
        listed.opensDate = posting.opensDate || '';
        listed.closesDate = posting.closesDate || '';
        listed.dateStatus = 'confirmed';
      }
      if (posting.applyUrl) listed.applyUrl = posting.applyUrl;
      listed.applicationState = '';
      delete listed.sourceRemoved;
      listed.found = foundInfo(posting, today);
      updated.push(listed.id);
      continue;
    }
    const programme = toProgramme(posting, programmes, today);
    programmes.push(programme);
    added.push(programme.id);
  }
  return { added, updated };
}
