# The 20 principles: where each one lives

The redesign ("lab notebook") applies all 20 principles from *20 Principles of
UX & Animation*. None is skipped. Eight are **adapted**, each with the reason
below the row.

Evidence:

- **Frame strips** in [`principles/`](principles/). Animations are slowed to
  1/10 speed and the time under each frame is the real animation time.
  Rebuild them with `node scripts/record-motion.mjs`.
- **Before/after screenshots** in [`before-after/`](before-after/), covering
  every page at 1440 and 390 px, light and dark.
- **Tests** that fail if the behaviour breaks.

All motion lives in [`motion.js`](../motion.js), plus the tokens in
`styles.css` `:root`. It uses only CSS and the Web Animations API, and only
`transform` and `opacity` move.

With `prefers-reduced-motion`, every duration drops to 0.01 ms, so changes
are instant, but ticks, toasts and messages still appear (tests/e2e-motion.mjs
`reduced`).

## Animation principles

| # | Principle | Where (file → page) | Evidence |
|---|---|---|---|
| 1 | **Squash & stretch** | Stars, toggles, chips and primary buttons scale to 0.96 while pressed and settle back. A newly set star squashes (`star-squash`). `styles.css` (press rules, `@keyframes star-squash`), `motion.js celebrateStar` → list, company page, placements, quiz | [01-squash](principles/01-squash.png); e2e-motion "starring squashes the star" |
| 2 | **Anticipation** | The send icon pulls back on hover, then shoots forward on press: "Open in Gmail", "Outlook" and "Mark as sent" (`[data-send]`). The Ctrl K palette and menus scale up from 0.98 (`menu-in`). `styles.css`, `app-outreach.js` → company page email builder, header | [02-anticipation](principles/02-anticipation.png), [02-anticipation-palette](principles/02-anticipation-palette.png) |
| 3 | **Staging** · *adapted* | On load the gel runs first, then the headline, pitch and search settle in (`gel.js revealHero`). The For you quiz shows one question at a time (`app-for-you.js`). Pressing a row dims the rest while the company opens (`motion.js dimOthers`, `app.js`). → home, For you, list | [03-staging](principles/03-staging.png), [03-staging-quiz](principles/03-staging-quiz.png); e2e quiz checks |
| 4 | **Pose to pose** · *adapted* | When filters change, the gel FLIPs its lanes into their new order and the bands that no longer match fade (`gel.js updateGel` → `motion.js flip`). Active filter tags FLIP too (`app.js`). The specimen label and name morph between the list and the company page (View Transitions, `app.js morphTargets`). → home, company page | [04-pose-to-pose](principles/04-pose-to-pose.png) |
| 5 | **Follow through** | Each toast stops first, and its tick settles 120 ms later with a small overshoot (`motion.js toast`). Menus and the palette overshoot slightly and settle (`--ease-settle`). → everywhere | [05-follow-through](principles/05-follow-through.png) |
| 6 | **Slow in & slow out** | The tokens are `--ease-out` (entering), `--ease-in` (leaving), `--ease-in-out` (moving) and `--ease-settle`, mirrored in `motion.js EASE`. Only progress bars are linear. `styles.css :root` → everywhere | Tokens in `styles.css`; every strip above |
| 7 | **Arcs** | Starring a company or saving a placement sends a small signal-orange dot along a curve into "My list", and the count ticks up (`motion.js flyTo`, `app.js`, `app-programmes.js`). → list, company page, placements | [07-arcs](principles/07-arcs.png); e2e-motion "a star flies to My list … and lands" |
| 8 | **Secondary action** | Copy, Save, Add to calendar (.ics) and the exports draw a tick and give one short ring pulse, with no confetti (`motion.js tick`, `tick-draw`, `tick-ring`). → company page, placements, events, My list | [08-secondary-action](principles/08-secondary-action.png) |
| 9 | **Timing** | `--dur-1..4` = 100 / 150 / 200 / 250 ms. Tooltips take 150, menus 200 and page entrances 200. Nothing in normal UI goes over 300 ms. The one exception is the hero gel run (900 ms, first visit only). `styles.css :root`, `motion.js DURATION` | Tokens; strips show the times |
| 10 | **Exaggeration** | Invalid input shakes once, with a message saying why: sign-in code, founder claim, quiz with no answers, outcome report, email builder, event and suggestion forms (`motion.js shake`, `[data-error-flash]`). The biggest moment on the site is a tracker item moved to **Offer**: burst, tick and message (`motion.js celebrate`, `app.js celebrateStatus`, `app-programmes.js`). | [10-exaggeration-shake](principles/10-exaggeration-shake.png), [10-exaggeration-offer](principles/10-exaggeration-offer.png); e2e-motion `feedback` |
| 11 | **Solid drawing (3D)** · *adapted* | The specimen tile and monogram on the company page tilt in perspective (700 px, at most 4°) toward a fine pointer (`motion.js setupTilt`, `views-company.js [data-tilt]`). | [11-tilt](principles/11-tilt.png) |
| 12 | **Appeal** · *adapted* | Real progress replaces "Downloading…" text. Exports and .ics fill a bar, then tick (`motion.js progress/finished`). Submissions show their steps: robot check, then sending (`forms.js`). Sync reads "N of M changes sent" (`sync.js`). The 404, error and empty states use the empty-gel drawing (`icons.js EMPTY_GEL`). There is one icon set (Lucide, `icons.js`). | [12-appeal-progress](principles/12-appeal-progress.png), [12-appeal-states](principles/12-appeal-states.png); e2e-motion "the export downloads, ticks and says so" |

