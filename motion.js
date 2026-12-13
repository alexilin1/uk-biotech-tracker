// The motion system: one set of tokens and a few helpers (flip, flyTo, shake,
// tick, toast), after the 12 principles of animation and the laws of UX.
//
// Rules: only transform and opacity move; entering eases out, leaving eases in,
// moving eases in and out, and only progress bars are linear. Durations are
// 100/150/200/250 ms; nothing in normal UI goes over 300 ms (the hero figure
// may). Frequent actions (typing, sorting, filtering, ⌘K, tabs) barely move;
// rare moments (a first email sent, a reply, an offer) get more. With reduced
// motion, changes are instant or fade, but every piece of feedback stays.

export const DURATION = { instant: 100, quick: 150, base: 200, slow: 250 };
export const EASE = {
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  in: 'cubic-bezier(0.7, 0, 0.84, 0)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  settle: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
  linear: 'linear',
};

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const canAnimate = () => typeof Element.prototype.animate === 'function';

// Plays a CSS animation class again, even if it is already on the element.
export function replay(element, className) {
  if (!element) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
  element.addEventListener('animationend', () => element.classList.remove(className), { once: true });
}

/* ---------- flip: pose to pose ---------- */

// Records where `elements` are, runs `change` (which moves them in the DOM or in
// the layout), then plays each one from its old place to its new one. Only
// transform moves, so the layout never shifts while it plays.
export function flip(elements, change, { duration = DURATION.slow, easing = EASE.inOut } = {}) {
  const list = [...elements];
  if (reducedMotion() || !canAnimate()) {
    change();
    return;
  }
  const before = new Map(list.map(element => [element, element.getBoundingClientRect()]));
  change();
  for (const element of list) {
    const first = before.get(element);
    const last = element.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing });
  }
}

/* ---------- flyTo: arcs ---------- */

// A dot leaves `from` and travels a curve into `to` (sideways at a steady pace
// while it rises and falls with easing), then the target's count ticks up.
// `onArrive` runs when it lands, or at once with reduced motion.
export function flyTo(from, to, { onArrive } = {}) {
  const done = () => onArrive?.();
  if (!from || !to || reducedMotion() || !canAnimate()) {
    done();
    return;
  }
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  if (!b.width) {
    done();
    return;
  }
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  if (Math.hypot(dx, dy) < 24) {
    done();
    return;
  }
  const outer = document.createElement('span');
  outer.className = 'flying-dot';
  outer.setAttribute('aria-hidden', 'true');
  outer.style.left = `${a.left + a.width / 2}px`;
  outer.style.top = `${a.top + a.height / 2}px`;
  const inner = document.createElement('span');
  outer.append(inner);
  document.body.append(outer);
  // Flights are a little longer than UI moves: the eye has to follow them.
  const duration = Math.min(560, 320 + Math.hypot(dx, dy) / 6);
  const lift = Math.min(-48, dy - 48);
  outer.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { duration, easing: 'cubic-bezier(0.3, 0, 0.7, 1)' });
  const flight = inner.animate([
    { transform: 'translateY(0) scale(1)' },
    { transform: `translateY(${lift}px) scale(1)`, offset: 0.35, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
    { transform: `translateY(${dy}px) scale(0.6)` },
  ], { duration, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' });
  flight.onfinish = () => {
    outer.remove();
    done();
    countUp(to);
  };
}

// The count's number rolls up into place (the new value is already in the DOM).
export function countUp(element) {
  if (!element || reducedMotion() || !canAnimate()) return;
  element.classList.add('is-bumped');
  element.animate([
    { transform: 'translateY(-35%)', opacity: 0.2 },
    { transform: 'translateY(6%)', opacity: 1, offset: 0.7 },
    { transform: 'none', opacity: 1 },
  ], { duration: DURATION.slow, easing: EASE.out }).onfinish = () => element.classList.remove('is-bumped');
}

/* ---------- shake: exaggeration ---------- */

// A field that is wrong shakes once, so the moment is noticed. The message
// itself is always in the form (and read out); with reduced motion the field
// just shows its error state.
export function shake(element) {
  if (!element) return;
  element.setAttribute('data-error-flash', '');
  setTimeout(() => element.removeAttribute('data-error-flash'), 600);
  if (reducedMotion() || !canAnimate()) return;
  element.animate([
    { transform: 'translateX(0)' },
    { transform: 'translateX(-6px)', offset: 0.2 },
    { transform: 'translateX(6px)', offset: 0.4 },
    { transform: 'translateX(-4px)', offset: 0.6 },
    { transform: 'translateX(3px)', offset: 0.8 },
    { transform: 'translateX(0)' },
  ], { duration: 280, easing: EASE.inOut });
}

/* ---------- tick: secondary action ---------- */

const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path pathLength="1" d="M5 12.5 10 17.5 19.5 7"/></svg>';

// "Saved", "Copied", "Added to calendar": a tick draws itself and one ring
// pulses out from it. No confetti. With reduced motion the tick just appears.
// The tick stands in for the element's icon for `hold` ms.
export function tick(element, { hold = 1600 } = {}) {
  if (!element) return;
  let mark = element.querySelector(':scope > .tick-mark');
  if (!mark) {
    mark = document.createElement('span');
    mark.className = 'tick-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = TICK;
    element.prepend(mark);
  }
  element.classList.add('is-ticked');
  replay(mark, 'is-drawing');
  clearTimeout(element.tickTimer);
  element.tickTimer = setTimeout(() => {
    element.classList.remove('is-ticked');
    mark.remove();
  }, hold);
}

/* ---------- toast: follow-through ---------- */

let toastRegion = null;
function region() {
  if (toastRegion?.isConnected) return toastRegion;
  toastRegion = document.createElement('div');
  toastRegion.className = 'toasts';
  toastRegion.setAttribute('role', 'status');
  toastRegion.setAttribute('aria-live', 'polite');
  document.body.append(toastRegion);
  return toastRegion;
}

// A short confirmation at the bottom of the screen. The box stops; the icon
// settles a beat later (follow-through). It leaves on its own, easing in.
// kind: 'done' (a tick) or 'error'; `action` adds a button (e.g. Undo).
export function toast(message, { kind = 'done', action, onAction, duration = 3200 } = {}) {
  const box = document.createElement('div');
  box.className = `toast toast-${kind}`;
  const mark = kind === 'error'
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M12 7v6"/><path d="M12 17h.01"/></svg>'
    : TICK;
  box.innerHTML = `<span class="toast-icon" aria-hidden="true">${mark}</span><span class="toast-text"></span>`;
  box.querySelector('.toast-text').textContent = message;
  let gone = false;
  const leave = () => {
    if (gone) return;
    gone = true;
    if (reducedMotion() || !canAnimate()) {
      box.remove();
      return;
    }
    box.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)' }], { duration: DURATION.quick, easing: EASE.in, fill: 'forwards' })
      .onfinish = () => box.remove();
  };
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = action;
    button.addEventListener('click', () => {
      onAction?.();
      leave();
    });
    box.append(button);
  }
  const host = region();
  // One at a time: a new toast replaces the last.
  host.querySelectorAll('.toast').forEach(old => old.remove());
  host.append(box);
  if (!reducedMotion() && canAnimate()) {
    box.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: DURATION.base, easing: EASE.out });
    box.querySelector('.toast-icon').animate([
      { transform: 'scale(0.4) rotate(-25deg)', opacity: 0 },
      { transform: 'scale(1.18)', opacity: 1, offset: 0.65 },
      { transform: 'none', opacity: 1 },
    ], { duration: DURATION.slow, delay: 120, easing: EASE.out, fill: 'backwards' });
  }
  let timer = setTimeout(leave, duration);
  box.addEventListener('pointerenter', () => clearTimeout(timer));
  box.addEventListener('pointerleave', () => { timer = setTimeout(leave, 1200); });
  return { close: leave, element: box };
}

