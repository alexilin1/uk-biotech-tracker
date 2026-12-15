# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: life science students** (UCL students first, then UK life science students in general) looking for early internships, placements and lab or data experience. Their job: find small UK biotech startups, and structured programmes at established companies, that could take them; judge which are worth contacting; write a good cold email; and keep their outreach going until they get an answer.

**Secondary:**
- **Investors**, spotting early-stage UK biotech companies sooner (the investor index and the "Recently funded" list serve them).
- **Founders**, who claim their company page with a work email, correct its data and say whether they're open to interns.
- **The admin**, who reviews claims, corrections, outcome reports, suggested events and the placement agents' finds (`#/admin`).

## Product Purpose

A website mapping early-stage UK biotech startups, so students can find early internships and investors can spot companies sooner. Live at https://uk-biotech-tracker.vercel.app.

Success means a student goes from "I don't know who to contact" to sending well-written, specific emails to companies that fit them, following up on time, and getting replies, calls and placements, with outcome reports feeding back into the estimates.

## Positioning

Three things a job board or a Crunchbase-style database could not honestly copy:

1. **Sourced, honest data.** Every company links to its public sources (funding announcements, university and incubator pages, UKRI Gateway to Research, Companies House). Estimates are a rough published model with a likely range and a "Why" breakdown, labelled as estimates, never as facts about a company and never as investment advice.
2. **Startups before they reach job boards.** It finds tiny early-stage UK startups, most of which have never posted a role, and shows signals (recent funding, hiring news, spinout origin) that suggest they might take someone.
3. **Outreach coaching, not just discovery.** The Outreach coach, follow-up schedule, My list tracker and cold email guide turn a list of companies into emails sent, followed up and tracked.

## Operating Context

- Students browse, filter and search the list (370 companies at the time of writing), read company pages, take the 30-second "For you" quiz, and write emails that open in Gmail, Outlook or their email app. Nothing is sent from the site.
- They come back to My list to see follow-ups due, add reminders to their calendar (`.ics`), and log replies and outcomes.
- Used on laptops and phones; tests run at 1440px and 390px, in light and dark.
- Data is refreshed by scripts and agents (`scripts/`, `agents/`), with a daily update and a "What's new" page built from commits; followed by RSS or a weekly email.
- An account is optional. Without one, everything stays in the browser; signed in, the list, tracker and saved programmes sync.

## Capabilities and Constraints

- Static site with no build step and no installed dependencies, plus plain Node functions in `/api` on Vercel (Hobby plan: at most 12 functions). Optional Supabase backend.
- Sections: Companies (home and list), company pages, Write my email, the cold email guide, My list, For you, What's new, Events, Internships & placements (with a timeline and a guide), Investors, Fields, Method, For founders, Outcome reports, Admin.
- Filters, sorts and views live in the URL so they can be shared.
- Hard rules on privacy and honesty: email addresses are never listed or guessed; only one person per company at a time; outcome reports are stored under a salted hash and shown only as aggregates above minimum group sizes; nothing is a probability unless the model supports it ("For you" scores are a ranking aid).
- Founder claims are verified automatically only when the email domain matches the company's confirmed website domain; everything else goes to a manual check.
- Performance budget in practice: mobile Lighthouse 90+ performance and 100 accessibility, best practices and SEO on every page, CLS 0, worst INP around 176 ms at 4× CPU slowdown (see `design/principles.md`).

## Brand Commitments

- Name: **UK Biotech Tracker**.
- Voice: plain British English, short sentences, sentence case, concrete and calm. It says what is known, what is estimated and where it came from. It never overclaims, never guesses, and tells students the honest version (for example, pay and the National Minimum Wage; when to stop following up).
- An incumbent visual identity exists in the code and in `design/` (style tile, principles, illustrations). It is not recorded here; run `/impeccable document` to capture it in DESIGN.md.

## Evidence on Hand

- Real data: 370 companies in `data.js` with sources; programmes in `programmes.js`; events in `data/events.json`; research and coverage notes in `research/`.
- Citations for the cold email guide (Gong Labs, Reply.io, Hunter, Belkins, Simplify, Dorm Room Fund, GOV.UK), paraphrased.
- Outcome reports exist as a feature, but company summaries need 3 approved reports and site-wide figures need 30. Do not show or invent reply rates, testimonials, user counts or success stories beyond what this real data supports.

## Product Principles

1. **Show the source, label the estimate.** Every fact can be traced; every estimate says it is one, with its range and reasons.
2. **Students first.** When needs conflict, choose what helps a student find, judge and contact a company; investors and founders benefit from the same honesty.
3. **From discovery to action.** A page that helps someone find a company should also help them do the next thing: write, follow up, track, report back.
4. **Privacy by default.** Never expose or guess contact details; aggregate outcomes only above safe group sizes; keep data in the browser unless the user signs in.
5. **Light and fast everywhere.** No build step, no heavy dependencies; every page stays quick on a phone.

## Accessibility & Inclusion

- Target: **WCAG 2.2 AA**, while keeping Lighthouse accessibility at 100 on every page.
- Everything works by keyboard; reduced motion makes changes instant while keeping feedback (ticks and messages).
- Light and dark modes, following the device until the user chooses.
