// Estimates for each company: team size, internship chance, how reliable that
// chance is (confidence), and a potential score. Pure functions, no DOM, so the
// same rules can be checked from Node. The Method page explains every number here.

export const FIELDS = {
  ther: { label: 'Therapeutics', colour: '#3b5bdb' },
  gene: { label: 'Gene & cell therapy', colour: '#d6246e' },
  ai: { label: 'AI & software', colour: '#0c8599' },
  dx: { label: 'Diagnostics', colour: '#e8590c' },
  micro: { label: 'Microbiome', colour: '#5c940d' },
  ind: { label: 'Industrial & agri bio', colour: '#9c6b00' },
  tools: { label: 'Research tools', colour: '#7048e8' },
  other: { label: 'Other', colour: '#868e96' },
};

export const STAGES = ['Early', 'Grant', 'Pre-seed', 'Seed', 'Series A'];
const STAGE_LABELS = { Early: 'Stage not stated', Grant: 'Grant-funded' };
export const stageLabel = stage => STAGE_LABELS[stage] || stage;

// Rates used to turn announced amounts into US dollars: £1 = $1.35 = €1.17.
const USD_PER = { '£': 1.35, '$': 1, '€': 1.35 / 1.17 };
// "Now" for the model: the month the data was compiled.
export const DATA_MONTH = { year: 2026, month: 12 };
// Spend per employee per month (Pillar VC).
export const MONTHLY_SPEND_PER_PERSON = 20000;
export const RUNWAY_MONTHS = { typical: 24, long: 30, short: 18 };
export const TEAM_CAP = { 'Early': 12, 'Grant': 12, 'Pre-seed': 12, 'Seed': 25, 'Series A': 35 };
// Median biotech round by stage in 2026 (AlphaSense), used for the potential score.
export const MEDIAN_ROUND_USD = { 'Seed': 2.8e6, 'Series A': 16e6 };
// Average headcount at fundraise (Carta), shown on the Method page.
export const CARTA_TEAM = { 'Seed': 5.3, 'Series A': 15.6 };

export const INTERN_MIN = 5;
export const INTERN_MAX = 65;
export const CONFIDENCE_MAX = 75;
// Founders confirmed they're open to interns (a live answer on the site).
export const CONFIRMED_OPEN_POINTS = 30;

const UNIVERSITY = /UCL|Cambridge|Oxford|Imperial|King|Manchester|Edinburgh|Glasgow|Bristol|Dundee|Birmingham|Sheffield|Nottingham|Newcastle|Liverpool|Leeds|Bangor|Cardiff|Institute|University|College|MRC/;
const TRACTION = /trial|launched|first product|commercial|patients/i;
// Grant project titles are quoted in descriptions; their wording isn't traction.
const withoutQuotes = text => text.replace(/“[^”]*”/g, '');

// "£1.5M seed" -> 2025000 (US dollars). Returns null when there is no amount.
export function parseAmountUsd(text) {
  const match = String(text).match(/([£$€])\s?([\d.]+)\s*(M|m|k|K)?/);
  if (!match) return null;
  const [, currency, number, unit] = match;
  const multiplier = /k/i.test(unit || '') ? 1e3 : 1e6;
  return Number(number) * multiplier * USD_PER[currency];
}

// Months between a "YYYY-MM" (or "YYYY") date and DATA_MONTH. Null when unknown.
export function monthsSince(date) {
  if (!date) return null;
  const [year, month] = date.split('-').map(Number);
  return (DATA_MONTH.year - year) * 12 + (DATA_MONTH.month - (month || 6));
}

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
}

const amountRaised = company => parseAmountUsd(company.totalRaised) ?? parseAmountUsd(company.latestRound);

// Typical amount raised at each stage in this list, used when a company's amount isn't public.
export function typicalRaisedByStage(companies) {
  const typical = {};
  for (const stage of STAGES) {
    typical[stage] = median(companies
      .filter(company => company.stage === stage)
      .map(amountRaised)
      .filter(amount => amount != null));
  }
  // Companies with no stated stage, or only grants, are treated like pre-seed.
  typical['Early'] = typical['Pre-seed'];
  typical['Grant'] = typical['Pre-seed'];
  return typical;
}

export const isUniversitySpinout = company => UNIVERSITY.test(company.origin);

const sumPoints = parts => parts.reduce((total, part) => total + part.points, 0);

function joinWithAnd(phrases) {
  return phrases.length > 1 ? `${phrases.slice(0, -1).join(', ')} and ${phrases[phrases.length - 1]}` : phrases[0];
}

// opening: a live "open to interns" answer from the company's verified founders
// (from /api/live), or undefined. Only an answer of "yes" that hasn't expired counts.
export const isOpenToInterns = (opening, today = new Date().toISOString().slice(0, 10)) => Boolean(opening?.open && opening.valid_until >= today);

