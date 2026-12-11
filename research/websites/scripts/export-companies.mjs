// Writes research/websites/work/companies.json from data.js, in data order.
// Usage (from the repository root): node research/websites/scripts/export-companies.mjs
import { writeFileSync } from 'node:fs';
import { COMPANIES } from '../../../data.js';

writeFileSync(new URL('../work/companies.json', import.meta.url), JSON.stringify(COMPANIES, null, 1));
console.log(`${COMPANIES.length} companies`);
