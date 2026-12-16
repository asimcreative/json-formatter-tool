/**
 * A small YAML writer for JSON-compatible data (objects, arrays, strings,
 * finite numbers, booleans and null).
 *
 * The output is block-style YAML 1.2 that also reads the same way in YAML
 * 1.1 parsers: any string that could be mistaken for another type (yes,
 * no, on, off, 1e3, 0x1F, 2024-01-01, ~, ...) is quoted, and anything
 * unusual falls back to double quotes with JSON escapes, which YAML accepts.
 */

import { isJsonNumber, yamlNumberText } from './json-number.js';

const RESERVED_WORDS = new Set([
  '~', 'null', 'Null', 'NULL', 'true', 'True', 'TRUE', 'false', 'False', 'FALSE',
  'y', 'Y', 'yes', 'Yes', 'YES', 'n', 'N', 'no', 'No', 'NO',
  'on', 'On', 'ON', 'off', 'Off', 'OFF', '<<', '=',
]);

// Characters a plain scalar may not start with.
const INDICATORS = new Set(['-', '?', ':', ',', '[', ']', '{', '}', '#', '&', '*', '!', '|', '>', "'", '"', '%', '@', '`', ' ']);

// Characters that are not printable in YAML or that a reader might treat
// as a line break.
// With the u flag, the surrogate range only matches unpaired surrogates.
const NON_PRINTABLE = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\ufeff\ud800-\udfff]/u;
const NEEDS_ESCAPE_IN_QUOTES = /[\x7f-\x9f\u2028\u2029\ufeff]/g;

/**
 * True when the string can be written without quotes and still read back
 * as the same string.
 *
 * @param {string} s
 */
export function isPlainSafe(s) {
  if (s === '' || RESERVED_WORDS.has(s)) return false;
  if (INDICATORS.has(s[0]) || s.endsWith(' ') || s.endsWith(':')) return false;
  if (s.startsWith('...')) return false;
  // Anything that starts like a number: 1, -1, +1, .5, 1e3, 0x1F, 12:30, 2024-01-01
  if (/^[-+]?\.?[0-9]/.test(s)) return false;
  if (/^[-+]?\.(inf|nan)$/i.test(s)) return false;
  if (s.includes(': ') || s.includes(' #') || s.includes('\t') || s.includes('\n') || s.includes('\r')) return false;
  if (NON_PRINTABLE.test(s)) return false;
  return true;
}

/**
 * Double-quoted YAML string. JSON string escapes are all valid YAML
 * escapes; we additionally escape characters YAML treats as non-printable.
 *
 * @param {string} s
 */
export function quote(s) {
  return JSON.stringify(s).replace(
    NEEDS_ESCAPE_IN_QUOTES,
    (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'),
  );
}

/**
 * A scalar on one line.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function scalar(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  // A number too big or too precise for JavaScript, kept exactly as written.
  if (isJsonNumber(value)) return yamlNumberText(value.text);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    if (Object.is(value, -0)) return '-0';
    const text = String(value);
    // YAML 1.1 readers only see a float in exponent form when it has a
    // decimal point: write 1.0e+21 rather than 1e+21.
    return /e/.test(text) && !text.includes('.') ? text.replace('e', '.0e') : text;
  }
  const s = String(value);
  return isPlainSafe(s) ? s : quote(s);
}

/**
 * Whether a multi-line string can be written as a literal block (|).
 *
 * @param {string} s
 */
function literalBlockSafe(s) {
  if (!s.includes('\n') || s.trim() === '') return false;
  if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\ufeff\ud800-\udfff]/u.test(s)) return false;
  const firstContent = s.split('\n').find((line) => line !== '');
  // A first line that starts with whitespace would need an indentation
  // indicator; keep it simple and quote instead.
  if (firstContent === undefined || /^[ \t]/.test(firstContent)) return false;
  // Trailing spaces on a line are kept by readers but invisible to people.
  return true;
}

/**
 * @param {string} s
 * @param {string} pad indentation for the content lines
 * @returns {{ header: string, lines: string[] }}
 */
function literalBlock(s, pad) {
  const body = s.replace(/\n+$/, '');
  const trailing = s.length - body.length;
  const header = trailing === 0 ? '|-' : trailing === 1 ? '|' : '|+';
  const lines = body.split('\n').map((line) => (line === '' ? '' : pad + line));
  for (let i = 1; i < trailing; i++) lines.push('');
  return { header, lines };
}

/**
 * @param {unknown} value
 * @param {{ indent?: number, sortKeys?: boolean }} [options]
 * @returns {string} YAML text ending with a newline
 */
export function toYaml(value, { indent = 2, sortKeys = false } = {}) {
  const unit = ' '.repeat(Math.max(1, Math.min(8, indent)));

  /** @param {unknown} v */
  const isEmptyOrScalar = (v) =>
    v === null || typeof v !== 'object' || isJsonNumber(v) || (Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0);

  /** @param {unknown} v */
  const inline = (v) => {
    if (isJsonNumber(v)) return scalar(v);
    if (Array.isArray(v)) return '[]';
    if (v !== null && typeof v === 'object') return '{}';
    return scalar(v);
  };

  /**
   * Writes `prefix` followed by the value: either on the same line, or as a
   * block scalar, or as a nested block on the following lines.
   *
   * @param {string} prefix e.g. "key:" or "-"
   * @param {unknown} v
   * @param {string} pad indentation of the prefix line
   * @param {string[]} out
   */
  const entry = (prefix, v, pad, out) => {
    if (typeof v === 'string' && literalBlockSafe(v)) {
      const { header, lines } = literalBlock(v, pad + unit);
      out.push(`${pad}${prefix} ${header}`);
      out.push(...lines);
    } else if (isEmptyOrScalar(v)) {
      out.push(`${pad}${prefix} ${inline(v)}`);
    } else {
      out.push(`${pad}${prefix}`);
      node(v, pad + unit, out);
    }
  };

  /**
   * @param {unknown} v a non-empty container
   * @param {string} pad
   * @param {string[]} out
   */
  const node = (v, pad, out) => {
    if (Array.isArray(v)) {
      for (const item of v) {
        if (isEmptyOrScalar(item) || (typeof item === 'string' && literalBlockSafe(item))) {
          entry('-', item, pad, out);
        } else {
          // Compact form: the first line of the nested block shares the
          // dash line ("- key: value" or "- - item").
          const nested = [];
          node(item, pad + '  ', nested);
          nested[0] = `${pad}- ${nested[0].slice(pad.length + 2)}`;
          out.push(...nested);
        }
      }
      return;
    }

    const record = /** @type {Record<string, unknown>} */ (v);
    const keys = Object.keys(record).filter((key) => record[key] !== undefined);
    if (sortKeys) keys.sort();
    for (const key of keys) entry(`${scalar(key)}:`, record[key], pad, out);
  };

  /** @type {string[]} */
  const out = [];
  if (typeof value === 'string' && literalBlockSafe(value)) {
    const { header, lines } = literalBlock(value, unit);
    out.push(header, ...lines);
  } else if (isEmptyOrScalar(value)) {
    out.push(inline(value));
  } else {
    node(value, '', out);
  }
  return out.join('\n') + '\n';
}