**Why the adapted ones changed:**

- **3.** The headline is never hidden: it starts at 0.35 opacity, not 0.
  Lighthouse counts an invisible headline as unpainted, so animating from 0
  would delay LCP. Mobile LCP is 1.1 s.
- **4.** The 370-row table itself never moves on a filter change. The brief's
  global rule says so, and so does frequency (20). The table gets one quick
  crossfade; the gel and the filter tags carry the pose-to-pose motion.
- **11.** Desktop pointer only. There is no tilt on touch (nothing to follow)
  or with reduced motion.
- **12.** A CSV or .ics file is built in under 50 ms, so there are no real
  steps to show. The bar runs to full, then ticks: honest about being
  finished, not a fake wait. Real, stepped progress is used where it exists:
  form submissions and sync.

## UX laws

| # | Law | Where (file → page) | Evidence |
|---|---|---|---|
| 13 | **Fitts's law** | On phones, a fixed bottom action bar carries Shortlist and Write email (company page) or Save and Apply (placement page), within thumb reach (`views-company.js`, `views-programmes.js .action-bar`). Search is in the header, one tap away, and one key away with `/` or Ctrl K. | [13-fitts-company-390](principles/13-fitts-company-390.png); [14-hit-areas](principles/14-hit-areas.png) shows the bar |
| 14 | **Bigger hit areas** · *adapted* | Every control answers a tap of at least 44 × 44 px. Icon buttons use `::after` overlays. Standalone text links pad to 44 px with a matching negative margin, so the text doesn't move. Whole table rows open the company (`.company-open::after`). `styles.css` "Hit areas (Fitts)" | [14-hit-areas](principles/14-hit-areas.png); e2e-motion `hitAreas` scans 10 pages at 1440 and 390 |
| 15 | **Hick's law** | The top nav has 5 items (Companies, Placements, Events, For you, My list); the rest is under More and in the footer. The list shows 4 quick filters, with the rest under "More filters". The email builder lists the recommended situation first, labelled "Recommended". `index.html`, `nav.js`, `app-outreach.js` | [15-hick-nav](principles/15-hick-nav.png) (9 nav items before, 5 after) |
| 16 | **Miller's law** · *adapted* | Companies House numbers appear in mono groups ("CH 1637 3482"). Money is written £1.5M and dates "Oct 2026" everywhere (`format.js`, `forgiving.js formatMoney`). The list is grouped (Funded in 2026, …), placements by month and the tracker by status. | `before-after/after/home-1440-light.jpg`, `company-1440-light.jpg` |
| 17 | **Doherty threshold** · *adapted* | Stars and tracker changes apply instantly and sync in the background (offline queue). Outcome reports and founder claims are optimistic and roll back with a message on failure (`app-outcomes.js`, `app-founder.js`). Pointing at or focusing a company or placement link warms the live data (`app.js setupPrefetch`; `backend.js` shares the in-flight request). Loading states appear only after 400 ms. Every list redraw draws the first screen at once and the rest in short tasks. | e2e-backend-flows: report rollback (forced 503) and claim rollback. Worst interaction measured with Event Timing at 4× CPU slowdown: **176 ms** (gel lane tap; it was 424 ms before the progressive redraw). |
| 18 | **Postel's law** · *adapted* | Search tolerates typos (one edit), accents, "&"/"and", word order and aliases ("cambs", "kings", "ucl spinout", "gene therapy"). Forms accept "15 jan", "1.5m", links without https://, "Name <address>", and codes with spaces or dashes, then show the cleaned value back (`forgiving.js`, `[data-clean]`). | [18-postel](principles/18-postel.png); `tests/forgiving.test.mjs`; e2e-backend-flows event tests ("15 jan" → ISO) |
| 19 | **Jakob's law** | Familiar patterns throughout: the logo top-left goes home; search is at the top; My list is top-right; Ctrl K / ⌘K opens the palette; column headers sort, with the usual arrows; Escape closes the menu, palette, dialogs and tooltips; links are underlined. | [15-hick-nav](principles/15-hick-nav.png); e2e-motion `"/" jumps to the search`, `Escape clears the search` |
| 20 | **Frequency of use** | Frequent actions barely move: typing (no row animation), sorting and filtering (a crossfade), Ctrl K and tabs. Rare moments get more, once: the first email sent, the first reply, an offer, and a founder opening to interns (`motion.js firstTime` + `celebrate`). | e2e-motion "typing doesn't animate the rows"; [10-exaggeration-offer](principles/10-exaggeration-offer.png) |

