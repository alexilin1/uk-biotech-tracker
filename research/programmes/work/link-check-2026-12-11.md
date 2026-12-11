# Programme link check, 11 December 2026

Every `applyUrl`, `sourceUrl` and `moreSources` link in `programmes.js` was opened with a plain GET request. That is 74 unique addresses across 55 programmes. Each page was then read for "no longer available" or "filled" notices, "applications are closed" text, "page not found" pages and redirects to another site. The check used a generic user agent and no browser. Pages that refuse automated visits were left alone.

## Results

| Result | Links | What we did |
|---|---|---|
| Loads, right advert | 39 | Nothing, except two Pfizer UK pages that had been marked as taken down earlier the same day: they load again (see below) |
| Loads, says closed | 5 | See below |
| Loads, but the advert is gone ("page not found" redirect or "position filled") | 2 | Marked `sourceRemoved` |
| 404 or 410 | 21 | All 21 were already marked `sourceRemoved` |
| 403, refuses automated visits | 7 | Not changed: pfizer.com adverts, lilly.com and syngenta.co.uk |

## Changes to records

- **Pfizer Undergraduate Placements 2027** and **Pfizer Summer Student Programme 2027**: both pfizer.co.uk pages had been marked as taken down. They now load again with the same content: "Current Vacancies … September 2027 induction", and "Our 2027 Summer Student Programme will open for candidate applications mid-March 2027". `sourceRemoved` was removed and `applyUrl` points at the pages again.
- **Francis Crick Institute sandwich students 2027**: the record said applications closed on 30 November 2026, but the "For applicants" page gives the deadline as 12 noon BST, Tuesday 6 October 2026. 30 November was the interview day. `closesDate` is now 2026-10-06, the steps list the page's own timeline, and `applicationState` is `closed` because the programme page says "Applications are now closed".
- **AstraZeneca Biosciences UIPS 2027**: the advert is gone (404), and the R&D UIPS page that covers it says "Applications are now CLOSED". `applicationState` is now `closed`.
- **Reckitt Year in Industry**: last year's advert, which this record uses as its source, now says "Sorry, this position has been filled." Marked `sourceRemoved: 2026-12-11`, with the notice quoted in the notes.
- **Smith+Nephew Co-ops and Year in Industry**: `careers/graduates-students-and-interns` now redirects to a "page not found" page. Marked `sourceRemoved: 2026-12-11`. The UK careers page (`/en-gb/careers`) still describes internships in 11 countries but no longer mentions Year in Industry placements in Hull. If no new page turns up by the next cycle, remove this record.
- **Dehns summer placement scheme**: the page now says "Applications are now closed for 2026" (the 2026 scheme ran 22 June – 3 July 2026). The notes say so; there are still no 2027 dates.

## Pages that say "closed" but need no change

- AstraZeneca PT&D placement: "2026 applications are now closed. Application links for this programme will open on 18th February 2027." The record already says it opens on 18 February 2027.
- AstraZeneca R&D UIPS: already `applicationState: 'closed'`.

## Looking for current adverts for the taken-down ones

Searched each company's own careers site, by web search restricted to its domain, for a current advert for the same programme:

- **GSK (9 adverts)**: every 2027 industrial placement advert returns 410, including two we never listed (Data & Analytics, and Pharmaceutical Business and Supply Chain). Their closing dates ran from October to 9 December 2026. No 2028 adverts yet.
- **Roche (2)**: both 2027 placement adverts return 410 (the bioanalysis one closed on 30 October 2026). An older Clinical Operations placement advert also returns 410. None are current.
- **Sanofi (4)** and **MSD (2)**: adverts gone; `applyUrl` already points at their live UK early-careers pages.
- **Johnson & Johnson Clinical Trial Assistant**: the advert returns 404. J&J's UK careers page lists other 2027 student placements (Leeds, Wokingham, Maidenhead), but none for this role.
- **P&G R&D placement (BSc, Newcastle)**: returns 410. The other 2027 R&D placement adverts (Reading, and the Newcastle MSc one) also return 410. The deadline was 13 November 2026.
- **ZS Strategy Insights & Planning Associate Intern, London 2027**: returns 404 (the advert expired on 20 November 2026). A related "Associate Consultant – Intern" advert also returns 404.
- **AstraZeneca Biosciences UIPS**: closed (above).

None had a current advert, so the records stay marked as taken down. Their pages now link to the employer's early-careers page instead.

## New field: `careersHubUrl` and `careersHubSource`

Every employer (29) now has a stable early-careers page, kept once per employer in `CAREERS_HUBS` in `programmes.js`. Each hub was opened on 11 December 2026 and loads (HTTP 200), except:

- **Boehringer Ingelheim**: boehringer-ingelheim.com serves an Incapsula bot check to automated visits. The early-careers page was found by a web search of that domain and wasn't opened. Its job adverts, on jobs.boehringer-ingelheim.com, load normally.
- **Syngenta** and **Eli Lilly**: 403s for automated visits, as before. The hubs are the same pages the records already cite.

Other notes:

- The GSK hub is gsk.com's "Internships and placements" page, which links to the UK early-careers portal (gsk.connectr.co.uk). The portal is a JavaScript app that a link check can't read.
- P&G's own `pgcareers.com/industrial-placement-uk` address now redirects to its UK careers page, so that page is the hub.
- The Reckitt hub is its Graduates & Interns job list. It covers all countries, because Reckitt has no UK students page.

## Pfizer clinical development scientist advert

One request to `pfizer.com/about/careers/job/4965618` redirected to the general careers search page, which usually means an advert has gone. Every other request got a 403. The record's closing date (1 November 2026) has passed, so it already shows as closed. It is not marked as taken down until a check can confirm it.
