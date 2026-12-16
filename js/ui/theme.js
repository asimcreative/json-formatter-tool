const STORAGE_KEY = 'jft-theme';

/** @returns {'light' | 'dark' | null} */
function stored() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

/** @param {'light' | 'dark'} theme */
function save(theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode or storage disabled: the toggle still works for this visit.
  }
}

/**
 * Light / dark theme. Follows the system setting until the visitor picks
 * one with the toggle; the choice is kept in localStorage on this device.
 *
 * @param {HTMLButtonElement | null} button
 */
export function initTheme(button) {
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: light)');

  /** @param {'light' | 'dark'} theme */
  const apply = (theme) => {
    root.setAttribute('data-theme', theme);
    if (button) {
      button.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    }
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', theme === 'dark' ? '#030807' : '#ffffff');
    });
  };

  apply(stored() ?? (media.matches ? 'light' : 'dark'));

  media.addEventListener('change', (event) => {
    if (stored() === null) apply(event.matches ? 'light' : 'dark');
  });

  button?.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    save(next);
    apply(next);
  });
}
