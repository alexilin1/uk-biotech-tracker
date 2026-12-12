// The company facts a verified founder can propose changing ("Manage company"),
// shared by the form, the server check and scripts/apply-updates.mjs. Each
// change needs a public source link; links go in through their own source field.

export const FOUNDER_FIELDS = {
  description: { label: 'What the company does', max: 220 },
  city: { label: 'City', max: 60 },
  website: { label: 'Website', url: true, sourceField: 'websiteSource' },
  careersUrl: { label: 'Careers page', url: true, sourceField: 'careersSource' },
  linkedin: { label: 'LinkedIn company page', url: true, sourceField: 'linkedinSource' },
  teamSize: { label: 'Team size', max: 30 },
  founded: { label: 'Year founded', max: 4 },
  hiringSignal: { label: 'Hiring or team news', max: 220 },
  latestRound: { label: 'Latest round', max: 120 },
  roundDate: { label: 'Date of latest round (YYYY-MM)', max: 7 },
  totalRaised: { label: 'Total raised', max: 60 },
};
