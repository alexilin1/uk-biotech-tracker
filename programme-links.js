// Links between the two sections: startups in data.js that an organisation with
// programmes has invested in or spun out, taken only from what data.js already
// says (the investors and origin fields). Nothing is inferred beyond a name match.

// Other names an organisation appears under in data.js.
const ALIASES = {
  'francis-crick-institute': ['Francis Crick Institute'],
  gsk: ['GSK', 'GlaxoSmithKline'],
  'johnson-johnson': ['Johnson & Johnson', 'Janssen', 'JJDC'],
  msd: ['MSD', 'Merck Sharp & Dohme'],
  'eli-lilly': ['Eli Lilly', 'Lilly'],
  'procter-gamble': ['Procter & Gamble', 'P&G'],
};

const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function namePattern(company) {
  const names = ALIASES[company.slug] || [company.name];
  return new RegExp(`(^|[^\\p{L}])(${names.map(escapeRegex).join('|')})(?=$|[^\\p{L}])`, 'u');
}

// [{ company (startup), relation }] for one programme organisation.
export function linkedStartups(company, startups) {
  const pattern = namePattern(company);
  const links = [];
  for (const startup of startups) {
    if (pattern.test(startup.investors || '')) {
      links.push({ startup, relation: `${company.name} is named among the investors in its latest round (${startup.latestRound || 'round not stated'}).` });
    } else if (pattern.test(startup.origin || '')) {
      links.push({ startup, relation: `Origin: ${startup.origin}.` });
    }
  }
  return links;
}
