// Events (#/events): researched UK events (data/events.json, a static file, so
// the page works with the backend off) plus approved suggestions from
// /api/live. Filters live in the URL. Past events are hidden unless asked for.

import { EVENT_TYPES, EMPTY_EVENT_FILTERS, mergeEvents, filterEvents, groupByMonth, eventDateText, placeText, isPast, eventIcs, eventsForCompany } from './events-model.js';
import { escapeHtml, plural } from './format.js';
import { icon } from './icons.js';
import { stateArt } from './illustrations.js';
import { dateFieldValue } from './forgiving.js';
import { loadConfig, loadLive } from './backend.js';
import { mountCaptcha } from './captcha.js';
import { submitForm, failureText, showFieldErrors } from './forms.js';
import { finished, setBusy, shake, toast } from './motion.js';

const byId = id => document.getElementById(id);
let researched = null;
let live = [];
let loading = null;
let companies = new Map();
let captcha = null;

export const londonToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);

function loadEvents() {
  loading ||= Promise.all([
    fetch('data/events.json', { cache: 'no-cache' }).then(response => (response.ok ? response.json() : { events: [] })).catch(() => ({ events: [] })),
    loadLive().then(data => data?.events || []).catch(() => []),
  ]).then(([file, fromLive]) => {
    researched = file.events || [];
    live = fromLive;
    return allEvents();
  });
  return loading;
}

const allEvents = () => mergeEvents(researched || [], live);

/* ---------- Filters in the URL ---------- */

export function readEventFilters(query = '') {
  const params = new URLSearchParams(query);
  return {
    type: EVENT_TYPES.includes(params.get('type')) ? params.get('type') : '',
    city: (params.get('city') || '').slice(0, 60),
    free: params.get('free') === '1',
    online: params.get('online') === '1',
    past: params.get('past') === '1',
    students: params.get('students') === '1',
  };
}

function filtersToHash(filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === true) params.set(key, '1');
    else if (value) params.set(key, value);
  }
  const query = params.toString();
  return `#/events${query ? `?${query}` : ''}`;
}

/* ---------- Rendering ---------- */

