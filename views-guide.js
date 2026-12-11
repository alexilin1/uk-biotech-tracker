// The internships & placements guide (#/programmes/guide[/section]). Short and
// practical. Every claim links to a university, government or company page, or
// is worked out from the programme data on this site.

import { escapeHtml, plural } from './format.js';
import { icon } from './icons.js';
import { PROGRAMMES, parseProgrammeDate, formatProgrammeDate, monthKey } from './programmes-model.js';

export const GUIDE_SECTIONS = [
  { key: 'placements', title: 'How a year in industry works' },
  { key: 'ucl', title: 'UCL routes' },
  { key: 'timeline', title: 'Month by month' },
  { key: 'stages', title: 'Application stages' },
  { key: 'visas', title: 'Right to work' },
];

const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
const cite = (...sources) => `<span class="cite">Sources: ${sources.map(([href, text]) => link(href, text)).join(', ')}</span>`;
const programmeLink = programme => `<a href="#/programmes/${programme.id}">${escapeHtml(programme.company)}: ${escapeHtml(programme.programmeName)}</a>`;

/* ---------- Worked out from the data ---------- */

// Placements (year in industry) for the 2027–28 cycle with a confirmed closing date.
function placementClosings() {
  return PROGRAMMES
    .filter(programme => programme.type === 'Year in industry' && programme.dateStatus === 'confirmed' && programme.closesDate)
    .sort((a, b) => parseProgrammeDate(a.closesDate) - parseProgrammeDate(b.closesDate));
}

function closingsByMonth(programmes) {
  const months = new Map();
  for (const programme of programmes) {
    const key = monthKey(parseProgrammeDate(programme.closesDate));
    months.set(key, (months.get(key) || 0) + 1);
  }
  return months;
}

const expectedOrDate = programme => (programme.dateStatus === 'expected'
  ? `expected to open ${monthLong(programme.expectedWindow.opens)}, not confirmed`
  : `opens ${formatProgrammeDate(programme.opensDate)}`);

const monthLong = key => new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/* ---------- Sections ---------- */

function placementsSection() {
  const closings = placementClosings();
  const byMonth = closingsByMonth(closings);
  const rows = [...byMonth.entries()].map(([key, count]) => `<li><strong>${monthLong(key)}</strong>: ${plural(count, 'placement')}</li>`).join('');
  const earliest = closings[0];
  const summer = ['astrazeneca-uk-summer-internships-2027', 'pfizer-summer-student-2027', 'crick-summer-students-2027']
    .map(id => PROGRAMMES.find(programme => programme.id === id)).filter(Boolean);
  return `<p>A year in industry (also called an industrial or professional placement, or a sandwich year) is 9 to 12 months of paid work, usually between your second and final year. On most UK degrees you transfer onto a "with a year in industry" or "with professional placement" version of your course once you have secured a placement, then come back to finish.</p>
    <p>${cite(['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/biochemistry-bsc', 'UCL Biochemistry with Placement Year'], ['https://www.bath.ac.uk/courses/undergraduate-2027/biosciences/bsc-biology-with-professional-placement/', 'Bath Biology with professional placement'], ['https://www.bmh.manchester.ac.uk/study/biosciences/options/industrial-experience/', 'Manchester industrial experience'])}</p>
    <h2>When to apply: the autumn of your second year</h2>
    <p>Big companies recruit a year ahead. For placements starting in summer 2027, the closing dates we could confirm on company pages fell like this:</p>
    <ul class="guide-list">${rows}</ul>
    <p>That is ${plural(closings.length, 'placement')} with a confirmed closing date. The earliest was ${earliest ? `${programmeLink(earliest)}, which closed ${formatProgrammeDate(earliest.closesDate)}` : 'not known'}. Many others say they close early once they have enough applicants, so aim to apply in September and October of your second year.</p>
    <h2>Summer internships</h2>
    <p>Summer internships are usually 8 to 12 weeks. Fewer big life science companies run them than placements, and several open in the new year: ${summer.map(programme => `${programmeLink(programme)} (${escapeHtml(expectedOrDate(programme))}${programme.sourceRemoved ? '' : `, ${link(programme.sourceUrl, 'source')}`})`).join('; ')}.</p>
    <p class="guide-note">${icon('clock')}These are this site's records for the current cycle. Dates move every year: always check the company's page.</p>`;
}

