/**
 * Formatting and minifying.
 *
 * `reformatJson` works on the text itself instead of a parsed value, so the
 * output keeps every detail of the input: key order (including numeric-
 * looking keys), duplicate keys, and big or very precise numbers such as
 * 12345678901234567890 or 0.10000000000000000001, which JSON.parse would
 * round. It expects text that has already been validated.
 *
 * `stringifyJson` serialises a parsed value and is used when the keys must
 * be sorted or the data came from YAML. Numbers kept as JsonNumber (see
 * json-number.js) are written exactly as they were in the input.
 */

import { isJsonNumber } from './json-number.js';

/** @typedef {'2' | '4' | 'tab' | string} IndentOption */

/**
 * @param {IndentOption} option
 * @returns {string}
 */
export function indentUnit(option) {
  if (option === 'tab') return '\t';
  const size = Number.parseInt(String(option), 10);
  return ' '.repeat(Number.isFinite(size) && size >= 0 && size <= 8 ? size : 2);
}

/**
 * Re-indents valid JSON text. An empty `unit` produces minified output.
 *
 * @param {string} text valid JSON
 * @param {string} unit one level of indentation, for example "  " or "\t"
 * @returns {string}
 */
export function reformatJson(text, unit) {
  const pretty = unit !== '';
  const n = text.length;
  /** @type {string[]} */
  const indents = [''];
  const newline = (depth) => {
    while (indents.length <= depth) indents.push(indents[indents.length - 1] + unit);
    return '\n' + indents[depth];
  };

  /** @type {string[]} */
  const chunks = [];
  let buf = '';
  let depth = 0;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  while (i < n) {
    const c = text.charCodeAt(i);

    if (c === 34) {
      // Find the closing quote: the first quote not preceded by an odd
      // number of backslashes.
      let q = i;
      for (;;) {
        q = text.indexOf('"', q + 1);
        if (q === -1) {
          q = n - 1;
          break;
        }
        let backslashes = 0;
        for (let k = q - 1; text.charCodeAt(k) === 92; k--) backslashes++;
        if (backslashes % 2 === 0) break;
      }
      buf += text.slice(i, q + 1);
      i = q + 1;
    } else if (c === 123 || c === 91) {
      let j = i + 1;
      while (j < n && isSpace(text.charCodeAt(j))) j++;
      const close = c === 123 ? 125 : 93;
      if (text.charCodeAt(j) === close) {
        buf += c === 123 ? '{}' : '[]';
        i = j + 1;
      } else {
        depth++;
        buf += text[i];
        if (pretty) buf += newline(depth);
        i++;
      }
    } else if (c === 125 || c === 93) {
      depth--;
      if (pretty) buf += newline(depth);
      buf += text[i];
      i++;
    } else if (c === 44) {
      buf += pretty ? ',' + newline(depth) : ',';
      i++;
    } else if (c === 58) {
      buf += pretty ? ': ' : ':';
      i++;
    } else if (isSpace(c)) {
      i++;
    } else {
      let j = i + 1;
      while (j < n && !isDelimiter(text.charCodeAt(j))) j++;
      buf += text.slice(i, j);
      i = j;
    }

    if (buf.length > 65536) {
      chunks.push(buf);
      buf = '';
    }
  }

  chunks.push(buf);
  return chunks.join('');
}

/**
 * @param {string} text valid JSON
 * @param {IndentOption} [indent]
 */
export function formatJson(text, indent = '2') {
  return reformatJson(text, indentUnit(indent));
}

/** @param {string} text valid JSON */
export function minifyJson(text) {
  return reformatJson(text, '');
}

/**
 * Serialises a value like JSON.stringify, with optional deep key sorting.
 * Keys are sorted by UTF-16 code unit, the same order Array#sort uses, and
 * the order is applied while writing, so numeric-looking keys sort as text
 * too ("10" before "9").
 *
 * @param {unknown} value
 * @param {{ indent?: string, sortKeys?: boolean }} [options] indent is the unit itself
 * @returns {string}
 */
export function stringifyJson(value, { indent = '  ', sortKeys = false } = {}) {
  const pretty = indent !== '';
  /** @type {string[]} */
  const indents = [''];
  const pad = (depth) => {
    while (indents.length <= depth) indents.push(indents[indents.length - 1] + indent);
    return indents[depth];
  };

  /**
   * @param {unknown} node
   * @param {number} depth
   * @returns {string}
   */
  const write = (node, depth) => {
    if (isJsonNumber(node)) return node.text;
    if (node === null || typeof node !== 'object') {
      const out = JSON.stringify(node);
      return out === undefined ? 'null' : out;
    }

    if (Array.isArray(node)) {
      if (node.length === 0) return '[]';
      const items = node.map((item) => write(item, depth + 1));
      return pretty
        ? `[\n${pad(depth + 1)}${items.join(`,\n${pad(depth + 1)}`)}\n${pad(depth)}]`
        : `[${items.join(',')}]`;
    }

    const record = /** @type {Record<string, unknown>} */ (node);
    const keys = Object.keys(record).filter((key) => record[key] !== undefined);
    if (sortKeys) keys.sort();
    if (keys.length === 0) return '{}';
    const sep = pretty ? ': ' : ':';
    const members = keys.map((key) => JSON.stringify(key) + sep + write(record[key], depth + 1));
    return pretty
      ? `{\n${pad(depth + 1)}${members.join(`,\n${pad(depth + 1)}`)}\n${pad(depth)}}`
      : `{${members.join(',')}}`;
  };

  return write(value, 0);
}

/**
 * A copy of the value with object keys sorted at every level. Arrays keep
 * their order. Note that JavaScript always lists integer-like keys first,
 * so use stringifyJson with sortKeys when exact text order matters.
 *
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function sortKeysDeep(value) {
  if (Array.isArray(value)) return /** @type {T} */ (value.map(sortKeysDeep));
  if (value === null || typeof value !== 'object' || isJsonNumber(value)) return value;
  const record = /** @type {Record<string, unknown>} */ (value);
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.keys(record).sort()) out[key] = sortKeysDeep(record[key]);
  return /** @type {T} */ (out);
}

/** @param {number} c */
function isSpace(c) {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

/** @param {number} c */
function isDelimiter(c) {
  return c === 44 || c === 58 || c === 93 || c === 125 || isSpace(c);
}
