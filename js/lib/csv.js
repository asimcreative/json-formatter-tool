/**
 * JSON to CSV for arrays of objects, following RFC 4180: fields that
 * contain the delimiter, a quote, a line break or edge spaces are wrapped
 * in double quotes, and quotes inside are doubled. Rows end with CRLF.
 */

export class CsvError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'CsvError';
  }
}

/**
 * @typedef {{ delimiter?: string, flatten?: boolean, newline?: string }} CsvOptions
 */

/**
 * Nested objects become dotted columns ("address.city"). Arrays stay in one
 * cell as JSON text, because spreading them over columns rarely helps.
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
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0) {
      flattenObject(/** @type {Record<string, unknown>} */ (value), column + '.', out);
    } else {
      out.set(column, value);
    }
  }
  return out;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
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
  if (item !== null && typeof item === 'object') {
    const record = /** @type {Record<string, unknown>} */ (item);
    return flatten ? flattenObject(record) : new Map(Object.keys(record).map((key) => [key, record[key]]));
  }
  return new Map([['value', item]]);
}

/**
 * @param {unknown} data a JSON array
 * @param {CsvOptions} [options]
 * @returns {{ csv: string, rows: number, columns: string[] }}
 */
export function toCsv(data, { delimiter = ',', flatten = true, newline = '\r\n' } = {}) {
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

  const lines = [columns.map((column) => escapeCell(column, delimiter)).join(delimiter)];
  for (const row of rows) {
    lines.push(columns.map((column) => escapeCell(cellText(row.get(column)), delimiter)).join(delimiter));
  }

  return { csv: lines.join(newline) + newline, rows: rows.length, columns };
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
    if (node === null || typeof node !== 'object' || Array.isArray(node)) continue;
    const record = /** @type {Record<string, unknown>} */ (node);
    for (const key of Object.keys(record)) {
      const value = record[key];
      if (Array.isArray(value) && value.length > 0 && value.every((item) => item !== null && typeof item === 'object' && !Array.isArray(item))) {
        return [...path, key];
      }
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) queue.push([value, [...path, key]]);
    }
  }
  return null;
}
