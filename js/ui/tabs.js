/**
 * Accessible tabs (WAI-ARIA tabs pattern with automatic activation):
 * arrow keys move between tabs, Home and End jump to the ends, and only the
 * selected tab is in the Tab order.
 *
 * @param {HTMLElement} tablist
 * @param {(name: string) => void} onChange called with the tab id minus "tab-"
 */
export function initTabs(tablist, onChange) {
  const tabs = /** @type {HTMLButtonElement[]} */ (Array.from(tablist.querySelectorAll('[role="tab"]')));

  /**
   * @param {string} name
   * @param {{ focus?: boolean }} [options]
   */
  const select = (name, { focus = false } = {}) => {
    for (const tab of tabs) {
      const selected = tab.id === `tab-${name}`;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      if (panel) panel.hidden = !selected;
      if (selected && focus) tab.focus();
    }
    onChange(name);
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => select(tab.id.slice(4)));
  }

  tablist.addEventListener('keydown', (event) => {
    const current = tabs.findIndex((tab) => tab === document.activeElement);
    if (current < 0) return;
    let next = -1;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    select(tabs[next].id.slice(4), { focus: true });
  });

  return { select };
}
