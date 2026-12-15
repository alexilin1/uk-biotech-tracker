// Agent 1: public applicant-tracking-system (ATS) job boards. Each board has
// a documented public endpoint meant for employers' own careers pages; we read
// those, never the HTML job pages.
//
//   detectBoards(html, pageUrl) -> [{ ats, token }]   links found on a careers page
//   boardEndpoint(ats, token)   -> the public JSON (or RSS) URL
//   parseBoard(ats, token, data) -> [{ sourceJobId, title, locations, text,
//                                      applyUrl, sourceUrl, closesDate, pay }]
//
// `text` is the advert's text, used only to classify and to pull stated facts.
// It is never stored or shown.

import { htmlToText, decodeEntities, parseDate } from './text.mjs';

export const ATS = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee', 'teamtailor'];

const PATTERNS = [
  ['greenhouse', /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=)?([a-z0-9_-]+)/gi],
  ['greenhouse', /greenhouse\.io\/embed\/job_board(?:\/js)?\?for=([a-z0-9_-]+)/gi],
  ['lever', /jobs\.(?:eu\.)?lever\.co\/([a-z0-9_.-]+)/gi],
  ['ashby', /jobs\.ashbyhq\.com\/([a-z0-9_.%-]+)/gi],
  ['smartrecruiters', /(?:jobs|careers)\.smartrecruiters\.com\/([a-z0-9_-]+)/gi],
  ['workable', /apply\.workable\.com\/([a-z0-9_-]+)/gi],
  ['recruitee', /\b([a-z0-9-]+)\.recruitee\.com/gi],
  ['teamtailor', /\b([a-z0-9-]+)\.teamtailor\.com/gi],
];

// Path segments that look like tokens but aren't.
const NOT_TOKENS = new Set(['embed', 'api', 'v1', 'js', 'jobs', 'job', 'static', 'assets', 'www', 'app', 'careers', 'oneclick-ui', 'widget', 'j', 'api-docs', 'support', 'help', 'images', 'cdn']);

export function detectBoards(html, pageUrl = '') {
  const haystack = `${pageUrl}\n${decodeEntities(html || '').replace(/\\\//g, '/')}`;
  const found = new Map();
  for (const [ats, pattern] of PATTERNS) {
    for (const match of haystack.matchAll(pattern)) {
      const token = decodeURIComponent(match[1]).replace(/[.]+$/, '');
      if (!token || NOT_TOKENS.has(token.toLowerCase())) continue;
      const eu = ats === 'lever' && /jobs\.eu\.lever\.co/i.test(match[0]);
      const key = `${ats}:${token.toLowerCase()}`;
      if (!found.has(key)) found.set(key, { ats, token: ats === 'smartrecruiters' || ats === 'ashby' ? token : token.toLowerCase(), ...(eu ? { region: 'eu' } : {}) });
    }
  }
  return [...found.values()];
}

export function boardEndpoint({ ats, token, region }) {
  const t = encodeURIComponent(token);
  switch (ats) {
    case 'greenhouse': return `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`;
    case 'lever': return `https://api.${region === 'eu' ? 'eu.' : ''}lever.co/v0/postings/${t}?mode=json`;
    case 'ashby': return `https://api.ashbyhq.com/posting-api/job-board/${t}?includeCompensation=true`;
    case 'smartrecruiters': return `https://api.smartrecruiters.com/v1/companies/${t}/postings?limit=100`;
    case 'workable': return `https://apply.workable.com/api/v1/widget/accounts/${t}?details=true`;
    case 'recruitee': return `https://${t}.recruitee.com/api/offers/`;
    case 'teamtailor': return `https://${t}.teamtailor.com/jobs.rss`;
    default: throw new Error(`Unknown ATS ${ats}`);
  }
}

export const boardType = ats => (ats === 'teamtailor' ? 'text' : 'json');

const list = value => (Array.isArray(value) ? value : []);
const clean = value => decodeEntities(String(value || '')).replace(/\s+/g, ' ').trim();
const uniq = values => [...new Set(values.map(clean).filter(Boolean))];

// One job per id, with every location it was listed under.
function mergeByJobId(jobs) {
  const byId = new Map();
  for (const job of jobs) {
    const seen = byId.get(job.sourceJobId);
    if (seen) seen.locations = uniq([...seen.locations, ...job.locations]);
    else byId.set(job.sourceJobId, job);
  }
  return [...byId.values()];
}

