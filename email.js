// The email draft a student can send to a company. Plain text, no HTML.
// The draft depends on what the student offers (OFFERS), the company's field
// and description, and the student's own one-line hook.

// Descriptions built from records rather than the company's own words
// (see scripts/add-research-companies.mjs). They don't read as a pitch.
const PROJECT_DESCRIPTION = /^UKRI-funded project: (“[^”]*”)/;
const FOCUS_DESCRIPTION = /^Focus: (.*?) \(BIA directory\)/;
export const hasOwnDescription = company => !/^(UKRI-funded project:|Focus:|Registered for )/.test(company.description);

// What the student can offer. Each has work that suits each field, a subject
// line and an example hook, shown in brackets until the student writes theirs.
export const OFFERS = {
  lab: {
    label: 'Lab work',
    subject: 'offering lab support',
    hookExample: 'One line on your lab experience, e.g. I used qPCR and cell culture in my final-year project',
    work: {
      ther: 'cell culture, assays and sample prep for your drug programmes',
      gene: 'cell culture, cloning and PCR for your gene and cell therapy work',
      ai: 'generating and checking the lab data your models learn from',
      dx: 'running and validating assays as you develop your tests',
      micro: 'culturing and characterising the microbes you work with',
      ind: 'strain work, fermentation runs and bench assays',
      tools: 'testing and validating your instruments and kits at the bench',
      other: 'bench work, sample prep and keeping the lab running',
    },
  },
  data: {
    label: 'Data & computational',
    subject: 'offering data analysis help',
    hookExample: 'One line on your data skills, e.g. I analysed RNA-seq data in Python for a module project',
    work: {
      ther: 'analysing screening and assay data in Python or R',
      gene: 'sequence analysis and making sense of NGS data',
      ai: 'cleaning datasets, benchmarking models and writing Python',
      dx: 'analysing validation data and test performance',
      micro: 'analysing sequencing and microbiome data',
      ind: 'analysing process and fermentation data',
      tools: 'analysing instrument output and writing small scripts and tools',
      other: 'data analysis in Python or R and tidy reporting',
    },
  },
  business: {
    label: 'Business & market research',
    subject: 'offering market research help',
    hookExample: 'One line on your business experience, e.g. I wrote a market report for my university biotech society',
    work: {
      ther: 'mapping competitors, partners and patient populations',
      gene: 'mapping the competitor and partnering landscape in gene and cell therapy',
      ai: 'market sizing and customer research among pharma and biotech teams',
      dx: 'market research on NHS pathways, buyers and reimbursement',
      micro: 'market research and the regulatory landscape for microbiome products',
      ind: 'market sizing, customer research and competitor analysis',
      tools: 'customer research among labs and competitor analysis',
      other: 'market research, competitor analysis and grant research',
    },
  },
  general: {
    label: 'General',
    subject: '',
    hookExample: 'One line on something relevant you have done',
    work: {},
  },
};

export const DEFAULT_OFFER = 'general';
export const HOOK_MAX_LENGTH = 140;

function introduction(company) {
  if (hasOwnDescription(company)) {
    return `I came across ${company.name} through your recent funding news and was excited by what you're building: ${company.description}.`;
  }
  const project = company.description.match(PROJECT_DESCRIPTION);
  const focus = company.description.match(FOCUS_DESCRIPTION);
  const interest = project ? ` and was interested in your UKRI-funded project, ${project[1]}`
    : focus ? ` and was interested in your work in ${focus[1]}` : '';
  return `I came across ${company.name} while looking into early-stage UK biotech companies${interest}.`;
}

// "i built a model to count cells" -> "I built a model to count cells."
export function hookSentence(hook, offer) {
  const text = (hook || '').trim().slice(0, HOOK_MAX_LENGTH).replace(/[.!\s]+$/, '');
  if (!text) return `[${offer.hookExample}.]`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function offerParagraph(company, offerKey) {
  if (offerKey === 'general' || !OFFERS[offerKey]) {
    return `I'd love to help in an internship or a short project, for example over the summer or part-time during term. I could support with [lab work / research / data analysis / market research].`;
  }
  const work = OFFERS[offerKey].work[company.field] || OFFERS[offerKey].work.other;
  return `I'd love to help in an internship or a short project, over the summer or part-time during term, for example with ${work}.`;
}

function subject(company, sender, offerKey) {
  const offer = OFFERS[offerKey];
  if (!offer || !offer.subject) return `Student keen to help ${company.name}`;
  const who = sender.course ? `${sender.course} student` : 'Student';
  return `${who} ${offer.subject} to ${company.name}`;
}

export function draftEmail(company, sender) {
  const offerKey = OFFERS[sender.offer] ? sender.offer : DEFAULT_OFFER;
  const name = sender.name || '[your name]';
  const course = sender.course || '[your course]';
  const university = sender.uni || '[your university]';
  return `Subject: ${subject(company, sender, offerKey)}

Hi ${company.name} team,

I'm ${name}, a ${course} student at ${university}. ${introduction(company)} ${hookSentence(sender.hook, OFFERS[offerKey])}

${offerParagraph(company, offerKey)}

Would you be open to a quick 15-minute call? I've attached my CV.

Best wishes,
${name}`;
}

// Words in the draft, not counting the subject line.
export const wordCount = draft => draft.replace(/^Subject:.*\n/, '').split(/\s+/).filter(Boolean).length;