/* ---------- Starring: squash, arc, count ---------- */

function listCount() {
  const count = document.querySelector('.my-list-link [data-shortlist-count]');
  if (count && count.getBoundingClientRect().width) return count;
  return document.getElementById('nav-toggle');
}

// Starring: the star squashes as it's pressed (CSS), a dot arcs into My list
// and the count ticks up. Unstarring stays quiet.
export function celebrateStar(button, { label = 'Added to My list' } = {}) {
  if (!button) return;
  if (!reducedMotion()) replay(button, 'is-starring');
  flyTo(button, listCount());
  if (label) toast(label);
}

/* ---------- Staging ---------- */

// Where a link sent you (a guide section, a panel that just changed): a signal
// rule draws down its left edge once, so the eye goes there first.
export function spotlight(element) {
  if (!element) return;
  replay(element, 'is-spotlit');
}

// Opening a row or a card: the rest of the list dims for a moment while it
// opens, so the eye follows the one you chose.
export function dimOthers(chosen) {
  const list = chosen?.parentElement;
  if (!list || reducedMotion()) return;
  list.classList.add('is-dimming');
  chosen.classList.add('is-chosen');
  // The page changes within a frame or two; if it doesn't (a new tab, a
  // cancelled click), the list comes back.
  setTimeout(() => {
    list.classList.remove('is-dimming');
    chosen.classList.remove('is-chosen');
  }, 700);
}

/* ---------- Busy and progress ---------- */

// The Doherty threshold: a button answers at once, even when the server takes
// a while. It keeps its size, can't be pressed twice, and shows a small
// spinner only after 400 ms (sooner would flicker).
export function setBusy(button, busy) {
  if (!button) return;
  clearTimeout(button.busyTimer);
  if (busy) {
    button.style.minWidth = `${button.getBoundingClientRect().width}px`;
    button.disabled = true;
    button.busyTimer = setTimeout(() => button.setAttribute('aria-busy', 'true'), 400);
  } else {
    button.style.minWidth = '';
    button.removeAttribute('aria-busy');
    button.disabled = false;
  }
}