export function estimate(company, typicalRaised, { opening, today } = {}) {
  const raised = amountRaised(company);
  const amountAssumed = raised == null;
  const amountUsed = raised ?? typicalRaised[company.stage];

  // Team size: money raised ÷ (spend per person × runway), between 2 and the stage cap.
  const teamCap = TEAM_CAP[company.stage];
  const clampTeam = size => Math.max(2, Math.min(teamCap, size));
  const teamFor = months => clampTeam(Math.round(amountUsed / (MONTHLY_SPEND_PER_PERSON * months)));
  const team = {
    cap: teamCap,
    mid: teamFor(RUNWAY_MONTHS.typical),
    low: teamFor(RUNWAY_MONTHS.long),
    high: teamFor(RUNWAY_MONTHS.short),
    known: company.teamSize ? parseInt(company.teamSize, 10) : null,
  };

  // Internship chance: a base set by team size, plus or minus a few signals.
  const size = team.known ?? team.mid;
  const monthsAgo = monthsSince(company.roundDate);
  const fundedRecently = monthsAgo != null && monthsAgo <= 12;
  const fundingIsOld = monthsAgo != null && monthsAgo > 24;
  const spinout = isUniversitySpinout(company);
  const internFactors = [{
    key: 'team',
    label: `Team of about ${size}`,
    points: size >= 20 ? 38 : size >= 10 ? 28 : size >= 5 ? 18 : 10,
  }];
  if (company.hiringSignal) internFactors.push({ key: 'hiring', label: 'Public hiring or growth signal', points: 15 });
  if (fundedRecently) internFactors.push({ key: 'recent', label: 'Funded in the last 12 months', points: 10 });
  if (spinout) internFactors.push({ key: 'spinout', label: 'University spinout', points: 5 });
  if (fundingIsOld) internFactors.push({ key: 'old', label: 'Last funding over two years ago', points: -5 });
  const confirmedOpen = isOpenToInterns(opening, today);
  if (confirmedOpen) internFactors.push({ key: 'open', label: 'Open to interns, confirmed by the founders', points: CONFIRMED_OPEN_POINTS });
  const internTotal = sumPoints(internFactors);
  const internChance = Math.max(INTERN_MIN, Math.min(INTERN_MAX, internTotal));

  const reasons = [team.known != null ? `a published team of ${company.teamSize}` : `an estimated team of about ${team.mid}`];
  if (company.hiringSignal) reasons.push(company.hiringSignal.charAt(0).toLowerCase() + company.hiringSignal.slice(1));
  if (fundedRecently) {
    reasons.push(company.roundDate.includes('-')
      ? `funding ${monthsAgo <= 1 ? 'in the last month' : `${monthsAgo} months ago`}`
      : `funding in ${company.roundDate}`);
  } else if (fundingIsOld) {
    reasons.push('no funding news for over two years');
  } else if (monthsAgo == null) {
    reasons.push('no published funding date');
  }
  if (spinout) reasons.push('a university spinout, close to students');
  if (confirmedOpen) reasons.unshift('founders who have confirmed they’re open to interns');

  // Confidence: how much published information the estimate rests on.
  const dateKnown = company.roundDate.includes('-') ? 20 : company.roundDate ? 10 : 0;
  const confidenceParts = [
    { key: 'base', label: 'Starting point (benchmark-based model)', points: 10, max: 10 },
    { key: 'amount', label: 'Funding amount published', points: raised != null ? 25 : 0, max: 25 },
    { key: 'date', label: 'Funding date published', points: dateKnown, max: 20 },
    { key: 'team', label: 'Team size published', points: team.known != null ? 25 : 0, max: 25 },
    { key: 'hiring', label: 'Hiring or growth news published', points: company.hiringSignal ? 15 : 0, max: 15 },
    { key: 'founded', label: 'Founding year published', points: company.founded ? 5 : 0, max: 5 },
  ];
  const confidence = Math.min(CONFIDENCE_MAX, sumPoints(confidenceParts));
  const confidenceLabel = confidence >= 60 ? 'high' : confidence >= 40 ? 'medium' : 'low';
  // Lower confidence widens the likely range instead of lowering the chance.
  const halfWidth = Math.round((100 - confidence) / 100 * 30);
  const internLow = Math.max(2, internChance - halfWidth);
  const internHigh = Math.min(80, internChance + halfWidth);

  // Potential: public signals of momentum, out of 100.
  const stageMedian = MEDIAN_ROUND_USD[company.stage] ?? typicalRaised['Pre-seed'];
  const latest = parseAmountUsd(company.latestRound) ?? raised;
  const roundRatio = latest != null ? latest / stageMedian : null;
  const total = parseAmountUsd(company.totalRaised);
  const round = parseAmountUsd(company.latestRound);
  const severalRounds = total != null && round != null && total > round * 1.05;
  const investorCount = company.investors ? company.investors.split(',').length : 0;
  const potentialParts = [
    {
      key: 'size', label: 'Round size vs stage median', max: 30,
      points: roundRatio == null ? 10 : roundRatio >= 2 ? 30 : roundRatio >= 1 ? 22 : roundRatio >= .5 ? 14 : 8,
    },
    {
      key: 'recency', label: 'How recent the funding is', max: 25,
      points: monthsAgo == null ? 8 : monthsAgo <= 6 ? 25 : monthsAgo <= 12 ? 20 : monthsAgo <= 24 ? 12 : 5,
    },
    { key: 'rounds', label: 'More than one round', max: 10, points: severalRounds ? 10 : 0 },
    {
      key: 'traction', label: 'Product launch or clinical trial', max: 10,
      points: TRACTION.test(withoutQuotes(`${company.description} ${company.latestRound} ${company.hiringSignal}`)) ? 10 : 0,
    },
    { key: 'hiring', label: 'Hiring or team growth', max: 10, points: company.hiringSignal ? 10 : 0 },
    {
      key: 'investors', label: 'Named investors', max: 15,
      points: investorCount >= 3 ? 15 : investorCount === 2 ? 10 : investorCount === 1 ? 6 : 2,
    },
  ];

  return {
    raised,
    amountAssumed,
    amountUsed,
    team,
    internChance,
    internTotal,
    confirmedOpen,
    internFactors,
    internReason: joinWithAnd(reasons),
    internLow,
    internHigh,
    confidence,
    confidenceLabel,
    confidenceParts,
    potential: sumPoints(potentialParts),
    potentialParts,
  };
}
