// Sending email through the free provider set in EMAIL_PROVIDER (SETUP.md):
// brevo (300 a day free) or resend (100 a day, 3,000 a month free). "test" posts
// the message to EMAIL_TEST_URL, for the tests. Every message has HTML and plain text.

import { settings } from './env.js';
import { HttpError } from './http.js';

// "UK Biotech Tracker <digest@example.org>" -> { name, email }
export function parseFrom(from) {
  const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from || '');
  if (match) return { name: match[1].replace(/^"|"$/g, ''), email: match[2] };
  return { name: 'UK Biotech Tracker', email: (from || '').trim() };
}

export const emailReady = (s = settings()) => Boolean(s.emailFrom && (s.emailProvider === 'test' ? s.emailTestUrl : s.emailProvider && s.emailApiKey));

export async function sendEmail({ to, subject, html, text, headers = {} }) {
  const s = settings();
  if (!emailReady(s)) throw new HttpError(503, 'Email is unavailable right now.', { code: 'email_not_configured' });
  const from = parseFrom(s.emailFrom);
  let request;
  if (s.emailProvider === 'brevo') {
    request = ['https://api.brevo.com/v3/smtp/email', { 'api-key': s.emailApiKey }, {
      sender: from, to: [{ email: to }], subject, htmlContent: html, textContent: text, headers,
    }];
  } else if (s.emailProvider === 'resend') {
    request = ['https://api.resend.com/emails', { authorization: `Bearer ${s.emailApiKey}` }, {
      from: `${from.name} <${from.email}>`, to: [to], subject, html, text, headers,
    }];
  } else if (s.emailProvider === 'test') {
    request = [s.emailTestUrl, {}, { from, to, subject, html, text, headers }];
  } else {
    throw new HttpError(503, 'Email is unavailable right now.', { code: 'email_provider_unknown' });
  }
  const [url, auth, body] = request;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...auth },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!response?.ok) throw new HttpError(502, 'The email could not be sent. Please try again later.', { code: 'email_failed' });
}

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

// A plain, accessible email layout.
export function layout(title, bodyHtml, footerHtml = '') {
  return `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#f5f5f7;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#16161d;line-height:1.5">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>
${bodyHtml}
${footerHtml ? `<hr style="border:0;border-top:1px solid #e3e3e8;margin:24px 0 16px"><div style="font-size:13px;color:#55556a">${footerHtml}</div>` : ''}
</div></body></html>`;
}
