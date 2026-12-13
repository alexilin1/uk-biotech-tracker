// Small motions and feedback, after the 12 principles of animation and the
// laws of UX. Every motion is short (under 300 ms for anything you wait on),
// eases in and out, and is skipped with reduced motion. The things you do
// most (typing in a search, filtering) don't animate; the rarer moments do.

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Plays a CSS animation class again, even if it is already on the element.
export function replay(element, className) {
  if (!element || reducedMotion()) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
  element.addEventListener('animationend', () => element.classList.remove(className), { once: true });
}

// Starring a company: the star squashes and stretches (weight), a ring of
// light bursts behind it (a secondary action), a small star flies along an
// arc to "My list" and its count bumps. Unstarring stays quiet.
export function celebrateStar(button) {
  if (!button || reducedMotion()) return;
  replay(button, 'is-starring');
  flyToList(button);
}

function listTarget() {
  const link = document.querySelector('.site-nav [data-nav="tracker"] [data-shortlist-count]');
  if (link && link.getBoundingClientRect().width) return link;
  const toggle = document.getElementById('nav-toggle');
  return toggle && toggle.getBoundingClientRect().width ? toggle : null;
}

// The flying star moves sideways at a steady pace while it rises and falls
// with easing, so its path is a curve, not a straight line.
function flyToList(button) {
  const target = listTarget();
  if (!target || typeof Element.prototype.animate !== 'function') return;
  const from = button.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  if (Math.hypot(dx, dy) < 24) return;
  const outer = document.createElement('span');
  outer.className = 'flying-star';
  outer.setAttribute('aria-hidden', 'true');
  outer.style.left = `${from.left + from.width / 2}px`;
  outer.style.top = `${from.top + from.height / 2}px`;
  const inner = document.createElement('span');
  outer.append(inner);
  document.body.append(outer);
  const duration = 520;
  const lift = Math.min(-60, dy - 60);
  outer.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }], { duration, easing: 'cubic-bezier(0.3, 0, 0.7, 1)' });
  const flight = inner.animate([
    { transform: 'translateY(0) scale(1)', opacity: 1 },
    { transform: `translateY(${lift}px) scale(0.9)`, opacity: 1, offset: 0.35, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
    { transform: `translateY(${dy}px) scale(0.5)`, opacity: 0.6 },
  ], { duration, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)' });
  flight.onfinish = () => {
    outer.remove();
    replay(target, 'is-bumped');
  };
}

// Staging: draws the eye to one thing for a moment (a section you were sent
// to, a panel that just changed).
export function spotlight(element) {
  replay(element, 'is-spotlit');
}

// Exaggerated feedback: a field that is wrong gives a quick shake, so the
// moment is noticed. Screen readers get the message from the form itself.
export function shake(element) {
  replay(element, 'is-shaking');
}

// The Doherty threshold: a button answers at once, even when the server takes
// a while. While busy it keeps its size, shows a small spinner and can't be
// pressed twice.
export function setBusy(button, busy) {
  if (!button) return;
  if (busy) {
    button.style.minWidth = `${button.getBoundingClientRect().width}px`;
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
  } else {
    button.style.minWidth = '';
    button.removeAttribute('aria-busy');
    button.disabled = false;
  }
}

const isTyping = element => element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName));
const visibleSearch = () => [...document.querySelectorAll('[data-view]:not([hidden]) input[type="search"]')].find(input => input.getBoundingClientRect().width);

// Jakob's law: shortcuts people know from other sites. "/" jumps to the
// search on the page; Escape in a search clears it.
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
  // A form field the browser rejects shakes once (its message is the browser's own).
  document.addEventListener('invalid', event => shake(event.target), true);
}
