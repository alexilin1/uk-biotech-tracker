// The Outreach coach's guide (#/outreach): who to email, the five-part email
// with a good and a bad annotated example, subject lines, follow-ups and when
// to stop, switching channel, "not now", pay and the minimum wage, staying
// professional, what students report (opt-in totals, 30+ reports) and the
// sources. The rules quoted come from outreach-rules.js, so the guide and the
// checklist never disagree. Figures from the sources are paraphrased.

import { COMPANIES } from './data.js';
import { parseLeaders, buildEmail, senderDefaults, wordCount, checkEmail } from './outreach.js';
import { LENGTH, SUBJECT, FOLLOW_UPS, LINKEDIN_NOTE_MAX, VARIANTS } from './outreach-rules.js';
import { OUTREACH_RESULTS_MIN } from './outcomes-model.js';
import { escapeHtml } from './format.js';
import { icon } from './icons.js';

export const SOURCES = [
  { id: 'gong-length', publisher: 'Gong Labs', title: 'Does cold email even work any more? Here’s what the data says', date: 'Jul 2025, updated May 2026', url: 'https://www.gong.io/blog/does-cold-email-even-work-any-more-heres-what-the-data-says' },
  { id: 'gong-execs', publisher: 'Gong Labs', title: 'Do execs really reply to cold email? Here’s what the data says', date: 'Jan 2026', url: 'https://www.gong.io/blog/do-execs-really-reply-to-cold-email-here-s-what-the-data-says' },
  { id: 'reply', publisher: 'Reply.io', title: 'Average cold email response rate in 2026', date: 'Oct 2026', url: 'https://reply.io/blog/how-to-improve-your-email-response-rate/' },
  { id: 'hunter', publisher: 'Hunter', title: 'The State of Email Outreach 2026 (31 million emails sent in 2025)', date: '2026', url: 'https://hunter.io/the-state-of-cold-email' },
  { id: 'belkins', publisher: 'Belkins', title: 'Sales follow-up statistics in B2B (2026 study, 7.5 million emails)', date: 'Jun 2026', url: 'https://belkins.io/blog/sales-follow-up-statistics' },
  { id: 'simplify', publisher: 'Simplify', title: 'How to cold email for an internship', date: 'Dec 2026', url: 'https://simplify.jobs/blog/how-to-cold-email-for-an-internship' },
  { id: 'drf', publisher: 'Dorm Room Fund', title: 'Getting your first internship in tech', date: 'May 2022', url: 'https://wp.dormroomfund.com/getting-your-first-internship-in-tech/' },
  { id: 'nmw', publisher: 'GOV.UK', title: 'National Minimum Wage and National Living Wage rates', date: 'rates from 1 April 2026', url: 'https://www.gov.uk/national-minimum-wage-rates' },
  { id: 'interns', publisher: 'GOV.UK', title: 'Employment rights and pay for interns', date: '', url: 'https://www.gov.uk/employment-rights-for-interns' },
];
const SOURCE_NUMBER = Object.fromEntries(SOURCES.map((source, i) => [source.id, i + 1]));
const cite = (...ids) => ids.map(id => `<sup class="cite"><a href="#/outreach/sources" aria-label="Source ${SOURCE_NUMBER[id]}: ${escapeHtml(SOURCES[SOURCE_NUMBER[id] - 1].publisher)}">[${SOURCE_NUMBER[id]}]</a></sup>`).join('');

/* ---------- The examples ---------- */

const EXAMPLE_SLUG = 'epilepsygtx';
const EXAMPLE_NOTICED = 'Your $33M Series A and the move into Phase 1/2a trials of a one-off gene therapy for drug-resistant focal epilepsy caught my eye';
const EXAMPLE_GROUP = 'the Kullmann lab at UCL';

// The good example, built by the same code as the builder, from our data on
// a real UCL spinout, for a made-up student ("Sam").
export function goodExample() {
  const company = COMPANIES.find(item => item.slug === EXAMPLE_SLUG);
  const people = parseLeaders(company.leaders).people;
  const recipient = people.find(person => /CSO/.test(person.role)) || people[0];
  const sender = senderDefaults({
    name: 'Sam', course: 'Biochemistry', year: 'second', uni: 'UCL', offer: 'lab', timing: 'summer', tone: 'warm',
    proof: 'I built a qPCR analysis pipeline in my lab module', proofLink: 'https://github.com/your-username/qpcr-pipeline',
  });
  const inputs = { noticed: EXAMPLE_NOTICED, group: EXAMPLE_GROUP };
  const email = buildEmail({ variant: 'spinout', target: company, recipient, sender, inputs });
  const checks = checkEmail({ variant: 'spinout', subject: email.subjects[0], body: email.body, knownNames: people.map(person => person.name), inputs });
  return { company, subject: email.subjects[0], body: email.body, words: wordCount(email.body), checks };
}

