// Form checking on the server. Each form has a schema; anything not in it is
// refused, every value must have the right type, text is cleaned (HTML and
// control characters removed, whitespace tidied) and capped, and links are
// accepted only in URL fields.

import { HttpError } from './http.js';

// Anything that looks like a link or a bare domain.
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|co\.uk|org|net|io|bio|ai|uk|xyz|ru|info|app|dev|ly|me|site|online|link|click|top)\b)/i;

// Removes HTML tags and anything script-like, control characters and repeated spaces.
export function cleanText(value, { multiline = false } = {}) {
  let text = String(value)
    .normalize('NFKC')
    .replace(/<\s*(script|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '');
  text = multiline
    ? text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n')
    : text.replace(/\s+/g, ' ');
  return text.trim();
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
const EMAIL = /^[^@\s<>"(),;:]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

export function cleanUrl(value) {
  const text = String(value).trim();
  if (text.length > 500 || /[\s<>"]/.test(text)) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !/\.[a-z]{2,}$/i.test(url.hostname) || url.username || url.password) return null;
  return url.href;
}

function checkField(name, rule, raw) {
  const fail = message => ({ error: message });
  switch (rule.type) {
    case 'text':
    case 'longtext': {
      if (typeof raw !== 'string') return fail('Must be text.');
      if (raw.length > (rule.max || 200) * 4) return fail(`Keep it under ${rule.max || 200} characters.`);
      const text = cleanText(raw, { multiline: rule.type === 'longtext' });
      if (text.length > (rule.max || 200)) return fail(`Keep it under ${rule.max || 200} characters.`);
      if (rule.min && text.length < rule.min) return fail(`Write at least ${rule.min} characters.`);
      if (!rule.allowLinks && LINK.test(text)) return fail('Links go in the link field, not here.');
      return { value: text };
    }
    case 'url': {
      if (typeof raw !== 'string') return fail('Must be a link.');
      const url = cleanUrl(raw);
      return url ? { value: url } : fail('Enter a full link starting with https://');
    }
    case 'enum':
      return typeof raw === 'string' && rule.values.includes(raw) ? { value: raw } : fail('Pick one of the options.');
    case 'list': {
      if (!Array.isArray(raw) || raw.length > rule.values.length) return fail('Pick from the options.');
      if (!raw.every(item => typeof item === 'string' && rule.values.includes(item))) return fail('Pick from the options.');
      return { value: [...new Set(raw)] };
    }
    case 'int': {
      const number = typeof raw === 'number' ? raw : NaN;
      return Number.isInteger(number) && number >= (rule.min ?? 0) && number <= (rule.max ?? 1000) ? { value: number } : fail('Must be a whole number.');
    }
    case 'bool':
      return typeof raw === 'boolean' ? { value: raw } : fail('Must be yes or no.');
    case 'slug':
      return typeof raw === 'string' && SLUG.test(raw) ? { value: raw } : fail('Not a known id.');
    case 'date':
      // A real calendar day: Date.parse accepts 2027-02-30, so the date must read back the same.
      return typeof raw === 'string' && DATE.test(raw) && !Number.isNaN(Date.parse(raw)) && new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) === raw
        ? { value: raw } : fail('Use a date like 2027-03-14.');
    case 'month':
      return typeof raw === 'string' && MONTH.test(raw) ? { value: raw } : fail('Use a month like 2027-03.');
    case 'email': {
      if (typeof raw !== 'string' || raw.length > 254) return fail('Enter an email address.');
      const email = raw.trim().toLowerCase();
      return EMAIL.test(email) ? { value: email } : fail('Enter an email address.');
    }
    case 'array': {
      // A list of objects, each checked against rule.of.
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > (rule.max || 10)) return fail(`Add between 1 and ${rule.max || 10} items.`);
      const values = [];
      for (const item of raw) {
        const { values: inner, errors } = check(rule.of, item);
        if (errors) return fail(Object.values(errors)[0]);
        values.push(inner);
      }
      return { value: values };
    }
    default:
      throw new Error(`Unknown rule type for ${name}`);
  }
}

function check(schema, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { errors: { _: 'Send the form as an object.' } };
  const errors = {};
  const values = {};
  for (const key of Object.keys(body)) {
    if (!(key in schema)) errors[key] = 'Unexpected field.';
  }
  for (const [name, rule] of Object.entries(schema)) {
    const raw = body[name];
    if (raw === undefined || raw === null || raw === '') {
      if (rule.required) errors[name] = 'Required.';
      else if (rule.default !== undefined) values[name] = rule.default;
      continue;
    }
    const result = checkField(name, rule, raw);
    if (result.error) errors[name] = result.error;
    else values[name] = result.value;
  }
  return Object.keys(errors).length ? { errors } : { values };
}

// Returns the cleaned values, or throws a 422 listing what's wrong with each field.
export function validate(schema, body) {
  const { values, errors } = check(schema, body);
  if (errors) throw new HttpError(422, 'Please check the form.', { fields: errors });
  return values;
}
