/**
 * Builds readable paths to a node, for the "copy path" buttons.
 *
 * A path is a list of segments: numbers are array indexes, strings are
 * object keys.
 *
 * @typedef {Array<string | number>} Segments
 */

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

// RFC 9535 member-name-shorthand (ASCII part): a letter or "_", then
// letters, digits or "_". Unlike JavaScript, "$" is not allowed, so keys
// such as "$ref" or "$schema" need bracket notation.
const JSONPATH_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * JSONPath, as in RFC 9535: $.items[0].name, with bracket notation and
 * single quotes for keys that are not plain identifiers: $['first name'].
 *
 * @param {Segments} segments
 * @returns {string}
 */
export function toJsonPath(segments) {
  let out = '$';
  for (const segment of segments) {
    if (typeof segment === 'number') out += `[${segment}]`;
    else if (JSONPATH_NAME.test(segment)) out += `.${segment}`;
    else out += `['${escapeSingleQuoted(segment)}']`;
  }
  return out;
}

/**
 * A JavaScript accessor for the same node: data.items[0]["first name"].
 *
 * @param {Segments} segments
 * @param {string} [root]
 * @returns {string}
 */
export function toJsPath(segments, root = 'data') {
  let out = root;
  for (const segment of segments) {
    if (typeof segment === 'number') out += `[${segment}]`;
    else if (IDENTIFIER.test(segment)) out += `.${segment}`;
    else out += `[${JSON.stringify(segment)}]`;
  }
  return out;
}

/**
 * Reads the value at a path. Returns undefined when the path does not
 * exist.
 *
 * @param {unknown} value
 * @param {Segments} segments
 * @returns {unknown}
 */
export function valueAt(value, segments) {
  let node = value;
  for (const segment of segments) {
    if (node === null || typeof node !== 'object') return undefined;
    if (Array.isArray(node) !== (typeof segment === 'number')) return undefined;
    if (!Object.prototype.hasOwnProperty.call(node, segment)) return undefined;
    node = /** @type {any} */ (node)[segment];
  }
  return node;
}

/** @param {string} key */
function escapeSingleQuoted(key) {
  // Reuse JSON escaping for backslashes and control characters, then swap
  // the quote style: unescape double quotes, escape single quotes.
  return JSON.stringify(key).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'");
}