const GOOD_NOTES = [
  'Their first name, spelled as they write it. Warm is fine for a startup.',
  '1. A specific opener: one real thing about them, from their news, not flattery.',
  '2. Who you are in one line, and 3. one proof point with a link (here, the student’s own project page).',
  '4. A small, concrete offer with timing. The CV is offered, not attached.',
  '5. One question about their interest (“would you consider…”), not a request for a call.',
  'A plain sign-off.',
];

const BAD = [
  ['Dear Sir/Madam,', 'No name: it reads as a mass email. Find the founder’s name.'],
  ['I am writing to enquire about any internship opportunities you may have available at your esteemed company for the upcoming summer period.', '“I am writing to…” wastes the first line, and nothing here is about them.'],
  ['I am a hard-working, passionate and motivated second-year student with excellent communication skills and a strong interest in biotechnology and the life sciences. I have attached my CV and transcript for your consideration.', 'Adjectives instead of evidence, and attachments from a stranger often go to spam.'],
  ['I would be grateful if we could arrange a call at your earliest convenience to discuss how I could contribute. Could you let me know your availability? Are there any other roles?', 'A call request and three questions: too much to ask of a busy founder.'],
  ['Yours faithfully,\nA Student', ''],
];

/* ---------- Rendering ---------- */

const section = (id, title, body) => `<section class="guide-section" aria-labelledby="outreach-${id}"><h2 id="outreach-${id}" tabindex="-1">${title}</h2>${body}</section>`;

function renderGood(example) {
  const paragraphs = example.body.split('\n\n');
  const passed = example.checks.filter(check => check.pass).length;
  return `<figure class="annotated is-good" aria-labelledby="good-caption">
      <figcaption id="good-caption"><span class="verdict">${icon('check')}Good</span> Subject: “${escapeHtml(example.subject)}” · ${example.words} words · ${passed}/${example.checks.length} checks</figcaption>
      <ol class="annotated-rows">${paragraphs.map((text, i) => `<li><p class="annotated-text">${escapeHtml(text).replace(/\n/g, '<br>')}</p><p class="annotated-note">${escapeHtml(GOOD_NOTES[i] || '')}</p></li>`).join('')}</ol>
      <p class="fact-note">Built by the Outreach coach from our data on <a href="#/company/${EXAMPLE_SLUG}">${escapeHtml(example.company.name)}</a> (<a href="${escapeHtml(example.company.sourceUrl)}" target="_blank" rel="noopener">source</a>) for a made-up student. The link stands in for your own project page.</p>
    </figure>`;
}

function renderBad() {
  return `<figure class="annotated is-bad" aria-labelledby="bad-caption">
      <figcaption id="bad-caption"><span class="verdict">${icon('x')}Bad</span> Subject: “Internship application” · ${wordCount(BAD.map(([text]) => text).join(' '))} words</figcaption>
      <ol class="annotated-rows">${BAD.map(([text, note]) => `<li><p class="annotated-text">${escapeHtml(text).replace(/\n/g, '<br>')}</p><p class="annotated-note">${escapeHtml(note)}</p></li>`).join('')}</ol>
    </figure>`;
}