function uclSection() {
  return `<p>Whether you can take a placement year depends on your degree. These are the routes on UCL's own course pages for the life sciences.</p>
    <dl class="guide-routes">
      <div><dt>Biochemistry BSc / MSci</dt><dd>Optional year in industry (Year 3 for BSc, Year 4 for MSci). You find a placement yourself with the Year in Industry Tutor's advice, then transfer to "with a year in industry". ${cite(['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/biochemistry-bsc', 'Biochemistry BSc'], ['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/biochemistry-msci', 'Biochemistry MSci'])}</dd></div>
      <div><dt>Pharmacology BSc / MSci</dt><dd>Optional industrial placement in Year 3. You need an average of 60% across Year 1. Past students went to GSK, Eli Lilly and Pfizer. ${cite(['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/pharmacology-bsc', 'Pharmacology BSc'])}</dd></div>
      <div><dt>Biochemical Engineering MEng</dt><dd>Year in industry or year abroad in Year 4. ${cite(['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/biochemical-engineering-meng', 'Biochemical Engineering MEng'])}</dd></div>
      <div><dt>Natural Sciences BSc</dt><dd>An optional study-abroad year, not a placement. Apply in second year with a Year 1 average of at least 60. ${cite(['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/natural-sciences-bsc', 'Natural Sciences BSc'])}</dd></div>
      <div><dt>Biomedical Sciences, Biological Sciences, Neuroscience</dt><dd>We found no placement year on the current course pages. Ask your department before applying: most company placements require the year to be part of your degree. Summer internships don't. ${cite(['https://www.ucl.ac.uk/prospective-students/undergraduate/degrees/biomedical-sciences-bsc-2026', 'Biomedical Sciences BSc'], ['https://www.ucl.ac.uk/study/prospective-students/undergraduate/courses/neuroscience-bsc', 'Neuroscience BSc'])}</dd></div>
      <div><dt>Medical students: intercalated iBSc</dt><dd>An extra year of science between medical years. External applications open 22 February 2027. ${cite(['https://www.ucl.ac.uk/medical-sciences/study/undergraduate-degrees/intercalated-ibsc-degrees/applying-ibsc', 'Applying for an iBSc'])}</dd></div>
    </dl>
    <h2>UCL Careers and funded summer schemes</h2>
    <ul class="guide-list">
      <li><strong>myUCLcareers</strong>: UCL's jobs board. Filter by "summer internship". ${cite(['https://www.ucl.ac.uk/study/careers/ucl-careers/about-us/myuclcareers', 'myUCLcareers'])}</li>
      <li><strong>Careers fairs</strong>: sector fairs in Term 1 (the 2026 Life & Health Sciences fair ran with Imperial and King's in October) and a Jobs Market for summer internships in Term 3. ${cite(['https://www.ucl.ac.uk/study/careers/ucl-careers/resources-and-services/come-event/careers-fairs', 'Careers fairs'])}</li>
      <li><strong>GOS Institute of Child Health</strong>: 8-week summer internships at the London Living Wage, for first and second year BSc students. ${cite(['https://www.ucl.ac.uk/population-health-sciences/child-health/study/undergraduate-summer-internships', 'GOS ICH internships'])}</li>
      <li><strong>Genetics, Evolution & Environment</strong>: 6 to 8-week summer studentships at £300 a week. Apply for external funding first; those deadlines are usually in March. ${cite(['https://www.ucl.ac.uk/life-sciences/gee/summer-research-studentships', 'GEE studentships'])}</li>
      <li><strong>UCL East</strong>: a paid 6-week internship for up to four undergraduates between second and third year. ${cite(['https://www.ucl.ac.uk/ucl-east/home/ucl-east-london-undergraduate-internship-programme', 'UCL East programme'])}</li>
      <li><strong>Internships guide</strong>: UCL Careers' advice on finding and making the most of placements. ${cite(['https://www.ucl.ac.uk/careers/opportunities/jobs/internships-and-placements', 'Internships and placements'])}</li>
    </ul>
    <h2>At other universities</h2>
    <p>Bath, Surrey, Loughborough, Manchester and Imperial offer life science degrees with a built-in placement year. At King's you apply in second year for an extra-mural year between second and third year.</p>
    <p>${cite(['https://www.bath.ac.uk/courses/undergraduate-2027/biosciences/bsc-biochemistry-with-professional-placement/', 'Bath'], ['https://www.surrey.ac.uk/undergraduate/biological-sciences', 'Surrey'], ['https://www.lboro.ac.uk/study/undergraduate/courses/biological-sciences-bsc/', 'Loughborough'], ['https://www.bmh.manchester.ac.uk/study/biosciences/options/industrial-experience/', 'Manchester'], ['https://www.kcl.ac.uk/study/undergraduate/courses/biomedical-science-bsc', "King's"], ['https://www.imperial.ac.uk/study/ug/courses/life-sciences-department/biological-sciences-with-industry-research-bsc/', 'Imperial'])}</p>`;
}

