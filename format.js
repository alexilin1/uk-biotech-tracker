// Small formatting helpers shared by the views.

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}

// "Oxford and London" and "Edinburgh (Scotland)" both file under their first city.
export const cityKey = city => city.split(/ and | \(|,/)[0].trim();

// "2026-03" -> "Mar 2026"; "2026" -> "2026"; "" -> fallback.
export function formatDate(date, fallback = 'Not stated') {
  if (!date) return fallback;
  const [year, month] = date.split('-');
  return month
    ? new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : year;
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
