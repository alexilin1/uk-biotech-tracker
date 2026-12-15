// Agent 5: "Seen it on LinkedIn?" submissions.
//
// People send a link, the employer, the role title and (if they know it) the
// closing date, through the site's normal form pipeline (captcha, rate limit):
// a discovered_postings row with source 'submission' and status 'new'.
//
// THE AGENT NEVER OPENS THE SUBMITTED LINK. It looks for the same role on the
// employer's own board or careers page instead:
//   found     -> the employer's copy is checked like any other posting
//               (queued, or auto-published if it meets the rules), and the
//               submission is marked as a duplicate of it;
//   not found -> the submission goes to the admin queue, marked "only seen on
//               LinkedIn". The site shows only the employer and the role with
//               a "see the original post" link, never copied text.

export async function processSubmissions({ rows, verifier, now = new Date().toISOString(), log = () => {} }) {
  const results = [];
  const pending = rows.filter(row => row.source === 'submission' && row.status === 'new');
  let found = 0;
  for (const submission of pending) {
    const probe = { title: submission.title, employer: submission.employer, companySlug: submission.company_slug || '' };
    const copy = verifier.employerCopy(probe);
    const job = copy.board || copy.page;
    if (job) {
      found += 1;
      const candidate = {
        source: copy.board ? job.source : 'careers_page',
        sourceJobId: copy.board ? job.sourceJobId : `${copy.employer.slug}:submitted-${submission.id}`,
        employer: copy.employer.name, companySlug: copy.employer.slug,
        title: job.title, locations: job.locations || [], text: '',
        applyUrl: job.applyUrl, sourceUrl: job.sourceUrl, employerConfirmed: true,
        closesDate: '', needsPage: true,
      };
      const outcome = await verifier.process(candidate, rows);
      if (outcome.row) results.push(outcome);
      results.push({
        action: 'update', note: 'submission found on the employer site',
        row: {
          id: submission.id, status: 'duplicate', employer_confirmed: true, last_checked: now,
          company_slug: copy.employer.slug,
          review_note: `Found on ${copy.employer.name}'s own ${copy.board ? 'job board' : 'careers page'}: ${job.sourceUrl || job.applyUrl}`.slice(0, 300),
          confidence_reasons: ["found on the employer's own site; that copy is the one checked and shown"],
        },
        before: submission,
      });
    } else {
      results.push({
        action: 'update', note: 'only seen on LinkedIn',
        row: {
          id: submission.id, status: 'queued', employer_confirmed: false, last_checked: now,
          company_slug: copy.employer?.slug || submission.company_slug || null,
          confidence: 0,
          confidence_reasons: ['only seen on LinkedIn', `not found on ${copy.employer ? `${copy.employer.name}'s job board or careers page` : 'the site of an employer we list'}`],
        },
        before: submission,
      });
    }
  }
  log(`  submissions: ${pending.length} new, ${found} found on the employer's own site`);
  return { results, counts: { submissions: pending.length, foundOnEmployerSite: found } };
}
