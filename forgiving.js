// Accept messy input, give back clean output (Postel's law). Pure functions,
// used by the searches and the Outreach coach's fields.

// Lower case, no accents, "&" read as "and", punctuation as spaces:
// "Gène & Cell-Therapy" → "gene and cell therapy".
export function foldText(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}£$€%+]+/gu, ' ')
    .trim();
}

// Every word of the query appears somewhere in the text, in any order.
// `folded` is the text already passed through foldText.
export function matchesQuery(folded, query) {
  const words = foldText(query).split(' ').filter(Boolean);
  return words.every(word => folded.includes(word));
}

// Folds each item's text once and keeps it, so a list filters as fast as you type.
export function foldCache(textOf) {
  const cache = new WeakMap();
  return item => {
    if (!cache.has(item)) cache.set(item, foldText(textOf(item)));
    return cache.get(item);
  };
}

// An email address as people paste it: "Dr Ada Lovelace <ada@lab.ac.uk>",
// "mailto:ada@lab.ac.uk", " ada@lab.ac.uk. " → "ada@lab.ac.uk".
export function cleanEmail(value) {
  let text = String(value ?? '').trim();
  const angled = text.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angled) text = angled[1];
  return text.replace(/^mailto:/i, '').replace(/\?.*$/, '').replace(/^[<("'\s]+|[>)"'.,;:\s]+$/g, '');
}

// A link as people type it: "github.com/me/project" → "https://github.com/me/project".
// Leaves anything that isn't a web address alone.
export function cleanUrl(value) {
  const text = String(value ?? '').trim().replace(/^<|>$/g, '').replace(/[.,;]+$/, '');
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (/^\/\//.test(text)) return `https:${text}`;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(text)) return `https://${text}`;
  return text;
}