// Opening and closing dates per month for this cycle, confirmed or expected, from the data.
function monthByMonth() {
  const months = new Map();
  const add = (key, kind, programme, expected) => {
    if (!key) return;
    if (!months.has(key)) months.set(key, []);
    months.get(key).push({ kind, programme, expected });
  };
  for (const programme of PROGRAMMES) {
    if (programme.dateStatus === 'confirmed' || programme.dateStatus === 'rolling') {
      if (programme.opensDate) add(programme.opensDate.slice(0, 7), 'opens', programme, false);
      if (programme.closesDate) add(programme.closesDate.slice(0, 7), 'closes', programme, false);
    } else if (programme.dateStatus === 'expected' && programme.expectedWindow) {
      add(programme.expectedWindow.opens, 'opens', programme, true);
      add(programme.expectedWindow.closes, 'closes', programme, true);
    }
  }
  return [...months.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function timelineSection() {
  const items = monthByMonth().map(([key, events]) => {
    const list = events.map(({ kind, programme, expected }) => `<li><span class="guide-kind kind-${kind}${expected ? ' is-expected' : ''}">${kind === 'opens' ? 'Opens' : 'Closes'}${expected ? ' (expected)' : ''}</span>${programmeLink(programme)}</li>`).join('');
    return `<li class="guide-month"><h3>${monthLong(key)}</h3><ul>${list}</ul></li>`;
  }).join('');
  return `<p>A typical year for a second-year student looking for a 2027–28 placement or a summer 2027 internship:</p>
    <ul class="guide-list">
      <li><strong>Summer before second year</strong>: write your CV and check your degree allows a placement year.</li>
      <li><strong>September to November</strong>: most pharma placements open and close. Apply early: many close when they have enough applicants. UCL's autumn careers fairs run in October.</li>
      <li><strong>December to February</strong>: online tests, interviews and assessment centres for placements. Summer internships start opening.</li>
      <li><strong>March to May</strong>: summer schemes at institutes, smaller companies and UCL departments. UCL's Jobs Market runs in Term 3.</li>
    </ul>
    <p>${cite(['https://www.ucl.ac.uk/study/careers/ucl-careers/resources-and-services/come-event/careers-fairs', 'UCL careers fairs'])} The months below come from this site's records: confirmed dates from company pages, and expected dates (from last year's timing) marked as such.</p>
    <h2>Dates in this cycle</h2>
    <ol class="guide-months">${items}</ol>
    <p><a class="button" href="#/programmes?view=timeline">${icon('calendar')}See the timeline view</a></p>`;
}

function stagesSection() {
  const example = id => PROGRAMMES.find(programme => programme.id === id);
  const examples = ['gsk-data-science-placement-2027', 'haleon-product-development-placement-2027', 'msd-clinical-research-placement-2027', 'pfizer-undergraduate-placements-2027']
    .map(example).filter(Boolean)
    .map(programme => `<li>${programmeLink(programme)}: ${programme.applicationSteps.map(escapeHtml).join(' → ')}.${programme.sourceRemoved ? '' : ` ${link(programme.sourceUrl, 'Source')}`}</li>`).join('');
  return `<p>Big companies run applications in stages, and each one cuts the field. The order varies; here is what each stage usually involves.</p>
    <ol class="guide-stages">
      <li><strong>Online application</strong>: eligibility questions, your grades and sometimes motivation questions. Some companies use their own form instead of a CV.</li>
      <li><strong>Online tests</strong>: numerical, verbal or situational judgement tests, sometimes a game-based assessment. They often arrive within days of applying.</li>
      <li><strong>Video interview</strong>: often one-way, where you record answers to set questions.</li>
      <li><strong>Interview</strong>: with the team you'd join, often including technical questions.</li>
      <li><strong>Assessment centre</strong>: a half or full day of group tasks, a presentation and interviews.</li>
      <li><strong>Offer</strong>: usually conditional on your university approving the placement and your right to work.</li>
    </ol>
    <h2>Real examples from this cycle</h2>
    <ul class="guide-list">${examples}</ul>
    <p>Track each stage with "Add to my applications" on any programme. Your list stays in this browser.</p>`;
}

function visasSection() {
  return `<p>Every company sets its own right-to-work rules, and each programme page here says what the company states. Several say they can't sponsor visas, so check before you apply.</p>
    <h2>On a Student visa</h2>
    <ul class="guide-list">
      <li>A work placement must be an <strong>integral and assessed part of your course</strong>. It can be no longer than one third of the course, or 50% for degree courses at universities with a track record of compliance. ${cite(['https://www.gov.uk/guidance/immigration-rules/appendix-student', 'Immigration Rules: Appendix Student'])}</li>
      <li>Hours on an integral, assessed placement don't count towards your term-time work limit. A placement that isn't part of your course must fit inside your normal work restrictions. ${cite(['https://www.ukcisa.org.uk/student-advice/working/student-work/', 'UKCISA: working as a student'])}</li>
      <li>So if your degree has no placement year, a year-long placement usually isn't possible on a Student visa. Summer internships in the vacation are a different case: check your own visa conditions with your university's student visa team.</li>
    </ul>
    <p>Use the filter "International students eligible (stated)" to see only programmes whose page says international students can apply.</p>
    <p class="guide-note">${icon('globe')}This is general information, not immigration advice.</p>`;
}

const RENDERERS = { placements: placementsSection, ucl: uclSection, timeline: timelineSection, stages: stagesSection, visas: visasSection };

export function renderGuide(sectionKey) {
  const active = GUIDE_SECTIONS.find(section => section.key === sectionKey) || GUIDE_SECTIONS[0];
  const nav = GUIDE_SECTIONS.map(section => `<li><a href="#/programmes/guide/${section.key}"${section.key === active.key ? ' aria-current="page"' : ''}>${escapeHtml(section.title)}</a></li>`).join('');
  const index = GUIDE_SECTIONS.indexOf(active);
  const next = GUIDE_SECTIONS[index + 1];
  return `<div class="container guide">
    <a class="back-link" href="#/programmes">${icon('arrow-left')}All internships & placements</a>
    <header class="page-head">
      <p class="eyebrow">Guide</p>
      <h1 class="display" id="guide-title" tabindex="-1">${escapeHtml(active.title)}</h1>
    </header>
    <div class="guide-layout">
      <nav class="guide-nav" aria-label="Guide sections"><ol>${nav}</ol></nav>
      <article class="guide-body prose">
        ${RENDERERS[active.key]()}
        ${next ? `<p class="guide-next"><a class="button" href="#/programmes/guide/${next.key}">Next: ${escapeHtml(next.title)}${icon('arrow-right')}</a></p>` : ''}
      </article>
    </div>
  </div>`;
}

export const guideTitle = sectionKey => (GUIDE_SECTIONS.find(section => section.key === sectionKey) || GUIDE_SECTIONS[0]).title;