export function renderOutreachGuide() {
  const example = goodExample();
  const subjects = [...new Set([...VARIANTS.founder.subjects, ...VARIANTS.spinout.subjects])].slice(0, 4);
  return `<nav class="guide-toc" aria-label="On this page"><ol>
      ${[['who', 'Who to email'], ['structure', 'The five parts'], ['subject', 'Subject lines'], ['follow-ups', 'Follow-ups and when to stop'], ['channels', 'Switching channel'], ['expect', 'What to expect'], ['not-now', '“Not now”'], ['pay', 'Pay and the minimum wage'], ['professional', 'Staying professional'], ['results', 'What students report'], ['sources', 'Sources']]
        .map(([id, label]) => `<li><a href="#/outreach/${id}">${label}</a></li>`).join('')}
    </ol></nav>
    <div class="prose outreach-guide">
    ${section('who', 'Who to email', `
      <ul>
        <li><strong>A startup:</strong> the founder or CEO. For lab work, the CSO or head of research; for data work, the CTO. One person.</li>
        <li><strong>A university spinout:</strong> the scientific founder, and say you know the group it came from.</li>
        <li><strong>A big company:</strong> apply through the official route first. Then, if you have one specific question, write to the early-careers team or a named recruiter.</li>
        <li>Write to the person closest to the work, and name one thing you could help with.${cite('simplify')} Startups that aren’t advertising are worth writing to: small teams often haven’t posted the role yet.${cite('drf')}</li>
      </ul>
      <p>Each company page lists the people in our data, and public places to find the right address. We never guess email addresses.</p>`)}
    ${section('structure', 'The five parts of a cold email', `
      <ol class="five-parts">
        <li><strong>A specific opener:</strong> one real thing you noticed (a funding round, a paper, a trial, a job ad).</li>
        <li><strong>Who you are</strong>, in one line: course, year, university.</li>
        <li><strong>One proof point with a link:</strong> something you’ve done, not adjectives.</li>
        <li><strong>A small, concrete offer with timing:</strong> “help with cell culture for 4–8 weeks this summer”. Offer your CV; don’t attach it.</li>
        <li><strong>One question about their interest</strong>, and no request for a call in the first email.</li>
      </ol>
      <p>Keep it to ${LENGTH.greenMin}–${LENGTH.greenMax} words (we warn from ${LENGTH.greenMax + 1} and flag over ${LENGTH.amberMax}). Gong found the best-performing cold emails are 50–100 words, with replies dropping sharply past 100,${cite('gong-execs')} and the highest reply rates from three or four sentences.${cite('gong-length')} A student who emailed 79 startup founders kept to two or three short paragraphs about how they could help.${cite('drf')}</p>
      <div class="annotated-pair">${renderGood(example)}${renderBad()}</div>
      <p><a class="button" href="#/">${icon('mail')}Pick a company and write yours</a></p>`)}
    ${section('subject', 'Subject lines', `
      <ul>
        <li>${SUBJECT.minWords}–${SUBJECT.maxWords} words, specific to them, never blank. Gong found open rates fall as subject lines get longer, with 1–4 words doing best.${cite('gong-execs')}</li>
        <li>Not “Internship application”, not ALL CAPS, no buzzwords or numbers: Gong found those cut opens by up to 17.9%.${cite('gong-length')}</li>
        <li>The builder offers three, e.g. ${subjects.map(subject => `“${escapeHtml(subject.replace('{company}', 'EpilepsyGTx').replace('{courseShort}', 'biochemistry').replace('{tech}', 'your gene therapy'))}”`).join(', ')}.</li>
      </ul>`)}
    ${section('follow-ups', 'Follow-ups, and when to stop', `
      <ul>
        <li><strong>Follow-up #1, ${FOLLOW_UPS.firstAfterDays} days later:</strong> in the same thread (“Re:”), under ${LENGTH.followUpMax} words, with one new angle: a small idea, or something you’ve done since. Never “just bumping this”.</li>
        <li><strong>Follow-up #2, ${FOLLOW_UPS.secondAfterDays} days after that:</strong> close the loop politely, so they can say no without effort.</li>
        <li><strong>Then stop.</strong> Never more than ${FOLLOW_UPS.max} follow-ups by email.</li>
      </ul>
      <p>Why: in Hunter’s data, three messages in total did best, roughly doubling replies compared with one email (6.8% against 3.3%), while sequences with more follow-ups did worse.${cite('hunter')} Belkins found follow-ups bring in more than half of all replies (58.6%).${cite('belkins')} Simplify’s advice for students is more cautious: one follow-up after about a week, then move on.${cite('simplify')} Two is our upper limit, not a target.</p>
      <p>Mark an email as sent in the builder and <a href="#/tracker">My list</a> drafts both follow-ups, tells you when they’re due and can add reminders to your calendar.</p>`)}
    ${section('channels', 'Switching channel', `
      <p>After the email and two follow-ups, try another channel once.${cite('reply')}</p>
      <ul>
        <li><strong>LinkedIn:</strong> a connection request with a note (at most ${LINKEDIN_NOTE_MAX} characters): who you are, that you emailed, and that you’d be glad to connect. In Belkins’ sales data LinkedIn messages got reply rates of 7% and more.${cite('belkins')}</li>
        <li><strong>Events:</strong> founders speak at and attend meetups and talks. Meeting in person, then writing “great to meet at…”, beats a fourth email. See <a href="#/events">Events</a>.</li>
      </ul>`)}
    ${section('expect', 'What to expect', `
      <p>Most cold emails get no reply, and that isn’t personal. Across sales outreach the average reply rate is about 3–5%,${cite('reply', 'hunter')} and senior people reply less: C-level executives were 30.2% less likely to reply than others in Gong’s data.${cite('gong-execs')}</p>
      <p>Students writing short, specific emails to startup founders can do much better. One student who emailed 79 founders of venture-backed startups heard back from 30, met 11 and got one offer.${cite('drf')} That’s one person’s experience, in the US, in 2022, but the shape is typical: many emails, some conversations, one yes.</p>`)}
    ${section('not-now', '“Not now”', `
      <p>“Not now” is not “no”. Reply within a day or two: thank them, ask if you may check back at a specific time (“in March, before summer plans are set?”), and offer to send your CV for their files. Then set a reminder and do exactly that. Record it as “Replied” in <a href="#/tracker">My list</a>, and consider reporting it anonymously on the company page, so other students know what to expect.</p>`)}
    ${section('pay', 'Pay and the minimum wage', `
      <p>If you’re doing real work with set hours or tasks, you’re likely a worker, and workers are entitled to the National Minimum Wage, even if it’s called an internship.${cite('interns')} From 1 April 2026 that’s at least £12.71 an hour at 21 and over, £10.85 at 18–20 and £8.00 under 18.${cite('nmw')}</p>
      <p>The exceptions: a placement of under a year that your UK university course requires, pure work shadowing (watching, not doing), and voluntary work for a charity or similar body with only expenses paid.${cite('interns')}</p>
      <p>So don’t offer to work for free in a first email, and do ask about pay once there’s interest: “Would this be a paid placement?” is a normal question. If you’re unsure, <a href="https://www.gov.uk/employment-rights-for-interns" target="_blank" rel="noopener">GOV.UK explains it</a>, and your careers service can help.</p>`)}
    ${section('professional', 'Staying professional', `
      <ul>
        <li>One person per company at a time. Don’t email several people at the same company on the same day: they talk to each other.</li>
        <li>Never in bulk: no mail merge, no BCC lists. Every email from the builder goes to one person, from your own account. We never send email for you.</li>
        <li>Spell their name exactly as they write it. The builder checks it against our data.</li>
        <li>Don’t guess email addresses. Use their website, a paper, or the general inbox and ask for it to be forwarded.</li>
        <li>Plain text, no attachments in a first email, no “Dear Sir/Madam” and no “I am writing to…”.</li>
        <li>A “no” is an answer: thank them and stop.</li>
      </ul>`)}
    ${section('results', 'What students report', `<div id="outreach-results-content"><p class="muted" data-loading>Loading…</p></div>`)}
    ${section('sources', 'Sources', `
      <p class="fact-note">The figures above are paraphrased from these. Most come from sales outreach tools, not student emails, so read them as directions, not promises.</p>
      <ol class="source-list">${SOURCES.map(source => `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noopener">${escapeHtml(source.title)}</a>, ${escapeHtml(source.publisher)}${source.date ? `, ${escapeHtml(source.date)}` : ''}.</li>`).join('')}</ol>`)}
    </div>`;
}

