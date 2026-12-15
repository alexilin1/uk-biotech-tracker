// data/found-postings.json: the public copy of the found postings, written by
// each daily run and committed. The site reads it when the backend is down,
// and scripts/build-changes.mjs reads it for What's new, the RSS feed and the
// weekly digest. The same safe columns as the public_live_postings view, plus
// postings that expired in the last 60 days (marked expired, hidden by default).

const ATTRIBUTION = {
  reed: { text: 'Found via Reed', url: 'https://www.reed.co.uk/' },
  adzuna: { text: 'Jobs by Adzuna', url: 'https://www.adzuna.co.uk/' },
};

export function publicPosting(row, today) {
  const expired = row.status === 'expired' || (row.closes_date && row.closes_date < today);
  return {
    id: row.id,
    source: row.source,
    employer: row.employer,
    companySlug: row.company_slug || '',
    title: row.title,
    type: row.type || 'Other',
    function: row.function || 'Other',
    locations: row.locations || [],
    startDate: row.start_date || '',
    duration: row.duration || '',
    opensDate: row.opens_date || '',
    closesDate: row.closes_date || '',
    pay: row.pay || '',
    eligibilitySummary: row.eligibility_summary || '',
    applyUrl: row.apply_url || row.source_url || '',
    sourceUrl: row.source_url || '',
    programmeId: row.programme_id || '',
    employerConfirmed: Boolean(row.employer_confirmed),
    publishedAt: String(row.published_at || row.first_seen || '').slice(0, 10),
    lastChecked: String(row.last_checked || row.last_seen || '').slice(0, 10),
    status: expired ? 'expired' : 'live',
    expiredAt: expired ? String(row.expired_at || row.closes_date || '').slice(0, 10) : '',
    ...(ATTRIBUTION[row.source] ? { attribution: ATTRIBUTION[row.source] } : {}),
  };
}

export function snapshot(rows, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const since = new Date(now - 60 * 86400000).toISOString().slice(0, 10);
  const shown = rows.filter(row => ['auto_published', 'approved'].includes(row.status) || (row.status === 'expired' && row.published_at && String(row.expired_at || '').slice(0, 10) >= since));
  return {
    generated: now.toISOString(),
    postings: shown.map(row => publicPosting(row, today)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.employer.localeCompare(b.employer)),
  };
}
