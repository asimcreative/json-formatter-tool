/**
 * Size helpers for the status bar and for deciding when input is large
 * enough to switch to the lighter, manual mode.
 */

/**
 * UTF-8 byte length without allocating an encoded copy, so it stays cheap
 * for multi-megabyte input.
 *
 * @param {string} text
 * @returns {number}
 */
export function utf8Length(text) {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else bytes += 3;
  }
  return bytes;
}

/**
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit++;
  } while (value >= 1024 && unit < units.length - 1);
  // 1023.6 KB rounds to 1024 KB: show it in the next unit instead.
  if (value >= 10 && Math.round(value) >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/**
 * Counts line breaks quickly with indexOf.
 *
 * @param {string} text
 * @returns {number}
 */
export function lineCount(text) {
  if (text === '') return 1;
  let lines = 1;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) lines++;
  return lines;
}

/**
 * Thresholds, in characters, that keep the page responsive.
 */
export const LIMITS = {
  /** Above this, validate after a longer pause instead of on every keystroke. */
  liveFast: 200_000,
  /** Above this, wait for the Format button instead of validating while typing. */
  liveOff: 3_000_000,
  /** Above this, show plain output instead of syntax colours. */
  highlight: 300_000,
  /** Above this many lines, skip the line-number gutter. */
  gutterLines: 50_000,
  /** Output previews show at most this many lines ... */
  previewLines: 5_000,
  /** ... and at most this many characters. Copy and download use everything. */
  previewChars: 400_000,
};

/**
 * The start of a long text, cut at a line break where possible. Browsers
 * slow down badly when a page holds many megabytes of text, so large output
 * is shown as a preview while copy and download use the full text.
 *
 * @param {string} text
 * @param {number} [maxLines]
 * @param {number} [maxChars]
 * @returns {{ text: string, truncated: boolean, hiddenLines: number, hiddenChars: number }}
 */
export function previewText(text, maxLines = LIMITS.previewLines, maxChars = LIMITS.previewChars) {
  let end = 0;
  let lines = 0;
  while (lines < maxLines) {
    const next = text.indexOf('\n', end);
    if (next === -1 || next >= maxChars) {
      end = next === -1 && text.length <= maxChars ? text.length : Math.min(text.length, maxChars);
      break;
    }
    end = next + 1;
    lines++;
  }

  if (end >= text.length) return { text, truncated: false, hiddenLines: 0, hiddenChars: 0 };
  const shown = text.slice(0, end);
  const rest = text.slice(end);
  return {
    text: shown,
    truncated: true,
    hiddenLines: lineCount(rest) - (shown.endsWith('\n') ? 0 : 1),
    hiddenChars: rest.length,
  };
}

/**
 * How long to wait after typing before validating, or null for manual.
 *
 * @param {number} length
 * @returns {number | null}
 */
export function liveDelay(length) {
  if (length > LIMITS.liveOff) return null;
  if (length > LIMITS.liveFast) return 900;
  return 200;
}
