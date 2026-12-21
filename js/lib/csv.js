/**
 * JSON to CSV for arrays of objects, following RFC 4180: fields that
 * contain the delimiter, a quote, a line break or edge spaces are wrapped
 * in double quotes, and quotes inside are doubled. Rows end with CRLF.
 *
 * By default, text that a spreadsheet would run as a formula gets a
 * leading single quote (see guardFormula).
 */

import { isJsonNumber } from './json-number.js';

export class CsvError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'CsvError';
  }
}

/**
 * @typedef {{ delimiter?: string, flatten?: boolean, newline?: string, formulaGuard?: boolean }} CsvOptions
 */

/** First characters that make Excel, LibreOffice or Google Sheets read a cell as a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** A plain decimal number such as -5, +3.5 or 1e3, which a spreadsheet reads as a number, never as a formula. */
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * True when a value would be read as a formula by a spreadsheet. Only
 * strings are checked: a JSON number such as -5 is real data and is written
 * as it is. A string that is just a plain number ("-5", "+923001234567") is
 * left alone too, because it cannot run anything. Every other string
 * starting with =, +, -, @, a tab or a carriage return needs a guard.
 *
 * @param {unknown} value
 */
export function needsFormulaGuard(value) {
  return typeof value === 'string' && FORMULA_START.test(value) && !PLAIN_NUMBER.test(value);
}

/**
 * Guards against spreadsheet formula injection (CSV injection) by putting a
 * single quote in front of a string that needsFormulaGuard, so spreadsheets
 * read it as text. The quote is part of the cell, so other programs reading
 * the file will see it.
 *
 * @param {unknown} value
 */
export function guardFormula(value) {
  return needsFormulaGuard(value) ? `'${value}` : value;
}

/**
 * A JSON object (not an array, not null, not a kept big number).
 *
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !isJsonNumber(value);
}

/**
 * Nested objects become dotted columns ("address.city"). Arrays stay in one
 * cell as JSON text, because spreading them over columns rarely helps.
 *
 * A key that itself contains a dot can give the same column name as a nested
 * value: { a: { b: 1 }, "a.b": 2 }. The later one becomes "a.b (2)", so both
 * values stay in the file.
 *
 * @param {Record<string, unknown>} object
 * @param {string} [prefix]
 * @param {Map<string, unknown>} [out]
 * @returns {Map<string, unknown>}
 */
export function flattenObject(object, prefix = '', out = new Map()) {
  for (const key of Object.keys(object)) {
    const value = object[key];
    const column = prefix + key;
    if (isRecord(value) && Object.keys(value).length > 0) {
      flattenObject(/** @type {Record<string, unknown>} */ (value), column + '.', out);
    } else {
      out.set(uniqueColumn(column, out), value);
    }
  }
  return out;
}

/**
 * @param {string} column
 * @param {Map<string, unknown>} taken
 * @returns {string}
 */
function uniqueColumn(column, taken) {
  let name = column;
  for (let n = 2; taken.has(name); n += 1) name = `${column} (${n})`;
  return name;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (isJsonNumber(value)) return value.text;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/**
 * @param {string} text
 * @param {string} delimiter
 */
export function escapeCell(text, delimiter) {
  const needsQuotes =
    text.includes(delimiter) || text.includes('"') || text.includes('\n') || text.includes('\r') || /^\s|\s$/.test(text);
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Turns one array item into column/value pairs.
 *
 * @param {unknown} item
 * @param {boolean} flatten
 * @returns {Map<string, unknown>}
 */
function rowOf(item, flatten) {
  if (Array.isArray(item)) {
    return new Map(item.map((value, index) => [String(index), value]));
  }
  if (isRecord(item)) {
    const record = /** @type {Record<string, unknown>} */ (item);
    return flatten ? flattenObject(record) : new Map(Object.keys(record).map((key) => [key, record[key]]));
  }
  return new Map([['value', item]]);
}

/**
 * @param {unknown} data a JSON array
 * @param {CsvOptions} [options]
 * @returns {{ csv: string, rows: number, columns: string[], guarded: number }} guarded counts cells given a leading quote
 */
export function toCsv(data, { delimiter = ',', flatten = true, newline = '\r\n', formulaGuard = true } = {}) {
  if (!Array.isArray(data)) {
    throw new CsvError('CSV needs a JSON array at the top level, for example [{"name": "Ada"}, {"name": "Alan"}].');
  }
  if (data.length === 0) {
    throw new CsvError('The array is empty, so there are no rows to export.');
  }

  const rows = data.map((item) => rowOf(item, flatten));
  /** @type {string[]} */
  const columns = [];
  const known = new Set();
  for (const row of rows) {
    for (const column of row.keys()) {
      if (!known.has(column)) {
        known.add(column);
        columns.push(column);
      }
    }
  }

  let guarded = 0;
  /** @param {unknown} value */
  const cell = (value) => {
    if (formulaGuard && needsFormulaGuard(value)) {
      guarded++;
      return escapeCell(`'${value}`, delimiter);
    }
    return escapeCell(cellText(value), delimiter);
  };

  const lines = [columns.map(cell).join(delimiter)];
  for (const row of rows) {
    lines.push(columns.map((column) => cell(row.get(column))).join(delimiter));
  }

  return { csv: lines.join(newline) + newline, rows: rows.length, columns, guarded };
}

/**
 * Finds the first array in the data that looks like a table: the root
 * itself, or the first array of objects found by walking object values
 * breadth first. Returns its path, or null.
 *
 * @param {unknown} data
 * @returns {Array<string | number> | null}
 */
export function findTablePath(data) {
  if (Array.isArray(data)) return [];
  /** @type {Array<[unknown, Array<string | number>]>} */
  const queue = [[data, []]];
  while (queue.length > 0) {
    const [node, path] = /** @type {[unknown, Array<string | number>]} */ (queue.shift());
    if (!isRecord(node)) continue;
    const record = /** @type {Record<string, unknown>} */ (node);
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (Array.isArray(value) && value.length > 0 && value.every(isRecord)) {
        return [...path, key];
      }
      if (isRecord(value)) queue.push([value, [...path, key]]);
    }
  }
  return null;
}