**Why the adapted ones changed:**

- **14.** Two documented exceptions, both still at or above the WCAG 2.2 AA
  minimum of 24 px:
  - On a phone, the gel's 8 lanes are 32 px wide (44 px tall). Every field is
    also a 44 px chip under More filters.
  - The Fields page's name lists use 24 px rows, so 370 names stay scannable.
- **16.** The site has no phone numbers to group. "No more than ~7 groups"
  holds for the filters and nav. The list's groups follow the data: funding
  years, sorted, with a count on each.
- **17.** Stars and tracker statuses are stored on the device first, so they
  never fail and never need a rollback; sync retries in the background.
  Prefetch warms the shared live data (openings, claims). Per-company outcome
  reports are not prefetched, to avoid a request for every hover.
- **18.** Two fields keep the native date picker: the email builder's "Sent
  on" and a placement's "Open until". A picker is clearer there, and those
  dates are picked rather than typed.

## Quality bar (measured on 13 Dec 2026)

- **Lighthouse (mobile)**: 90+ in all four categories on all 14 pages
  measured; CLS 0.000 everywhere. The home page, with 370 rows, is the
  lowest at Performance 90–93.
- **INP**: worst measured interaction 176 ms at 4× CPU slowdown.
- **axe-core (WCAG 2.2 AA)**: 0 violations on 20 pages, light and dark, at
  1440 and 390 px.
- **Keyboard**: every flow works without a mouse; Escape closes every overlay.
- **Tests**: `npm test` (unit, e2e, link checks, backend flows),
  `tests/e2e-motion.mjs` and `tests/e2e-outreach.mjs` all pass. New tests
  cover:
  - optimistic rollback;
  - the forgiving inputs;
  - 44 px hit areas;
  - reduced motion;
  - the stepped quiz;
  - layout shift and gel overlap on the home page.

### Lighthouse, mobile (local HTTP/2 server, 4× CPU slowdown)

| Page | Perf | A11y | BP | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| #/ | 91 | 100 | 100 | 100 | 1.1 s | 0.000 | 368 ms |
| #/for-you | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 11 ms |
| #/events | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 53 ms |
| #/new | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 90 ms |
| #/for-founders | 96 | 100 | 100 | 100 | 2.9 s | 0.000 | 46 ms |
| #/company/cambiotics | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 86 ms |
| #/tracker | 93 | 100 | 100 | 100 | 2.9 s | 0.000 | 183 ms |
| #/account | 93 | 100 | 100 | 100 | 1.1 s | 0.000 | 331 ms |
| #/method | 96 | 100 | 100 | 100 | 2.9 s | 0.000 | 40 ms |
| #/fields | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 89 ms |
| #/investors | 95 | 100 | 100 | 100 | 2.9 s | 0.000 | 96 ms |
| #/programmes | 95 | 100 | 100 | 100 | 2.9 s | 0.000 | 100 ms |
| #/outreach | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 80 ms |
| #/privacy | 100 | 100 | 100 | 100 | 1.1 s | 0.000 | 36 ms |
