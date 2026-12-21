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
  themeToggle.setAttribute('aria-label', isDark ? themeToggle.dataset.light : themeToggle.dataset.dark);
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

function openMenus() {
  return document.querySelectorAll('.social-menu[open], .language-menu[open]');
}

function updateLanguageLinks() {
  document.querySelectorAll('.language-options a').forEach((anchor) => {
    anchor.hash = location.hash;
  });
}

updateLanguageLinks();
window.addEventListener('hashchange', updateLanguageLinks);

document.addEventListener('click', (event) => {
  openMenus().forEach((menu) => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  openMenus().forEach((menu) => {
    menu.open = false;
    menu.querySelector('summary').focus();
  });
});

for (const filter of document.querySelectorAll("[data-category-filter]")) {
  const buttons = [...filter.querySelectorAll("[data-category]")];
  const entries = [...filter.nextElementSibling.querySelectorAll("[data-categories]")];
  const empty = filter.parentElement.querySelector(".category-empty");

  function selectCategory(selected) {
    const category = selected.dataset.category;
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button === selected));
    }
    for (const entry of entries) {
      entry.hidden = category !== "all" && !entry.dataset.categories.split(/\s+/).includes(category);
    }
    empty.hidden = entries.some(entry => !entry.hidden);
  }

  for (const button of buttons) {
    button.addEventListener("click", () => selectCategory(button));
  }
  selectCategory(buttons[0]);
  filter.hidden = false;
}
