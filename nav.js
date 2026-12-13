// The header: the mobile menu, the "More" menu and the search palette (⌘K / Ctrl K).
// Five links stay in the header (Hick's law); the rest live under "More" and in
// the footer. The palette searches pages, companies and placements, forgivingly.

import { COMPANIES } from './data.js';
import { FIELDS, DATA_MONTH, isUniversitySpinout } from './model.js';
import { PROGRAMMES } from './programmes.js';
import { foldText, matchesQuery } from './forgiving.js';
import { escapeHtml } from './format.js';

const byId = id => document.getElementById(id);
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const PAGES = [
  ['Companies', '#/', 'All 370 startups'],
  ['Internships & placements', '#/programmes', 'Big-company programmes'],
  ['Placement timeline', '#/programmes?view=timeline', 'When applications open'],
  ['Events', '#/events', 'Fairs, talks, open days'],
  ['For you', '#/for-you', '8 questions, ranked matches'],
  ['My list', '#/tracker', 'Shortlist and tracker'],
  ['My placements', '#/tracker/programmes', 'Saved applications'],
  ['What’s new', '#/new', 'Funding and changes'],
  ['Fields', '#/fields', 'Startups by field'],
  ['Investors', '#/investors', 'Who funds whom'],
  ['Cold email guide', '#/outreach', 'Write to a founder'],
  ['Placement guide', '#/programmes/guide', 'Applying to programmes'],
  ['Method', '#/method', 'How we estimate'],
  ['Suggest a startup', '#/method/suggest', 'Tell us what’s missing'],
  ['For founders', '#/for-founders', 'Claim your page'],
  ['Privacy', '#/privacy', 'What we store'],
];

const pageText = PAGES.map(([title, , meta]) => foldText(`${title} ${meta}`));
let companyText;
let programmeText;

function search(query) {
  const q = query.trim();
  if (!q) {
    return [{ group: 'Pages', items: PAGES.slice(0, 7).map(([title, href, meta]) => ({ title, href, meta })) }];
  }
  companyText ||= COMPANIES.map(c => foldText(`${c.name} ${c.city} ${c.region || ''} ${FIELDS[c.field]?.label || ''} ${c.origin || ''} ${c.stage || ''} ${c.description || ''} ${isUniversitySpinout(c) ? 'university spinout' : ''}`));
  programmeText ||= PROGRAMMES.map(p => foldText(`${p.company} ${p.programmeName} ${p.type} ${p.function} ${(p.locations || []).join(' ')}`));
  const name = foldText(q);
  // Names that start with the query come first, then the rest in their order.
  const rank = (list, text, nameOf) => list
    .map((item, i) => ({ item, i, starts: foldText(nameOf(item)).startsWith(name) }))
    .filter(({ i }) => matchesQuery(text[i], q))
    .sort((a, b) => b.starts - a.starts || a.i - b.i)
    .map(({ item }) => item);
  const pages = PAGES.filter((_, i) => matchesQuery(pageText[i], q)).slice(0, 4)
    .map(([title, href, meta]) => ({ title, href, meta }));
  const companies = rank(COMPANIES, companyText, c => c.name).slice(0, 7)
    .map(c => ({ title: c.name, href: `#/company/${c.slug}`, meta: `${c.city} · ${FIELDS[c.field]?.label || ''}` }));
  const placements = rank(PROGRAMMES, programmeText, p => p.company).slice(0, 5)
    .map(p => ({ title: `${p.company}: ${p.programmeName}`, href: `#/programmes/${p.id}`, meta: p.type }));
  return [
    { group: 'Companies', items: companies },
    { group: 'Placements', items: placements },
    { group: 'Pages', items: pages },
  ].filter(group => group.items.length);
}

