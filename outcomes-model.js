// Outcome reports: what happened when a student wrote to a company. Pure
// functions shared by the site, /api and scripts/calibrate.mjs.
//
// A report says how it went (no reply after 2+ weeks, "not now", a call or
// interview, or an internship/project), the month, how contact was made and the
// student's year group. Reports are anonymous; a company's summary is public
// only once it has 3 approved reports, and the Method page compares predicted
// with reported only once there are 30.

export const OUTCOMES = [
  { key: 'no_reply', label: 'No reply after 2+ weeks', short: 'No reply' },
  { key: 'not_now', label: 'Replied: not now', short: 'Not now' },
  { key: 'call', label: 'Replied: call or interview', short: 'Call or interview' },
  { key: 'internship', label: 'Got an internship or project', short: 'Internship or project' },
];
export const OUTCOME_LABELS = Object.fromEntries(OUTCOMES.map(item => [item.key, item.label]));

export const CONTACT_METHODS = [
  { key: 'email', label: 'Email' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'event', label: 'At an event' },
  { key: 'careers_page', label: 'Careers page' },
];

export const YEAR_BUCKETS = [
  { key: 'first', label: 'First year' },
  { key: 'second', label: 'Second year' },
  { key: 'final', label: 'Final year' },
  { key: 'masters', label: 'Master’s' },
  { key: 'phd', label: 'PhD' },
  { key: 'graduate', label: 'Graduated' },
];

export const SUMMARY_MIN_REPORTS = 3;
export const CALIBRATION_MIN_REPORTS = 30;
// The Outreach coach's opt-in totals (situation, length, follow-ups) appear from this many reports.
export const OUTREACH_RESULTS_MIN = 30;
// "Emailed" for this long with no change: nudge to report what happened.
export const REPORT_NUDGE_DAYS = 14;
// Reports may cover the last two years, up to this month.
export const REPORT_MONTHS_BACK = 24;

// A reply that led somewhere: what "internship chance" tries to predict.
export const isSuccess = outcome => outcome === 'call' || outcome === 'internship';

// Months a report may name, newest first: ["2026-12", "2026-11", …].
export function reportMonths(now = new Date(), back = REPORT_MONTHS_BACK) {
  const months = [];
  for (let i = 0; i < back; i += 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(date.toISOString().slice(0, 7));
  }
  return months;
}

export const monthLabel = month => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// The tracker: anything past "Not contacted" can be reported; "Emailed" for 14+ days earns a nudge.
export const canReport = entry => Boolean(entry && entry.status && entry.status !== 'none');

export function needsReportNudge(entry, now = new Date()) {
  if (entry?.status !== 'emailed' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.changed || '')) return false;
  const changed = new Date(`${entry.changed}T00:00:00`);
  return (now - changed) / 86400000 >= REPORT_NUDGE_DAYS;
}

// A public summary row (public_outcome_summary) as share-of-reports figures.
export function summaryParts(summary) {
  if (!summary || summary.reports < SUMMARY_MIN_REPORTS) return null;
  return OUTCOMES.map(item => ({
    ...item,
    count: summary[item.key] || 0,
    share: Math.round(((summary[item.key] || 0) / summary.reports) * 100),
  }));
}

/* ---------- Predicted vs reported ---------- */

export const BANDS = [
  { key: '5-19', label: '5–19%', min: 0, max: 19 },
  { key: '20-34', label: '20–34%', min: 20, max: 34 },
  { key: '35-49', label: '35–49%', min: 35, max: 49 },
  { key: '50-65', label: '50–65%', min: 50, max: 100 },
];

// reports: [{ company_slug, outcome }]; chanceOf(slug) -> the predicted internship chance or null.
// Returns null below 30 reports; otherwise counts by band. Bands with fewer than
// 3 reports are kept without figures, so the table always has the same rows.
export function calibrationBands(reports, chanceOf, min = CALIBRATION_MIN_REPORTS) {
  const usable = reports.map(report => ({ ...report, chance: chanceOf(report.company_slug) })).filter(report => report.chance != null);
  if (usable.length < min) return null;
  const bands = BANDS.map(band => {
    const inBand = usable.filter(report => report.chance >= band.min && report.chance <= band.max);
    const successes = inBand.filter(report => isSuccess(report.outcome)).length;
    const replies = inBand.filter(report => report.outcome !== 'no_reply').length;
    // A band with 1–2 reports could point at one company: show no figures for it.
    if (inBand.length < SUMMARY_MIN_REPORTS) return { band: band.label, reports: inBand.length ? `fewer than ${SUMMARY_MIN_REPORTS}` : 0, predicted: null, reported: null, replied: null };
    return {
      band: band.label,
      reports: inBand.length,
      predicted: inBand.length ? Math.round(inBand.reduce((sum, report) => sum + report.chance, 0) / inBand.length) : null,
      reported: inBand.length ? Math.round((successes / inBand.length) * 100) : null,
      replied: inBand.length ? Math.round((replies / inBand.length) * 100) : null,
    };
  });
  return { total: usable.length, bands };
}
