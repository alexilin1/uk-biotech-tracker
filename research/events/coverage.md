# Events research: coverage log

Window: 12 December 2026 to 12 June 2027 (six months). Checked 12 December 2026.

Rule: an event is listed only when the **organiser's own page** gives its date. Every
row in `data/events.json` links to that page (`sourceUrl`). Details the organiser
doesn't publish (price, times, who it's for) are left empty rather than guessed.
`studentFriendly` is `true` only when the organiser says the event is for students,
the public or "all welcome", or it is a university careers fair; `studentFriendlyWhy`
quotes or paraphrases the page.

Related companies (`companySlugs`) are empty for every event: no organiser page
named a startup from `data.js` as taking part. They are filled in only when a
source says so.

## Searches

- Genomics and biodata conferences in London, January 2027
- BIA (BioIndustry Association) events 2027
- Pint of Science 2027; Cambridge Festival 2027; Edinburgh Science Festival 2027; British Science Week 2027
- Life sciences careers fairs for UK students, 2027
- OBN / BioUK BioTrinity 2027
- UK biotech hackathons 2027
- One Nucleus events 2027
- Bionow events 2027
- Royal Society of Biology careers events 2027
- Wellcome Connecting Science conferences 2027
- University demo days and open days (Imperial, London Demo Day)

## Organiser pages read

| Page | Result |
| --- | --- |
| festivalofgenomics.com/london and genomics.com/events/… | Included: Festival of Genomics & Biodata, 27–28 Jan 2027 |
| bioindustry.org/events (conferences, events) and event pages | Included: PULSE (8–10 Mar), BioSolutions UK (21 Apr), Start-up Festival (13 May). Excluded: Gala Dinner (28–29 Jan; a black-tie industry dinner, not useful to students); TechBio UK and bioProcessUK (after the window) |
| onenucleus.com/one-nucleus-events and event pages | Included: BioWednesday Pub Social (6 Jan), ON Helix 2027 (27 May). Excluded: coffee morning (16 Dec, members' event with no details), JPM week reception (San Francisco, not UK), JPM Digest (20 Jan, no place or format given), tax workshop (3 Feb, not relevant) |
| bionow.co.uk/events | Included: York forum (14 Jan), Biotech & Beers Liverpool (3 Feb) and Edinburgh (11 Feb), BioInfect (4 Feb), Online Careers Fair (11 Mar), BioAI Summit (28 Apr). Excluded: virtual coffee break (members only), "2026" Awards Dinner dated 4 Mar 2027 (the listing contradicts itself), Newcastle events on 23–24 Jun (after the window). The Glue Up booking pages refused automated reading (403), so details come from the Bionow listing |
| careers.ed.ac.uk (Meet Employers in Life Sciences) | Included: 25 Feb 2027 |
| reading.ac.uk (Science, Health & Environment Fair) | Included: 24 Feb 2027 |
| pintofscience.co.uk | Included: 10–12 May 2027 |
| festival.cam.ac.uk | Included: 10–25 Mar 2027 |
| edinburghscience.co.uk/festival | Included: 3–18 Apr 2027 |
| britishscienceweek.org | Excluded: 5–14 Mar 2027 is a week of activities run by schools and community groups, not an event a student can register for |
| Wellcome Connecting Science "Organoids and Beyond" (1–3 Mar 2027) | Excluded: the organiser's page returned 404 |

## Looked for, not found in the window

- **BioTrinity 2027**: only a third-party listing (13–14 Apr); no organiser page (OBN, now BioUK). Not listed.
- **London Biotechnology Show 2027**: no dates published.
- **Hackathons**: no UK bio hackathon has published 2027 dates yet (the Crick Innovation Challenge and CUTEC Bio-Hackathon ran in 2026).
- **Demo days**: London Demo Day 2027 is 8 Sep 2027 (after the window).
- **Open days**: no biotech campus open day with a 2027 date found.
- **Royal Society of Biology Bioscience Careers Day**: no 2027 date published.
- **Joint UCL / Imperial / King's Life & Health Sciences careers event**: autumn; no 2027 date yet.

Students and admins can add events with "Suggest an event" on `#/events`; an admin
checks the source before it is published.
