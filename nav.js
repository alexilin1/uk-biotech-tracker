// The mobile menu: below 1024px the main links fold behind a button.

const byId = id => document.getElementById(id);

export function setupNav() {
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
}