export function parseBoard({ ats, token }, data) {
  switch (ats) {
    case 'greenhouse':
      return list(data?.jobs).map(job => ({
        sourceJobId: `${token}:${job.id}`,
        title: clean(job.title),
        locations: uniq([job.location?.name, ...list(job.offices).map(office => office.location || office.name)]),
        text: htmlToText(decodeEntities(job.content || '')),
        applyUrl: job.absolute_url || '',
        sourceUrl: job.absolute_url || '',
      }));
    case 'lever':
      return list(data).map(job => ({
        sourceJobId: `${token}:${job.id}`,
        title: clean(job.text),
        locations: uniq([job.categories?.location, ...list(job.categories?.allLocations)]),
        country: job.country || '',
        text: [job.descriptionPlain, ...list(job.lists).map(item => `${item.text}\n${htmlToText(item.content)}`), job.additionalPlain, job.categories?.commitment].filter(Boolean).join('\n'),
        applyUrl: job.applyUrl || job.hostedUrl || '',
        sourceUrl: job.hostedUrl || '',
      }));
    case 'ashby':
      return list(data?.jobs).filter(job => job.isListed !== false).map(job => ({
        sourceJobId: `${token}:${job.id}`,
        title: clean(job.title),
        locations: uniq([job.location, ...list(job.secondaryLocations).map(item => item.location), job.address?.postalAddress?.addressCountry]),
        text: [job.descriptionPlain || htmlToText(job.descriptionHtml), job.employmentType].filter(Boolean).join('\n'),
        pay: clean(job.compensation?.compensationTierSummary || ''),
        applyUrl: job.applyUrl || job.jobUrl || '',
        sourceUrl: job.jobUrl || '',
      }));
    case 'smartrecruiters':
      return list(data?.content).map(job => ({
        sourceJobId: `${token}:${job.id}`,
        title: clean(job.name),
        locations: uniq([[job.location?.city, job.location?.region].filter(Boolean).join(', '), countryName(job.location?.country), job.location?.remote ? 'Remote' : '']),
        country: job.location?.country || '',
        text: [job.typeOfEmployment?.label, job.experienceLevel?.label, job.function?.label, job.department?.label].filter(Boolean).join('\n'),
        detailUrl: job.ref || '',
        applyUrl: `https://jobs.smartrecruiters.com/${token}/${job.id}`,
        sourceUrl: `https://jobs.smartrecruiters.com/${token}/${job.id}`,
      }));
    case 'workable':
      // The widget lists a job once per location, under the same shortcode.
      return mergeByJobId(list(data?.jobs).map(job => ({
        sourceJobId: `${token}:${job.shortcode || job.code || job.id}`,
        title: clean(job.title),
        locations: uniq([...list(job.locations).map(item => [item.city, item.region, item.country].filter(Boolean).join(', ')), [job.city, job.state, job.country].filter(Boolean).join(', '), job.telecommuting ? 'Remote' : '']),
        text: [htmlToText(job.description), job.employment_type].filter(Boolean).join('\n'),
        applyUrl: job.application_url || job.url || job.shortlink || '',
        sourceUrl: job.url || job.shortlink || '',
      })));
    case 'recruitee':
      return list(data?.offers).map(job => ({
        sourceJobId: `${token}:${job.id}`,
        title: clean(job.title),
        locations: uniq([job.location, [job.city, job.country].filter(Boolean).join(', '), job.remote ? 'Remote' : '']),
        country: job.country_code || '',
        text: [htmlToText(job.description), htmlToText(job.requirements), job.employment_type_code].filter(Boolean).join('\n'),
        closesDate: job.close_at ? String(job.close_at).slice(0, 10) : '',
        applyUrl: job.careers_apply_url || job.careers_url || '',
        sourceUrl: job.careers_url || '',
      }));
    case 'teamtailor':
      return parseRss(String(data || '')).map(item => ({
        sourceJobId: `${token}:${item.guid || item.link}`,
        title: clean(item.title),
        locations: uniq(item.locations),
        text: htmlToText(item.description),
        applyUrl: item.link,
        sourceUrl: item.link,
      }));
    default:
      return [];
  }
}

// SmartRecruiters' detail endpoint has the advert's sections.
export function parseSmartRecruitersDetail(data) {
  const sections = data?.jobAd?.sections || {};
  return ['jobDescription', 'qualifications', 'additionalInformation'].map(key => htmlToText(sections[key]?.text || '')).filter(Boolean).join('\n');
}

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return m ? m[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : '';
};

export function parseRss(xml) {
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(([, item]) => ({
    title: decodeEntities(tag(item, 'title')),
    link: decodeEntities(tag(item, 'link')),
    guid: decodeEntities(tag(item, 'guid')),
    description: decodeEntities(tag(item, 'description')),
    pubDate: parseDate(tag(item, 'pubDate')),
    locations: [...item.matchAll(/<tt:(city|name)\b[^>]*>([^<]*)<\/tt:\1>/gi)].map(m => decodeEntities(m[2].replace(/^<!\[CDATA\[|\]\]>$/g, '')).trim()).filter(Boolean),
  }));
}

const COUNTRIES = { gb: 'United Kingdom', uk: 'United Kingdom', us: 'United States', ie: 'Ireland', de: 'Germany', fr: 'France', ch: 'Switzerland', nl: 'Netherlands', be: 'Belgium', es: 'Spain', it: 'Italy', in: 'India', cn: 'China', ca: 'Canada', dk: 'Denmark', se: 'Sweden', pl: 'Poland', sg: 'Singapore', au: 'Australia', jp: 'Japan' };
export const countryName = code => COUNTRIES[String(code || '').toLowerCase()] || '';
