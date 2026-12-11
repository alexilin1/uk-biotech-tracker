// "Export view": the companies on screen as CSV rows, one column per thing the list shows.

import { FIELDS, stageLabel } from './model.js';

export const EXPORT_COLUMNS = [
  'Company', 'Description', 'Field', 'City', 'Region', 'Founded', 'Stage', 'Latest round', 'Round date', 'Investors',
  'University or institute', 'Internship chance (%)', 'Likely low (%)', 'Likely high (%)', 'Potential (0-100)',
  'Confidence (0-100)', 'Hiring signal', 'Website', 'Careers page', 'LinkedIn', 'Profile', 'Source',
];

// siteUrl: the page's address, for each company's profile link.
export function companyCsvRows(companies, siteUrl) {
  return [
    EXPORT_COLUMNS,
    ...companies.map(company => {
      const { estimate } = company;
      return [
        company.name, company.description, FIELDS[company.field]?.label || '', company.city, company.region, company.founded,
        stageLabel(company.stage), company.latestRound, company.roundDate, company.investors, company.origin,
        estimate.internChance, estimate.internLow, estimate.internHigh, estimate.potential, estimate.confidence,
        company.hiringSignal, company.website, company.careersUrl, company.linkedin, `${siteUrl}#/company/${company.slug}`, company.sourceUrl,
      ];
    }),
  ];
}
