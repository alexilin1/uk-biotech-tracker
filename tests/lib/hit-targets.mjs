// The tap area of every control on the page, probed from its centre outwards
// with elementFromPoint, so stretched links and ::after hit areas count.
// Links inside running text are skipped (WCAG 2.5.8's inline exception).
// Two controls of each kind are measured. Run in the page.
export const smallTargets = () => {
  const isInlineText = el => {
    if (getComputedStyle(el).display !== 'inline') return false;
    return [...el.parentElement.childNodes].some(node => node !== el && node.nodeType === 3 && node.textContent.trim());
  };
  const bySignature = new Map();
  for (const el of document.querySelectorAll('[data-view]:not([hidden]) :is(a[href], button, input, select, summary, textarea), .site-header :is(a[href], button)')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.closest('[hidden], [inert]') || ['checkbox', 'radio', 'hidden'].includes(el.type) || el.disabled) continue;
    if (getComputedStyle(el).visibility === 'hidden' || isInlineText(el)) continue;
    const sig = `${el.tagName}.${[...el.classList].sort().join('.')}|${el.parentElement?.className}`;
    const list = bySignature.get(sig) || [];
    if (list.length < 2) list.push(el);
    bySignature.set(sig, list);
  }
  const out = [];
  for (const list of bySignature.values()) for (const el of list) {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    const hits = (x, y) => { const f = document.elementFromPoint(x, y); return f === el || el.contains(f) || (f && f === el.labels?.[0]); };
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    if (!hits(cx, cy)) continue;
    const reach = (dx, dy, half) => { let n = 0; while (n < 30 && hits(cx + dx * (half + n + 1), cy + dy * (half + n + 1))) n += 1; return n; };
    const width = Math.round(box.width + reach(-1, 0, box.width / 2) + reach(1, 0, box.width / 2));
    const height = Math.round(box.height + reach(0, -1, box.height / 2) + reach(0, 1, box.height / 2));
    out.push({ width, height, kind: [...el.classList].join('.') || el.tagName.toLowerCase(), label: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) });
  }
  return out;
};
