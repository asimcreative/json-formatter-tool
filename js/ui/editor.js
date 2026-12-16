import { LIMITS, lineCount } from '../lib/size.js';
import { lineColumnToOffset } from '../lib/parse.js';

/**
 * The input editor: a plain textarea (fast with multi-megabyte text) plus a
 * line-number gutter that scrolls with it.
 *
 * @param {HTMLTextAreaElement} textarea
 * @param {HTMLElement} gutter
 */
export function createEditor(textarea, gutter) {
  let shownLines = 0;

  const updateGutter = () => {
    const lines = lineCount(textarea.value);
    if (lines > LIMITS.gutterLines) {
      gutter.hidden = true;
      shownLines = 0;
      return;
    }
    gutter.hidden = false;
    if (lines === shownLines) return;
    shownLines = lines;
    let text = '';
    for (let i = 1; i <= lines; i++) text += i === 1 ? '1' : `\n${i}`;
    gutter.textContent = text;
    gutter.scrollTop = textarea.scrollTop;
  };

  textarea.addEventListener('scroll', () => {
    gutter.scrollTop = textarea.scrollTop;
  });

  /** Measures one character and one line of the editor font. */
  const metrics = () => {
    const style = getComputedStyle(textarea);
    const probe = document.createElement('span');
    probe.textContent = '0'.repeat(20);
    probe.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${style.font}`;
    document.body.append(probe);
    const charWidth = probe.getBoundingClientRect().width / 20 || 8;
    probe.remove();
    const lineHeight = Number.parseFloat(style.lineHeight) || 20;
    return { charWidth, lineHeight };
  };

  return {
    get value() {
      return textarea.value;
    },

    /** @param {string} text */
    set value(text) {
      textarea.value = text;
      updateGutter();
    },

    updateGutter,

    /** @param {boolean} invalid */
    setInvalid(invalid) {
      textarea.setAttribute('aria-invalid', String(invalid));
      textarea.closest('.editor')?.classList.toggle('is-invalid', invalid);
    },

    /**
     * Places the cursor at a 1-based line and column, selects the character
     * there and scrolls it into the middle of the view.
     *
     * @param {number} line
     * @param {number} column
     */
    goTo(line, column) {
      const offset = lineColumnToOffset(textarea.value, line, column);
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(offset, Math.min(offset + 1, textarea.value.length));
      const { charWidth, lineHeight } = metrics();
      textarea.scrollTop = Math.max(0, (line - 1) * lineHeight - textarea.clientHeight / 3);
      textarea.scrollLeft = Math.max(0, (column - 1) * charWidth - textarea.clientWidth / 2);
      gutter.scrollTop = textarea.scrollTop;
    },
  };
}

/**
 * Reads dropped or chosen files. Calls `onFile` with the first file.
 *
 * @param {{ dropTarget: HTMLElement, fileInput: HTMLInputElement, onFile: (file: File) => void }} options
 */
export function setupFileInput({ dropTarget, fileInput, onFile }) {
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) onFile(file);
    fileInput.value = '';
  });

  /** @param {DragEvent} event */
  const hasFiles = (event) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  let depth = 0;

  // The whole page accepts a drop; the editor shows where it will land.
  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth++;
    dropTarget.classList.add('is-dragging');
  });

  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });

  window.addEventListener('dragleave', (event) => {
    if (!hasFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) dropTarget.classList.remove('is-dragging');
  });

  window.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth = 0;
    dropTarget.classList.remove('is-dragging');
    const file = event.dataTransfer?.files?.[0];
    if (file) onFile(file);
  });
}