function setupPalette() {
  const dialog = byId('palette');
  const input = byId('palette-input');
  const list = byId('palette-results');
  const trigger = byId('palette-button');
  if (!dialog || !input || !list) return;
  if (isMac()) document.querySelectorAll('[data-mod-key]').forEach(kbd => { kbd.textContent = '⌘K'; });
  let options = [];
  let active = 0;

  const select = index => {
    active = Math.max(0, Math.min(options.length - 1, index));
    options.forEach((option, i) => option.setAttribute('aria-selected', String(i === active)));
    const current = options[active];
    if (current) {
      input.setAttribute('aria-activedescendant', current.id);
      current.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };

  const render = () => {
    const groups = search(input.value);
    let n = 0;
    list.innerHTML = groups.length
      ? groups.map(({ group, items }) => `<li class="palette-group" role="presentation">${escapeHtml(group)}</li>${items.map(item => `<li class="palette-option" role="option" id="palette-option-${n++}" data-href="${escapeHtml(item.href)}" aria-selected="false"><span class="palette-option-title">${escapeHtml(item.title)}</span><span class="palette-option-meta">${escapeHtml(item.meta)}</span></li>`).join('')}`).join('')
      : `<li class="palette-empty" role="presentation">Nothing matches “${escapeHtml(input.value.trim())}”. Try a city, a field or part of a name.</li>`;
    options = [...list.querySelectorAll('.palette-option')];
    select(0);
  };

  const go = option => {
    if (!option) return;
    dialog.close();
    location.hash = option.dataset.href.slice(1);
  };

  const open = () => {
    if (dialog.open) return;
    input.value = '';
    render();
    dialog.showModal();
    input.focus();
  };

  trigger?.addEventListener('click', open);
  // "Search for it" on not-found pages, and "Try again" on load errors.
  document.addEventListener('click', event => {
    if (event.target.closest('[data-open-palette]')) open();
    else if (event.target.closest('[data-reload]')) location.reload();
  });
  input.addEventListener('input', render);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); select(active + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); select(active - 1); }
    else if (event.key === 'Enter') { event.preventDefault(); go(options[active]); }
  });
  list.addEventListener('click', event => go(event.target.closest('.palette-option')));
  list.addEventListener('pointermove', event => {
    const option = event.target.closest('.palette-option');
    if (option) select(options.indexOf(option));
  });
  // A click on the backdrop (outside the box) closes it.
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => trigger?.focus({ preventScroll: true }));
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else open();
    }
  });
}

function setupMore() {
  const button = byId('nav-more-button');
  const menu = byId('nav-more-menu');
  if (!button || !menu) return;
  const isOpen = () => menu.classList.contains('is-open');
  const setOpen = open => {
    menu.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => {
    const open = !isOpen();
    setOpen(open);
    if (open) menu.querySelector('a')?.focus();
  });
  menu.addEventListener('click', event => {
    if (event.target.closest('a')) setOpen(false);
  });
  menu.addEventListener('keydown', event => {
    const links = [...menu.querySelectorAll('a')];
    const i = links.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); links[(i + 1) % links.length].focus(); }
    if (event.key === 'ArrowUp') { event.preventDefault(); links[(i - 1 + links.length) % links.length].focus(); }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && isOpen()) {
      setOpen(false);
      button.focus();
    }
  });
  document.addEventListener('click', event => {
    if (isOpen() && !event.target.closest('.nav-more')) setOpen(false);
  });
  menu.addEventListener('focusout', event => {
    if (isOpen() && !event.relatedTarget?.closest?.('.nav-more') && window.matchMedia('(min-width: 900px)').matches) setOpen(false);
  });
  window.addEventListener('hashchange', () => setOpen(false));
}

export function setupNav() {
  // The masthead's issue line: the year and month of the data, like a journal.
  document.querySelectorAll('[data-issue-line]').forEach(line => {
    line.textContent = `Vol. ${DATA_MONTH.year} · No. ${DATA_MONTH.month}`;
  });
  const toggle = byId('nav-toggle');
  const nav = byId('site-nav');
  const setOpen = open => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  };
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    setOpen(open);
    if (open) nav.querySelector('a')?.focus();
  });
  nav.addEventListener('click', event => {
    if (event.target.closest('a')) setOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('is-open')) {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener('click', event => {
    if (nav.classList.contains('is-open') && !event.target.closest('#site-nav, #nav-toggle')) setOpen(false);
  });
  window.addEventListener('hashchange', () => setOpen(false));
  setupMore();
  setupPalette();
}
