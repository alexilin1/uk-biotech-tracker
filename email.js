// The email draft a student can send to a company. Plain text, no HTML.

// Descriptions built from records rather than the company's own words
// (see scripts/add-research-companies.mjs). They don't read as a pitch.
const PROJECT_DESCRIPTION = /^UKRI-funded project: (“[^”]*”)/;
const FOCUS_DESCRIPTION = /^Focus: (.*?) \(BIA directory\)/;
export const hasOwnDescription = company => !/^(UKRI-funded project:|Focus:|Registered for )/.test(company.description);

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

export function draftEmail(company, sender) {
  const name = sender.name || '[your name]';
  const course = sender.course || '[your course]';
  const university = sender.uni || '[your university]';
  return `Subject: Student keen to help ${company.name}

Hi ${company.name} team,

I'm ${name}, a ${course} student at ${university}. ${introduction(company)}

I'd love to help in an internship or a short project, for example over the summer or part-time during term. I could support with [lab work / research / data analysis / market research].

Would you be open to a quick 15-minute call? I've attached my CV.

Best wishes,
${name}`;
}
