// The Outreach coach's rules, in one place so they can be tuned without
// touching the code. outreach.js applies them; the guide page (#/outreach)
// explains them and cites where each comes from.
//
// Templates use {placeholders}, filled in by outreach.js:
//   {company} {first} {last} {greetingName} {programme} {event} {university}
//   {group} {tech} {courseShort} {timing}

// Word bands for the body of a first email (greeting and sign-off included).
export const LENGTH = {
  greenMin: 50,
  greenMax: 120,
  amberMax: 150, // 121–150 is amber; over 150 is red
  followUpMax: 60, // follow-ups stay under this
};

export const SUBJECT = {
  minWords: 2,
  maxWords: 6,
  // Never used as a subject (compared in lower case, anywhere in the subject).
  banned: ['internship application', 'application for internship', 'job application', 'cv attached', 'urgent', 'opportunity'],
};

// Phrases that make an email read as a template. Each has a short tip shown
// when it is found. Compared in lower case.
export const BANNED_PHRASES = [
  { phrase: 'dear sir', tip: 'Use their name: “Hi Anna,” or “Dear Dr Patel,”.' },
  { phrase: 'dear madam', tip: 'Use their name: “Hi Anna,” or “Dear Dr Patel,”.' },
  { phrase: 'to whom it may concern', tip: 'Use their name, or “Hi {company} team,”.' },
  { phrase: 'i am writing to', tip: 'Start with something about them, not with what you’re doing.' },
  { phrase: "i'm writing to", tip: 'Start with something about them, not with what you’re doing.' },
  { phrase: 'i hope this email finds you well', tip: 'Cut it: open with the specific thing you noticed.' },
  { phrase: 'hope this finds you well', tip: 'Cut it: open with the specific thing you noticed.' },
  { phrase: 'just bumping', tip: 'Give a new angle instead of “bumping”.' },
  { phrase: 'just following up', tip: 'Give a new angle instead of “just following up”.' },
  { phrase: 'please find attached', tip: 'Don’t attach anything to a first email: offer to send your CV.' },
  { phrase: 'to whom', tip: 'Use their name.' },
  { phrase: 'passionate about', tip: 'Show it with one specific detail instead of saying it.' },
  { phrase: 'any opportunity', tip: 'Ask for one concrete, small thing.' },
];

// Asking for a meeting slot in a first email. Counted as banned phrases,
// except in the advice variant (15 minutes of advice is the whole ask) and
// in a reply (they've already answered).
export const CALL_ASKS = ['hop on a call', 'jump on a call', 'schedule a call', 'book a call', 'calendly', 'a quick call', '15-minute call', '15 minute call', 'call this week', 'zoom call', 'teams call'];

// Mentions of attachments (a first email offers the CV instead).
export const ATTACHMENT_WORDS = ['attached', 'attachment', 'attaching', 'enclosed', 'please find'];

// Openers that say nothing specific about the company.
export const GENERIC_OPENERS = ['your company', 'your exciting work', 'your amazing work', 'your work is interesting', 'really interesting company', 'innovative company', 'great company'];

// The student's "One specific thing I noticed" must have at least this many words.
export const OPENER_MIN_WORDS = 6;

// What the student can offer: the work matched to the company's field
// (keys are the fields in model.js), as a phrase that follows "help with".
export const OFFERS = {
  lab: {
    label: 'Lab support',
    work: {
      ther: 'cell culture, assays and sample prep',
      gene: 'cell culture, cloning and PCR',
      ai: 'generating and checking the lab data your models learn from',
      dx: 'running and validating assays',
      micro: 'culturing and characterising strains',
      ind: 'strain work, fermentation runs and bench assays',
      tools: 'testing and validating your kits at the bench',
      other: 'bench work and sample prep',
    },
  },
  data: {
    label: 'Data analysis',
    work: {
      ther: 'analysing screening and assay data in Python or R',
      gene: 'sequence analysis and NGS data',
      ai: 'cleaning datasets and benchmarking models in Python',
      dx: 'analysing validation data and test performance',
      micro: 'analysing sequencing and microbiome data',
      ind: 'analysing process and fermentation data',
      tools: 'analysing instrument output and writing small scripts',
      other: 'data analysis in Python or R',
    },
  },
  research: {
    label: 'Literature & market research',
    work: {
      ther: 'a literature and competitor review for your lead programme',
      gene: 'a literature review and competitor map in gene and cell therapy',
      ai: 'a literature review of methods and a map of who else is building them',
      dx: 'a literature review and a map of NHS pathways for your test',
      micro: 'a literature review and the regulatory landscape for microbiome products',
      ind: 'a literature review and competitor analysis',
      tools: 'a literature review and competitor analysis',
      other: 'a literature review and competitor analysis',
    },
  },
  business: {
    label: 'Business & strategy',
    work: {
      ther: 'mapping partners, competitors and patient numbers',
      gene: 'mapping the partnering landscape',
      ai: 'market sizing and customer interviews with pharma teams',
      dx: 'market research on NHS buyers and reimbursement',
      micro: 'market sizing and customer research',
      ind: 'market sizing and customer research',
      tools: 'customer research among labs',
      other: 'market research and grant research',
    },
  },
};

