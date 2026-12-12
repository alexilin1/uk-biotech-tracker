// "Is this your company?": deciding whether a claim can be verified at once.
// Pure functions, shared by /api/founder and the tests.
//
// A claim is verified automatically ONLY when the signed-in email's domain is
// the company's confirmed website domain (or a subdomain of it) and that domain
// belongs to the company alone. Everything else goes to an admin as "manual
// check needed", with the reason, which the founder sees too.

import { siteDomain } from './site-data.js';

// Free and personal email providers: anyone can get an address there.
export const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'outlook.co.uk', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'live.co.uk',
  'msn.com', 'yahoo.com', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com',
  'aol.co.uk', 'proton.me', 'protonmail.com', 'protonmail.ch', 'pm.me', 'gmx.com', 'gmx.co.uk', 'gmx.net', 'mail.com',
  'zoho.com', 'zohomail.eu', 'yandex.com', 'fastmail.com', 'fastmail.fm', 'hey.com', 'tutanota.com', 'tuta.io',
  'btinternet.com', 'sky.com', 'virginmedia.com', 'talktalk.net', 'ntlworld.com', 'blueyonder.co.uk', 'tiscali.co.uk',
  'qq.com', '163.com', '126.com', 'mail.ru', 'web.de', 'orange.fr', 'free.fr', 'libero.it',
]);

// Website domains many organisations or people share: universities, the NHS,
// government and site builders. A match there proves nothing about the company.
const SHARED_SITE = /(^|\.)(ac\.uk|nhs\.uk|nhs\.net|gov\.uk|edu|github\.io|gitlab\.io|wixsite\.com|wix\.com|webflow\.io|squarespace\.com|notion\.site|carrd\.co|vercel\.app|netlify\.app|herokuapp\.com|wordpress\.com|blogspot\.com|weebly\.com|godaddysites\.com|framer\.website|framer\.ai|sites\.google\.com|google\.com|linktr\.ee|substack\.com|medium\.com|linkedin\.com|carrd\.com|hubspotpagebuilder\.com|strikingly\.com|site123\.me)$/;

export const emailDomain = email => String(email || '').toLowerCase().split('@')[1] || '';

// { status: 'verified' | 'pending', note } for a signed-in email and a company from data.js.
export function claimDecision(email, company, companies = []) {
  const domain = emailDomain(email);
  const website = company?.website && company?.websiteSource ? siteDomain(company.website) : '';
  if (!domain) return { status: 'pending', note: 'Manual check needed: no email address on the account.' };
  if (FREE_EMAIL_DOMAINS.has(domain)) return { status: 'pending', note: `Manual check needed: ${domain} is a personal email provider, so it can’t prove you work at the company.` };
  if (!website) return { status: 'pending', note: 'Manual check needed: we haven’t confirmed this company’s website yet, so there’s no domain to match.' };
  if (SHARED_SITE.test(website)) return { status: 'pending', note: `Manual check needed: the website is on a shared domain (${website}).` };
  const sharedWith = companies.filter(other => other.slug !== company.slug && other.website && siteDomain(other.website) === website);
  if (sharedWith.length) return { status: 'pending', note: `Manual check needed: another company on the site uses ${website}.` };
  if (domain === website || domain.endsWith(`.${website}`)) return { status: 'verified', note: `Verified automatically: your email domain matches the company website (${website}).` };
  return { status: 'pending', note: `Manual check needed: your email domain (${domain}) doesn’t match the company website (${website}).` };
}

// The last day an "open to interns" answer may run to: 6 months from today.
export function latestValidUntil(today = new Date()) {
  const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 6, today.getUTCDate()));
  // 31 Aug + 6 months is "31 Feb": step back to the last day of February.
  if (date.getUTCDate() !== today.getUTCDate()) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}