// A real progress bar along a button's foot, for a job of known steps
// (an export, a sync): progress(button, 0.4) ... progress(button, 1).
export function progress(button, fraction) {
  if (!button) return;
  let bar = button.querySelector(':scope > .button-progress');
  if (!bar) {
    bar = document.createElement('span');
    bar.className = 'button-progress';
    bar.setAttribute('aria-hidden', 'true');
    button.append(bar);
  }
  bar.style.transform = `scaleX(${Math.max(0, Math.min(1, fraction))})`;
  if (fraction >= 1) setTimeout(() => bar.remove(), 400);
}

// A quick job that has finished (a file built, a copy made): the bar runs to
// the end, the icon becomes a tick, and a toast says what happened.
export function finished(button, message) {
  progress(button, 1);
  tick(button);
  if (message) toast(message);
}

/* ---------- Rare moments ---------- */

// The richest motion on the site, kept for things that happen once or twice:
// a first email sent, a first reply, an offer, a founder saying "open to
// interns". Short signal rules burst from the element and fade.
export function celebrate(element, message) {
  if (message) toast(message);
  if (!element || reducedMotion() || !canAnimate()) return;
  const r = element.getBoundingClientRect();
  if (!r.width) return;
  const burst = document.createElement('span');
  burst.className = 'burst';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = `${r.left + r.width / 2}px`;
  burst.style.top = `${r.top + r.height / 2}px`;
  document.body.append(burst);
  const rays = 12;
  for (let i = 0; i < rays; i++) {
    const ray = document.createElement('i');
    const angle = (i / rays) * 360;
    burst.append(ray);
    ray.animate([
      { transform: `rotate(${angle}deg) translateY(-10px) scaleY(0.2)`, opacity: 0 },
      { transform: `rotate(${angle}deg) translateY(-30px) scaleY(1)`, opacity: 1, offset: 0.4 },
      { transform: `rotate(${angle}deg) translateY(-46px) scaleY(0.2)`, opacity: 0 },
    ], { duration: 640, easing: EASE.out, fill: 'forwards' });
  }
  element.animate([
    { transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.3 }, { transform: 'scale(1)' },
  ], { duration: 420, easing: EASE.settle });
  setTimeout(() => burst.remove(), 700);
}

// Whether a rare moment is the first of its kind in this browser.
export function firstTime(key) {
  try {
    const seen = JSON.parse(localStorage.getItem('bt-firsts') || '{}');
    if (seen[key]) return false;
    seen[key] = 1;
    localStorage.setItem('bt-firsts', JSON.stringify(seen));
    return true;
  } catch {
    return false;
  }
}

/* ---------- Keys ---------- */

const isTyping = element => element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName));
const visibleSearch = () => [...document.querySelectorAll('[data-view]:not([hidden]) input[type="search"]')].find(input => input.getBoundingClientRect().width);

// Jakob's law: shortcuts people know. "/" jumps to the search on the page;
// Escape in a search clears it (⌘K / Ctrl K is in nav.js). A form field the
// browser rejects shakes once.
export function setupMotion() {
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(document.activeElement)) {
      const search = visibleSearch();
      if (!search) return;
      event.preventDefault();
      search.focus();
      search.select();
    } else if (event.key === 'Escape' && event.target.matches?.('input[type="search"]') && event.target.value) {
      event.target.value = '';
      event.target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  document.addEventListener('invalid', event => shake(event.target), true);
  setupTilt();
}

// Tilt: specimen tiles lean up to 4 degrees towards a fine pointer, in
// perspective. Never on touch or with reduced motion; it only sets transform.
const TILT_MAX = 4;
function setupTilt() {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let tile = null;
  let frame = 0;
  const reset = () => {
    if (!tile) return;
    tile.classList.remove('is-tilting');
    tile.style.removeProperty('--tilt-x');
    tile.style.removeProperty('--tilt-y');
    tile = null;
  };
  document.addEventListener('pointermove', event => {
    if (!fine.matches || reducedMotion() || event.pointerType !== 'mouse') return;
    const next = event.target.closest?.('[data-tilt]');
    if (next !== tile) reset();
    if (!next) return;
    tile = next;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!tile) return;
      const rect = tile.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      tile.classList.add('is-tilting');
      tile.style.setProperty('--tilt-x', `${(-y * 2 * TILT_MAX).toFixed(2)}deg`);
      tile.style.setProperty('--tilt-y', `${(x * 2 * TILT_MAX).toFixed(2)}deg`);
    });
  }, { passive: true });
  document.addEventListener('pointerleave', reset);
  document.addEventListener('pointerout', event => {
    if (tile && !tile.contains(event.relatedTarget)) reset();
  });
}