// The profile's skills (bt-profile) that pick a default offer, first match wins.
export const OFFER_FROM_SKILLS = [['wet-lab', 'lab'], ['cell-culture', 'lab'], ['molecular-biology', 'lab'], ['chemistry', 'lab'], ['data-python', 'data'], ['ai-ml', 'data'], ['business', 'business'], ['communication', 'research']];

export const TIMINGS = [
  { key: 'summer', text: 'for 4–8 weeks this summer' },
  { key: 'term', text: 'part-time during term' },
  { key: 'year', text: 'for a 12-month placement year' },
  { key: 'flexible', text: 'whenever suits you' },
];

// The profile's year (bt-profile) as it reads in "I'm Alex, {phrase}".
export const YEAR_PHRASES = {
  first: 'a 1st-year {course} student',
  second: 'a 2nd-year {course} student',
  final: 'a final-year {course} student',
  masters: 'a {course} Master’s student',
  phd: 'a {course} PhD student',
  graduate: 'a recent {course} graduate',
  '': 'a {course} student',
};

// The profile's course key -> a short name for the course.
export const COURSE_NAMES = { biology: 'Biology', biochem: 'Biochemistry', chemistry: 'Chemistry', data: 'Data Science', engineering: 'Engineering', other: '' };

// A short name for each field, for "question about {tech}" when the
// company's description doesn't give a usable phrase.
export const FIELD_TECH = {
  ther: 'your drug programme', gene: 'your gene therapy', ai: 'your models', dx: 'your diagnostic',
  micro: 'your microbiome work', ind: 'your bioprocess', tools: 'your platform', other: 'your work',
};

export const TONES = {
  warm: { label: 'Warm', greeting: 'Hi {first},', teamGreeting: 'Hi {company} team,', signOff: 'Best wishes,' },
  formal: { label: 'Formal', greeting: 'Dear {greetingName},', teamGreeting: 'Dear {company} team,', signOff: 'Kind regards,' },
};

// Who to write to, shown beside the recipient picker.
export const ROLE_GUIDANCE = {
  startup: 'At a small startup, write to the founder or CEO, or to the CSO or head of research for lab work. One person, not several on the same day.',
  directors: 'These are directors from Companies House: they can include investors and board members. Check the company’s team page or LinkedIn to see who the founders are.',
  none: 'No named founders in public sources yet. Write to the general address on their website and ask them to forward it.',
  bigco: 'At a big company, apply through the official route first. Then write to the early-careers team or the named recruiter with one specific question.',
};

