// The curated data, read on the server from the same files the site uses.

import { COMPANIES } from '../../data.js';
import { PROGRAMMES } from '../../programmes.js';

export { COMPANIES, PROGRAMMES };
export const COMPANY_SLUGS = new Set(COMPANIES.map(company => company.slug));
export const PROGRAMME_IDS = new Set(PROGRAMMES.map(programme => programme.id));
export const companyBySlug = slug => COMPANIES.find(company => company.slug === slug) || null;

// "https://www.octopath.ai/x" -> "octopath.ai"
export function siteDomain(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}
