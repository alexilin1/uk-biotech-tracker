// The forms anyone can send (through /api/submit), each with its schema and
// what happens to a valid submission. Later features add their forms here.

import { HttpError } from './http.js';
import { insert } from './db.js';
import { COMPANY_SLUGS } from './site-data.js';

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
};