// The variants. Each has its own subjects, question and checks. `checks`
// lists which checklist rules apply (see CHECKS in outreach.js).
export const VARIANTS = {
  founder: {
    label: 'Startup founder',
    hint: 'The default: a short, researched email to a founder about a small project.',
    subjects: ['{company} + a {courseShort} student', 'summer help at {company}?', 'question about {tech}'],
    subjectStyles: ['intro', 'offer', 'question'],
    question: 'Would you consider a student for something like this?',
    checks: ['opener', 'question', 'length', 'proof', 'placeholders', 'banned', 'noAttachment', 'name', 'subject'],
  },
  spinout: {
    label: 'Academic spinout / lab',
    hint: 'For a university spinout: mention the group the company came from.',
    subjects: ['{company} + a {courseShort} student', 'help with {tech}?', 'question about {tech}'],
    subjectStyles: ['intro', 'offer', 'question'],
    question: 'Would your team consider a student for something like this?',
    checks: ['opener', 'group', 'question', 'length', 'proof', 'placeholders', 'banned', 'noAttachment', 'name', 'subject'],
  },
  bigco: {
    label: 'Big company (after applying)',
    hint: 'Only after you’ve applied through the official route: one specific question for the named recruiter.',
    subjects: ['question about {programme}', '{programme}: quick question', 'my {programme} application'],
    subjectStyles: ['question', 'question', 'application'],
    question: '',
    checks: ['applied', 'ownQuestion', 'question', 'length', 'placeholders', 'banned', 'noAttachment', 'name', 'subject'],
  },
  advice: {
    label: 'Advice chat',
    hint: 'Asking for 15 minutes of advice, not a job.',
    subjects: ['advice from a {courseShort} student', 'your path into {company}', 'quick advice question'],
    subjectStyles: ['advice', 'personal', 'question'],
    question: 'Would you have 15 minutes in the next few weeks to share some advice?',
    checks: ['opener', 'question', 'length', 'placeholders', 'banned', 'noAttachment', 'noJobAsk', 'name', 'subject'],
    allowCallAsk: true,
  },
  event: {
    label: 'Met at an event',
    hint: 'After you spoke to someone at an event: remind them where, then one small ask.',
    subjects: ['great to meet at {event}', 'following up from {event}', '{company} + {event}'],
    subjectStyles: ['event', 'event', 'event'],
    question: 'Would you consider a student for something like this?',
    checks: ['event', 'question', 'length', 'proof', 'placeholders', 'banned', 'noAttachment', 'name', 'subject'],
  },
  reply: {
    label: 'Reply to their reply',
    hint: 'They wrote back: thank them, confirm next steps, share your CV and availability.',
    subjects: ['Re: {original}'],
    subjectStyles: ['reply'],
    question: 'What would be the best next step from here?',
    checks: ['thanks', 'availability', 'question', 'length', 'placeholders', 'banned', 'name'],
    allowCallAsk: true,
    allowAttachment: true,
  },
};

export const DEFAULT_VARIANT = 'founder';
export const PROGRAMME_VARIANTS = ['bigco', 'advice', 'event', 'reply'];

// Follow-ups (same thread) and when to switch channel.
export const FOLLOW_UPS = {
  firstAfterDays: 7,
  secondAfterDays: 14, // after the first follow-up (21 days after the email)
  max: 2,
  switchAfterDays: 7, // after the second follow-up with no reply: try another channel
};

export const LINKEDIN_NOTE_MAX = 300;

// What kind of subject line was used, for the personal stats.
export const SUBJECT_STYLE_LABELS = {
  intro: 'Introduction (“{company} + a student”)',
  offer: 'Offer of help (“summer help at …?”)',
  question: 'Question (“question about …”)',
  application: 'Your application',
  advice: 'Asking for advice',
  personal: 'Their path',
  event: 'Where you met',
  reply: 'Reply in the thread',
  own: 'Your own subject',
};

// Follow-up #1 brings one new angle, never "just bumping this".
// `needs` is a company field that must be set for the angle to be offered.
export const FOLLOW_UP_ANGLES = {
  idea: {
    label: 'A small idea',
    text: '[One concrete idea: a small analysis, literature review or experiment you could do in your first week.]',
  },
  update: {
    label: 'Something new you’ve done',
    text: '[Something you’ve done since you wrote, with a link to it.]',
  },
  hiring: {
    label: 'They’re growing',
    needs: 'hiringSignal',
    text: 'with your team growing, I could take on a small, well-defined project and free up time for your scientists.',
  },
};

// Their reply stops the sequence. Each outcome sets the tracker status and,
// where it fits, the outcome to suggest in the anonymous report.
export const REPLY_OUTCOMES = [
  { key: 'call', label: 'They suggested a call or interview', status: 'call', report: 'call' },
  { key: 'offer', label: 'They offered a project or internship', status: 'offer', report: 'internship' },
  { key: 'more', label: 'They asked for more (CV, dates, details)', status: 'replied', report: '' },
  { key: 'not_now', label: 'Not now, maybe later', status: 'replied', report: 'not_now' },
  { key: 'no', label: 'No, thank you', status: 'no', report: 'not_now' },
];
