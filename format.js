// Small formatting helpers shared by the views.

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

// "Oxford and London" and "Edinburgh (Scotland)" both file under their first city.
export const cityKey = city => city.split(/ and | \(|,/)[0].trim();

// "2026-03" -> "Mar 2026"; "2026" -> "2026"; "" -> fallback.
// One formatter, reused: making one per call is slow across 370 rows.
const MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' });
const formattedDates = new Map();

export function formatDate(date, fallback = 'Not stated') {
  if (!date) return fallback;
  if (formattedDates.has(date)) return formattedDates.get(date);
  const [year, month] = date.split('-');
  const text = month ? MONTH_YEAR.format(new Date(Number(year), Number(month) - 1, 1)) : year;
  formattedDates.set(date, text);
  return text;
}

export function formatUsd(amount) {
  if (amount == null) return 'n/a';
  return amount >= 1e6 ? `$${(amount / 1e6).toFixed(1)}M` : `$${Math.round(amount / 1e3)}k`;
}

export const plural = (count, word, pluralWord = `${word}s`) => `${count} ${count === 1 ? word : pluralWord}`;

export const percent = (part, whole) => (whole ? part / whole * 100 : 0);

export const capitalise = text => text.charAt(0).toUpperCase() + text.slice(1);

export function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

// Initials for a company's monogram badge: "Big Picture Bio" -> "BP",
// "CellVoyant" -> "CV", "52North" -> "52", "Helical" -> "H".
export function initials(name) {
  const words = name.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/[\s-]+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  const [word] = words;
  if (/^\d/.test(word)) return word.slice(0, 2).toUpperCase();
  const parts = word.match(/\p{Lu}\p{Ll}+|\p{Lu}+(?!\p{Ll})|\p{N}+/gu) || [];
  return parts.length >= 2 && word !== word.toUpperCase()
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : word[0].toUpperCase();
}

export const isIsoDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value));

// Whole days from a YYYY-MM-DD date to today (in the browser's time zone); null if not a date.
export function daysSince(isoDate, now = new Date()) {
  if (!isIsoDate(isoDate)) return null;
  const [year, month, day] = isoDate.split('-').map(Number);
  const then = new Date(year, month - 1, day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - then) / 86400000);
}

// Long numbers in chunks, so they can be read and checked (Miller's law):
// "17116811" -> "1711 6811", "02079460000" -> "0207 946 0000".
export function groupDigits(value, size = 4) {
  const text = String(value ?? '').replace(/\s+/g, '');
  if (!/^\d{7,}$/.test(text)) return String(value ?? '');
  if (/^0\d{10}$/.test(text)) return `${text.slice(0, 4)} ${text.slice(4, 7)} ${text.slice(7)}`;
  return text.replace(new RegExp(`(\\d{${size}})(?=\\d)`, 'g'), '$1 ');
}

// The specimen label on every company: Companies House number, city, field, in
// mono, like the label on a sample tube: "CH 1711 6811 · LONDON · AI".
export function specimenLabel(company) {
  return [
    company.companyNumber ? `CH ${groupDigits(company.companyNumber)}` : '',
    cityKey(company.city || ''),
    (company.field || '').toUpperCase(),
  ].filter(Boolean).join(' · ');
}
