// Engraved illustrations: the plates, field specimens and state drawings in
// assets/illustrations (made with Higgsfield, traced by scripts/slice-sheets.py).
//
// Pages only write an empty placeholder, <span data-art="name">, sized by its
// aspect ratio so nothing moves when the drawing arrives. setupArt() then
// fetches each SVG once it's near the screen (lazy) and puts it inline, so its
// ink follows the theme (currentColor) and its orange is --colour-signal. If a
// fetch fails, the placeholder stays empty: the drawings are decoration and the
// page works without them.

import { escapeHtml } from './format.js';

// Width and height of each traced drawing, from its viewBox.
const SIZES = {
  'plate-companies': [360, 347], 'plate-placements': [360, 320], 'plate-events': [242, 360], 'plate-for-you': [344, 360],
  'field-ther': [346, 323], 'field-ind': [360, 346], 'field-dx': [360, 109], 'field-ai': [340, 343],
  'field-gene': [149, 360], 'field-tools': [113, 360], 'field-other': [248, 360], 'field-micro': [360, 279],
  'state-empty': [360, 145], 'state-error': [360, 262], 'state-offline': [360, 311], 'state-offer': [179, 360],
};

// The four section plates. Each keeps its number wherever it appears.
export const PLATES = {
  companies: { number: 1, art: 'plate-companies', caption: 'Test tubes in a rack' },
  placements: { number: 2, art: 'plate-placements', caption: 'Lab notebook and calendar' },
  events: { number: 3, art: 'plate-events', caption: 'Microscope' },
  'for-you': { number: 4, art: 'plate-for-you', caption: 'Seedling under a lens' },
};

// What each field's specimen shows, for its alt text.
export const SPECIMENS = {
  ther: 'A capsule and a small molecule',
  ind: 'A wheat stalk beside a fermenter',
  dx: 'A lateral-flow test',
  ai: 'A cell on a gridded slide',
  gene: 'A DNA double helix',
  tools: 'A pipette',
  other: 'A conical flask',
  micro: 'Bacteria colonies in a petri dish',
};

// A placeholder for one drawing. With alt it's an image; without, decoration.
export function art(name, { alt = '', className = '' } = {}) {
  const [width, height] = SIZES[name];
  const role = alt ? `role="img" aria-label="${escapeHtml(alt)}"` : 'aria-hidden="true"';
  return `<span class="art${className ? ` ${className}` : ''}" data-art="${name}" ${role} style="aspect-ratio:${width}/${height}"></span>`;
}

// A section plate with its mono caption: "Pl. 1 · Test tubes in a rack".
// The caption names the drawing, so the drawing itself is decoration.
export function plate(key, className = '') {
  const { number, art: name, caption } = PLATES[key];
  return `<figure class="plate${className ? ` ${className}` : ''}">${art(name)}<figcaption class="plate-caption">Pl. ${number} · ${caption}</figcaption></figure>`;
}

export const specimen = (field, className = 'specimen-art') => (SIZES[`field-${field}`] ? art(`field-${field}`, { className }) : '');

/* ---------- Loading ---------- */

const svgs = new Map();

function load(name) {
  if (!svgs.has(name)) {
    svgs.set(name, fetch(`assets/illustrations/${name}.svg`)
      .then(response => (response.ok ? response.text() : ''))
      // Size comes from CSS; the drawing's own width and height would fight it.
      .then(text => text.replace(/ width="\d+" height="\d+"/, ''))
      .catch(() => ''));
  }
  return svgs.get(name);
}

async function fill(slot) {
  const name = slot.dataset.art;
  if (!SIZES[name]) return;
  const svg = await load(name);
  if (svg && slot.dataset.art === name) {
    slot.innerHTML = svg;
    slot.classList.add('is-drawn');
  }
}

export function setupArt(root = document.body) {
  const seen = new WeakSet();
  const near = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        near.unobserve(entry.target);
        fill(entry.target);
      }
    }, { rootMargin: '400px 0px' })
    : null;
  const watch = scope => {
    const slots = scope.matches?.('[data-art]') ? [scope] : scope.querySelectorAll?.('[data-art]') || [];
    for (const slot of slots) {
      if (seen.has(slot)) continue;
      seen.add(slot);
      if (near) near.observe(slot);
      else fill(slot);
    }
  };
  watch(root);
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) watch(node);
  }).observe(root, { childList: true, subtree: true });
}

// The picture for an empty, error or unavailable state. Decoration: the
// heading next to it says what happened.
export const stateArt = kind => art(`state-${kind}`, { className: `state-art state-${kind}` });
