// Applies a saved light or dark theme before the page draws, so it doesn't flash.
// With nothing saved, the page follows the system setting.
try {
  const theme = JSON.parse(localStorage.getItem('bt-theme'));
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // Storage blocked or value unreadable: follow the system setting.
}
