/**
 * Keyboard shortcuts. Kept free of the DOM so the mapping can be tested;
 * the page passes in a KeyboardEvent-like object.
 *
 * @typedef {{ key: string, code?: string, ctrlKey?: boolean, metaKey?: boolean, shiftKey?: boolean, altKey?: boolean }} KeyLike
 * @typedef {'format' | 'minify' | 'open' | 'download' | 'copy' | 'tab-text' | 'tab-tree' | 'tab-yaml' | 'tab-csv'} Action
 */

/** @type {Array<{ action: Action, keys: string, label: string }>} */
export const SHORTCUTS = [
  { action: 'format', keys: 'Ctrl/⌘ + Enter', label: 'Format' },
  { action: 'minify', keys: 'Ctrl/⌘ + Shift + Enter', label: 'Minify' },
  { action: 'open', keys: 'Ctrl/⌘ + O', label: 'Open a file' },
  { action: 'download', keys: 'Ctrl/⌘ + S', label: 'Download the output' },
  { action: 'copy', keys: 'Alt + Shift + C', label: 'Copy the output' },
  { action: 'tab-text', keys: 'Alt + 1', label: 'Show the formatted text' },
  { action: 'tab-tree', keys: 'Alt + 2', label: 'Show the tree' },
  { action: 'tab-yaml', keys: 'Alt + 3', label: 'Show YAML' },
  { action: 'tab-csv', keys: 'Alt + 4', label: 'Show CSV' },
];

const TAB_BY_DIGIT = /** @type {Record<string, Action>} */ ({
  Digit1: 'tab-text',
  Digit2: 'tab-tree',
  Digit3: 'tab-yaml',
  Digit4: 'tab-csv',
});

/**
 * @param {KeyLike} event
 * @returns {Action | null}
 */
export function actionFor(event) {
  const mod = Boolean(event.ctrlKey || event.metaKey);
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

  if (mod && !event.altKey) {
    if (key === 'Enter') return event.shiftKey ? 'minify' : 'format';
    if (key === 'o' && !event.shiftKey) return 'open';
    if (key === 's' && !event.shiftKey) return 'download';
    return null;
  }

  if (event.altKey && !mod) {
    // Use the physical key: on macOS, Option changes the typed character.
    if (event.shiftKey && (event.code === 'KeyC' || key === 'c')) return 'copy';
    if (!event.shiftKey && event.code && TAB_BY_DIGIT[event.code]) return TAB_BY_DIGIT[event.code];
  }

  return null;
}
