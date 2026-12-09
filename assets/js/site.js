const root = document.documentElement;
const themeToggle = document.querySelector('.theme-toggle');

try {
  if (localStorage.getItem('theme') === 'dark') root.dataset.theme = 'dark';
} catch {
  // The site still works when storage is unavailable.
}

function updateThemeButton() {
  if (!themeToggle) return;
  const isDark = root.dataset.theme === 'dark';
  themeToggle.setAttribute('aria-pressed', String(isDark));
  themeToggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  themeToggle.querySelector('span').textContent = isDark ? '☀' : '☾';
}

updateThemeButton();
themeToggle?.addEventListener('click', () => {
  const isDark = root.dataset.theme !== 'dark';
  root.dataset.theme = isDark ? 'dark' : 'light';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {
    // The current page retains the selected theme.
  }
  updateThemeButton();
});

document.addEventListener('click', (event) => {
  document.querySelectorAll('.social-menu[open]').forEach((menu) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  document.querySelectorAll('.social-menu[open]').forEach((menu) => {
    menu.open = false;
    menu.querySelector('summary').focus();
  });
});