function renderEvent(event, today) {
  const past = isPast(event, today);
  const related = event.companySlugs.map(slug => companies.get(slug)).filter(Boolean);
  const facts = [
    event.time && `<span>${icon('clock')}${escapeHtml(event.time)}</span>`,
    placeText(event) && `<span>${icon('map-pin')}${escapeHtml(placeText(event))}</span>`,
    event.cost && `<span>${escapeHtml(event.cost)}</span>`,
  ].filter(Boolean).join('');
  return `<li class="event-card${past ? ' is-past' : ''}" id="event-${escapeHtml(event.id)}">
    <div class="event-date"><span>${escapeHtml(eventDateText(event))}</span>${past ? '<span class="event-past-tag">Past</span>' : ''}</div>
    <div class="event-body">
      <p class="event-kind"><span class="event-type">${escapeHtml(event.type)}</span>${event.studentFriendly ? '<span class="event-students">Student friendly</span>' : ''}</p>
      <h3 class="event-title">${escapeHtml(event.title)}</h3>
      <p class="event-organiser">${escapeHtml(event.organiser)}</p>
      ${facts ? `<p class="event-facts">${facts}</p>` : ''}
      ${event.studentFriendlyWhy ? `<p class="event-why">${escapeHtml(event.studentFriendlyWhy)}</p>` : ''}
      ${event.notes ? `<p class="event-notes">${escapeHtml(event.notes)}</p>` : ''}
      ${related.length ? `<p class="event-related">Startups taking part: ${related.map(company => `<a href="#/company/${escapeHtml(company.slug)}">${escapeHtml(company.name)}</a>`).join(', ')}</p>` : ''}
      <p class="event-actions">
        ${event.registrationUrl ? `<a class="button small primary" href="${escapeHtml(event.registrationUrl)}" target="_blank" rel="noopener">Register${icon('external-link')}</a>` : ''}
        <a class="button small" href="${escapeHtml(event.sourceUrl)}" target="_blank" rel="noopener">Organiser’s page${icon('external-link')}</a>
        <button class="button small" type="button" data-event-ics="${escapeHtml(event.id)}" aria-label="Add to calendar: ${escapeHtml(event.title)} (.ics)">${icon('calendar')}Add to calendar</button>
      </p>
      <p class="event-checked">Checked on the organiser’s page${event.lastVerified ? ` on ${escapeHtml(new Date(`${event.lastVerified}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }))}` : ''}.</p>
    </div>
  </li>`;
}

function renderFilters(filters, events) {
  const cities = [...new Set(events.map(event => event.city).filter(Boolean))].sort();
  const toggle = (key, label) => `<button class="quick-chip" type="button" data-event-toggle="${key}" aria-pressed="${filters[key]}">${label}</button>`;
  return `<div class="event-filters" role="group" aria-label="Filter events">
    <label class="event-select"><span>Type</span><select class="input" id="event-type"><option value="">All types</option>${EVENT_TYPES.map(type => `<option${filters.type === type ? ' selected' : ''}>${escapeHtml(type)}</option>`).join('')}</select></label>
    <label class="event-select"><span>City</span><select class="input" id="event-city"><option value="">Anywhere</option>${cities.map(city => `<option${filters.city === city ? ' selected' : ''}>${escapeHtml(city)}</option>`).join('')}</select></label>
    <div class="event-toggles">${toggle('free', 'Free only')}${toggle('online', 'Online')}${toggle('students', 'Student friendly')}${toggle('past', 'Show past events')}</div>
  </div>`;
}

let shown = [];
function render(filters) {
  const today = londonToday();
  const events = allEvents();
  shown = filterEvents(events, filters, today);
  const months = groupByMonth(shown);
  const hiddenPast = events.filter(event => isPast(event, today)).length;
  byId('events-content').innerHTML = `
    ${renderFilters(filters, events)}
    <div class="events-tools">
      <p class="result-count" aria-live="polite">${plural(shown.length, 'event', 'events')}${!filters.past && hiddenPast ? ` · ${hiddenPast} past hidden` : ''}</p>
      <button class="button" type="button" data-events-ics ${shown.length ? '' : 'disabled'}>${icon('calendar')}Add these to my calendar (.ics)</button>
    </div>
    ${months.length ? months.map(({ month, label, events: list }) => `
      <section class="event-month" aria-labelledby="month-${month}">
        <h2 class="event-month-title" id="month-${month}">${escapeHtml(label)}</h2>
        <ol class="event-list">${list.map(event => renderEvent(event, today)).join('')}</ol>
      </section>`).join('') : `<div class="empty-state">${stateArt('empty')}<h3>No events match these filters</h3><p>Try another city or type, or turn off “Free only”.</p></div>`}`;
}

function download(filename, events) {
  const url = URL.createObjectURL(new Blob([eventIcs(events)], { type: 'text/calendar;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Suggest an event ---------- */

const SUGGEST_IDS = { title: 'event-s-title', organiser: 'event-s-organiser', type: 'event-s-type', startDate: 'event-s-start', endDate: 'event-s-end', city: 'event-s-city', online: 'event-s-online', sourceUrl: 'event-s-source', notes: 'event-s-notes' };

function renderSuggest(available) {
  if (!available) return '<p class="digest-off">Suggesting an event is unavailable right now. Please try again later.</p>';
  return `<form class="event-suggest-form" id="event-suggest-form" novalidate>
    <div class="form-grid">
      <label>Event name<input class="input" id="event-s-title" maxlength="160" required></label>
      <label>Organiser<input class="input" id="event-s-organiser" maxlength="120" required></label>
      <label>Type<select class="input" id="event-s-type">${EVENT_TYPES.map(type => `<option>${escapeHtml(type)}</option>`).join('')}</select></label>
      <label>Start date<input class="input" id="event-s-start" type="text" data-clean="date" data-prefer="future" autocomplete="off" placeholder="e.g. 15 Jan" required></label>
      <label>End date (optional)<input class="input" id="event-s-end" type="text" data-clean="date" data-prefer="future" autocomplete="off" placeholder="e.g. 16 Jan"></label>
      <label>City<input class="input" id="event-s-city" maxlength="60"></label>
      <label class="checkbox"><input type="checkbox" id="event-s-online"> Online</label>
      <label class="wide">Organiser’s page (link)<input class="input" id="event-s-source" type="text" inputmode="url" data-clean="url" maxlength="500" required placeholder="https://"></label>
      <label class="wide">Anything else (optional)<textarea class="input" id="event-s-notes" rows="2" maxlength="500"></textarea></label>
    </div>
    <div class="captcha-slot" id="event-s-captcha" hidden></div>
    <div class="form-actions"><button class="button primary" type="submit">Send for review</button><p class="form-message" id="event-s-status" role="status" aria-live="polite"></p></div>
    <p class="digest-small">An admin checks the organiser’s page before it appears. Don’t include personal details.</p>
  </form>`;
}

async function onSuggest(event) {
  if (event.target.id !== 'event-suggest-form') return;
  event.preventDefault();
  const status = byId('event-s-status');
  const fields = {};
  for (const [field, id] of Object.entries(SUGGEST_IDS)) {
    const input = byId(id);
    fields[field] = input.type === 'checkbox' ? input.checked : input.dataset.clean === 'date' ? dateFieldValue(input) : input.value.trim();
  }
  // A date we couldn't read: say how to write it, rather than guess.
  const unread = ['startDate', 'endDate'].find(field => byId(SUGGEST_IDS[field]).value.trim() && !fields[field]);
  if (unread) {
    status.textContent = 'Couldn’t read that date. Try “15 Jan 2027” or “15/1/27”.';
    shake(byId(SUGGEST_IDS[unread]));
    return;
  }
  if (!fields.endDate) delete fields.endDate;
  if (!fields.title || !fields.organiser || !fields.startDate || !fields.sourceUrl) {
    status.textContent = 'Add the name, organiser, start date and the organiser’s page.';
    shake(byId(SUGGEST_IDS[['title', 'organiser', 'startDate', 'sourceUrl'].find(field => !fields[field])]));
    return;
  }
  captcha ||= await mountCaptcha(byId('event-s-captcha'));
  const button = event.target.querySelector('button[type="submit"]');
  setBusy(button, true);
  status.textContent = 'Sending…';
  const result = await submitForm('event', fields, captcha, button);
  setBusy(button, false);
  showFieldErrors(result, SUGGEST_IDS);
  if (!result.ok) {
    status.textContent = failureText(result);
    return;
  }
  status.textContent = 'Thanks: sent. An admin will check the organiser’s page before it appears.';
  toast('Event sent for review');
  event.target.reset();
}

/* ---------- Page ---------- */

let wired = false;
let current = { ...EMPTY_EVENT_FILTERS };

export function setupEvents(list) {
  companies = new Map(list.map(company => [company.slug, company]));
}

export function showEvents({ query = '' } = {}) {
  current = readEventFilters(query);
  const content = byId('events-content');
  if (!wired) {
    wired = true;
    content.addEventListener('change', event => {
      if (event.target.id === 'event-type') current.type = event.target.value;
      else if (event.target.id === 'event-city') current.city = event.target.value;
      else return;
      history.replaceState(null, '', filtersToHash(current));
      render(current);
      byId(event.target.id)?.focus();
    });
    content.addEventListener('click', event => {
      const toggle = event.target.closest('[data-event-toggle]');
      if (toggle) {
        current[toggle.dataset.eventToggle] = !current[toggle.dataset.eventToggle];
        history.replaceState(null, '', filtersToHash(current));
        render(current);
        content.querySelector(`[data-event-toggle="${toggle.dataset.eventToggle}"]`)?.focus();
        return;
      }
      const one = event.target.closest('[data-event-ics]');
      if (one) {
        const found = allEvents().find(item => item.id === one.dataset.eventIcs);
        if (found) {
          download(`${found.id}.ics`, [found]);
          finished(one, 'Added to calendar');
        }
        return;
      }
      const all = event.target.closest('[data-events-ics]');
      if (all) {
        download(`uk-biotech-events-${londonToday()}.ics`, shown);
        finished(all, `Added ${shown.length} events to calendar`);
      }
    });
    const suggest = byId('event-suggest');
    suggest.addEventListener('submit', onSuggest);
    suggest.addEventListener('focusin', async () => {
      if (byId('event-s-captcha') && !captcha) captcha = await mountCaptcha(byId('event-s-captcha'));
    }, { once: true });
    loadConfig().then(config => {
      byId('event-suggest-body').innerHTML = renderSuggest(config.configured);
    });
  }
  if (researched) render(current);
  else {
    content.innerHTML = '<p class="empty-state is-loading">Loading…</p>';
    loadEvents().then(() => render(current));
  }
  return 'Events';
}

// The company page: events the source says the startup takes part in.
export async function showCompanyEvents(slug) {
  const slot = byId('company-events');
  if (!slot) return;
  slot.innerHTML = '';
  await loadEvents();
  const list = eventsForCompany(allEvents(), slug, londonToday());
  if (!list.length || !byId('company-events')) return;
  byId('company-events').innerHTML = `<section class="company-section" aria-labelledby="company-events-title">
    <h2 id="company-events-title">Events</h2>
    <ul class="company-events">${list.map(event => `<li><a href="#/events">${escapeHtml(event.title)}</a> · ${escapeHtml(eventDateText(event))}${event.city ? ` · ${escapeHtml(event.city)}` : ''}</li>`).join('')}</ul>
  </section>`;
}