/* ---------- What students report (opt-in totals) ---------- */

const RESULT_LABELS = {
  variant: { title: 'By situation', values: Object.fromEntries(Object.entries(VARIANTS).map(([key, variant]) => [key, variant.label])) },
  length: { title: 'By length', values: { up_to_120: `Up to ${LENGTH.greenMax} words`, '121_to_150': `${LENGTH.greenMax + 1}–${LENGTH.amberMax} words`, over_150: `Over ${LENGTH.amberMax} words`, unknown: 'Not known' } },
  follow_up: { title: 'By follow-ups sent first', values: { 0: 'None', 1: 'One', 2: 'Two', unknown: 'Not known' } },
};

// live.outreach: rows { dimension, value, reports, replies, calls } from
// public_outreach_results (empty until 30 approved reports share these).
export function renderOutreachResults(live) {
  const intro = `<p>When students report what happened, they can choose to add how they wrote the email: the situation, its length and the follow-ups. We show totals only once ${OUTREACH_RESULTS_MIN} reports carry them, and only groups of 5 or more, never one person’s or one company’s.</p>`;
  if (!live) return `${intro}<p class="muted">Unavailable right now.</p>`;
  const rows = live.outreach || [];
  if (!rows.length) return `${intro}<p class="muted">Not enough reports yet. <a href="#/tracker">Report what happened</a> from My list to help.</p>`;
  const tables = Object.entries(RESULT_LABELS).map(([dimension, { title, values }]) => {
    const group = rows.filter(row => row.dimension === dimension);
    if (!group.length) return '';
    return `<table class="plan-table">
        <caption>${title}</caption>
        <thead><tr><th scope="col">Group</th><th scope="col">Reports</th><th scope="col">Replied</th><th scope="col">Call or more</th></tr></thead>
        <tbody>${group.map(row => `<tr><th scope="row">${escapeHtml(values[row.value] || row.value)}</th><td>${row.reports}</td><td>${Math.round((row.replies / row.reports) * 100)}%</td><td>${Math.round((row.calls / row.reports) * 100)}%</td></tr>`).join('')}</tbody>
      </table>`;
  }).join('');
  return `${intro}<p class="plan-noisy"><strong>Read with care:</strong> students who share are not a random sample, and the groups differ in more than the email.</p>${tables}`;
}
