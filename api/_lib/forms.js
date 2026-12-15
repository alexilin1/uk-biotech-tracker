// The forms anyone can send (through /api/submit), each with its schema and
// what happens to a valid submission. Later features add their forms here.

import { randomBytes } from 'node:crypto';
import { HttpError } from './http.js';
import { insert } from './db.js';
import { COMPANY_SLUGS, PROGRAMMES } from './site-data.js';

const EMPLOYER_SLUGS = new Set([...COMPANY_SLUGS, ...PROGRAMMES.map(programme => programme.companySlug)]);

export const EVENT_TYPES = ['Networking', 'Careers fair', 'Talk', 'Hackathon', 'Demo day', 'Open day', 'Conference'];

export const FORMS = {
  // "Suggest a startup": goes to the admin's suggestions queue.
  startup: {
    signIn: false,
    schema: {
      name: { type: 'text', max: 80, required: true, min: 2 },
      what: { type: 'text', max: 160 },
      where: { type: 'text', max: 80 },
      sourceUrl: { type: 'url', required: true },
    },
    async save(values, user) {
      const [row] = await insert('suggestions', { type: 'startup', payload: values, submitted_by: user?.id || null });
      return { id: row.id };
    },
  },
  // A correction to a company's page from anyone (founders use "Manage company").
  correction: {
    signIn: false,
    schema: {
      companySlug: { type: 'slug', required: true },
      what: { type: 'text', max: 300, required: true, min: 5 },
      sourceUrl: { type: 'url', required: true },
    },
    async save(values, user) {
      if (!COMPANY_SLUGS.has(values.companySlug)) throw new HttpError(422, 'Please check the form.', { fields: { companySlug: 'Not a company on this site.' } });
      const [row] = await insert('suggestions', { type: 'correction', payload: values, submitted_by: user?.id || null });
      return { id: row.id };
    },
  },
  // "Suggest an event" (#/events): saved as a pending event for an admin to
  // check against the organiser's page; published only when approved.
  event: {
    signIn: false,
    schema: {
      title: { type: 'text', max: 160, required: true, min: 3 },
      organiser: { type: 'text', max: 120, required: true, min: 2 },
      type: { type: 'enum', values: EVENT_TYPES, required: true },
      startDate: { type: 'date', required: true },
      endDate: { type: 'date' },
      city: { type: 'text', max: 60 },
      online: { type: 'bool' },
      sourceUrl: { type: 'url', required: true },
      notes: { type: 'text', max: 500 },
    },
    async save(values, user) {
      const today = new Date().toISOString().slice(0, 10);
      const latest = new Date(Date.now() + 400 * 86400000).toISOString().slice(0, 10);
      if (values.startDate < today || values.startDate > latest) throw new HttpError(422, 'Please check the form.', { fields: { startDate: 'Pick a date in the next 13 months.' } });
      if (values.endDate && (values.endDate < values.startDate || values.endDate > latest)) throw new HttpError(422, 'Please check the form.', { fields: { endDate: 'The end date must be on or after the start date.' } });
      const id = `${slugify(values.title).slice(0, 80)}-${values.startDate}-${randomBytes(3).toString('hex')}`;
      const [row] = await insert('events', {
        id, title: values.title, organiser: values.organiser, type: values.type, start_date: values.startDate,
        end_date: values.endDate || null, city: values.city || null, online: Boolean(values.online),
        source_url: values.sourceUrl, notes: values.notes || null, source: 'submitted', status: 'pending',
        submitted_by: user?.id || null,
      });
      return { id: row.id };
    },
  },
  // "Seen it on LinkedIn?" (Placements and the tracker): a link, the employer,
  // the role and the closing date if known. Saved as a 'submission' posting
  // for agent 5, which never opens the link: it looks for the same role on the
  // employer's own board or careers page. Nothing about the sender is kept.
  posting: {
    signIn: false,
    schema: {
      url: { type: 'url', required: true },
      employer: { type: 'text', max: 120, required: true, min: 2 },
      title: { type: 'text', max: 160, required: true, min: 3 },
      closesDate: { type: 'date' },
      companySlug: { type: 'slug' },
    },
    async save(values) {
      const today = new Date().toISOString().slice(0, 10);
      if (values.closesDate && values.closesDate < today) throw new HttpError(422, 'Please check the form.', { fields: { closesDate: 'That date has passed.' } });
      const slug = values.companySlug && EMPLOYER_SLUGS.has(values.companySlug) ? values.companySlug : null;
      const [row] = await insert('discovered_postings', {
        source: 'submission', source_job_id: randomBytes(8).toString('hex'),
        employer: values.employer, company_slug: slug, title: values.title,
        closes_date: values.closesDate || null, submitted_url: values.url, status: 'new',
        confidence: 0, confidence_reasons: [],
      });
      return { id: row.id };
    },
  },
};

function slugify(text) {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'event';
}
