# Daily data update: instructions for the scheduled agent

A scheduled Claude session runs this once a day in a fresh copy of the repository.
It keeps three things current: **placements** (`programmes.js`), **events**
(`data/events.json`) and **companies** (`data.js`). It changes data only, never
the site's code, design or tests.

Read `README.md` sections "Add or update a programme", "Refreshing for a new
cycle" and "Check the data", and the comment at the top of `data.js` and
`programmes.js`, before editing. They are the rules; this file is the daily
routine.

## Ground rules (never break these)

- **Never invent anything.** No company, person, round, amount, date, URL, price
  or eligibility that you didn't read on a public page today. If a fact isn't
  published, leave the field empty (`''`) or `not stated`, as the file comments say.
- **Official source first.** A placement is confirmed on the employer's own site;
  an event on the organiser's own page; a funding round on the company's own news,
  an investor's announcement, or a reputable outlet that names the round. Job
  boards, aggregators and search snippets are for finding leads only.
- **Every change gets a source** in the record (`sourceUrl`, `moreSources`, or the
  matching `...Source` field) and today's `lastVerified`.
- **Don't change a published `slug` or programme `id`** (people's lists and links
  use them). A new cycle of a programme gets a new record id, as the README says.
- **Scope:** UK early-stage biotech (founded 2018 or later, pre-seed to Series A,
  or grant-funded, still active); placements and internships at UK life-science
  employers; UK life-science events in the next six months.
- No personal data beyond what the company or organiser publishes about its own
  leaders. No email addresses of individuals.
- If you are unsure, leave the record as it is and write the question in the log.

## The routine (in this order)

Work in batches so one run stays reasonable (aim for about an hour of work).
"Oldest" means the smallest `lastVerified`; ties broken by file order.

### 1. Events (`data/events.json`)

1. Re-check the **6 oldest** events on their `sourceUrl`: date, time, venue,
   cost, registration link. Fix what changed; if the organiser cancelled it,
   remove it and say so in the log. Set `lastVerified`.
2. Remove events that ended more than 30 days ago.
3. Look for **new** events in the window (today to six months ahead). Use the
   searches and organiser pages in `research/events/coverage.md` (BIA, One
   Nucleus, Bionow, OBN, MedCity, university careers services, Pint of Science,
   science festivals, Wellcome Connecting Science, Royal Society of Biology and
   similar). Add up to **5** per run that pass the rules in that file, including
   `studentFriendly` with a quoted or paraphrased `studentFriendlyWhy`.
4. Update `generated` and `window` (`from` today, `to` six months on).
5. Add what you read and what you left out (with the reason) to
   `research/events/coverage.md`.

### 2. Placements (`programmes.js`)

1. Re-check the **8 oldest** programmes on their `sourceUrl` / `applyUrl`, then
   the employer's `careersHubUrl` for a newer cycle. Follow the README:
   - new cycle advertised: new record (new `id`, `cycle`, confirmed dates);
   - not yet advertised: `dateStatus: 'expected'` with an `expectedWindow` and
     a `basis`, never copied dates marked as confirmed;
   - advert gone: add `sourceRemoved: 'YYYY-MM-DD'`, don't delete the record;
   - programme discontinued: remove it and note it in
     `research/programmes/coverage_log.md`.
2. Look for **new** programmes at UK life-science employers (summer internships,
   placement years, spring weeks, insight days). Find leads on Bright Network,
   TargetJobs, RateMyPlacement, Gradcracker and the employers already in
   `CAREERS_HUBS`; add up to **4** per run, each confirmed on the employer's own
   site, with a `CAREERS_HUBS` entry for any new employer.
3. Run `node scripts/export-programmes.mjs` and add what you checked to
   `research/programmes/coverage_log.md`.

### 3. Companies (`data.js`)

1. Re-check the **15 oldest** companies: open `sourceUrl`, the website if any,
   and search the news for the company name since its `roundDate`. Update
   `latestRound`, `roundDate`, `investors`, `totalRaised`, `stage`,
   `hiringSignal`, `teamSize` or `leaders` only from a source, adding that
   source to `moreSources`. Set `lastVerified`.
   - Raised past Series A, acquired, or dissolved/in administration: don't delete.
     Set a `statusNote` that says what happened, with the source, and list it in
     the log for a human to decide.
2. Look for **new** UK early-stage biotech companies: funding announcements from
   the last 14 days (UKTN, Endpoints, Fierce Biotech, BusinessCloud, Sifted,
   investor news pages, university spinout news, Innovate UK and UKRI awards).
   Add up to **5** per run that fit the scope, with every required field from the
   `data.js` header, `dateAdded` and `lastVerified` today. Check it isn't already
   in the file (by name, slug and website domain). Add `website`, `linkedin` or
   `careersUrl` only under the two-signal rule in the `data.js` header.
3. Run `node scripts/tag-skills.mjs` after adding or editing companies.

### 4. Check, test, commit, push

1. `node scripts/check-data.mjs --report /tmp/daily-check.md` (this includes the
   link check). Fix every "Problems to fix" item your changes caused. Problems
   that were already there: fix them if it's quick and sourced, otherwise list
   them in the log.
2. `NODE_PATH=$(npm root -g) npm test` (the browser tests use the
   preinstalled Playwright). Everything must pass. A test that fails because of your data
   change means the data is wrong: fix the data, never the test.
3. Write today's log (below), then commit with a message like
   `Daily update 2026-12-15: 3 events, 2 placements, 4 companies` and a body that
   lists each change. Push to `main`.
   - If checks or tests still fail and you can't fix them, don't push to `main`:
     push to a branch `daily-update/YYYY-MM-DD` and say so in the log on that
     branch.
   - If nothing changed except `lastVerified` dates, still commit and push: the
     dates are the record that the check happened.
4. The "What's new" workflow rebuilds `data/changes.json` and `feed.xml` on its
   own after the push; don't edit those files.

## The log

Append a section to `research/daily-updates.md`, newest first:

```
## 2026-12-15

Re-checked: 6 events, 8 placements, 15 companies.
Added: (each with its name and source)
Changed: (record, field, old → new, source)
Removed: (record, why)
Needs a human: (anything you weren't sure about)
Checks: check-data (problems / worth a look counts), npm test passed.
```

Keep it short and factual. Never put credentials, tokens or personal contact
details in it.
