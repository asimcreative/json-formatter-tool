/**
 * Pure helpers behind the tree view. The view only renders a node's
 * children when it is expanded, and splits long arrays and objects into
 * groups ([0 … 99], [100 … 199], …) so a list with a million items never
 * puts a million rows on the page.
 */

import { isJsonNumber } from './json-number.js';

export const GROUP_SIZE = 100;

/**
 * @param {unknown} value
 * @returns {'null' | 'array' | 'object' | 'string' | 'number' | 'boolean'}
 */
export function kindOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (isJsonNumber(value)) return 'number';
  const type = typeof value;
  if (type === 'object') return 'object';
  if (type === 'string' || type === 'number' || type === 'boolean') return type;
  return 'null';
}

/** @param {unknown} value */
export function isContainer(value) {
  return value !== null && typeof value === 'object' && !isJsonNumber(value);
}

/**
 * Keys of a container in display order: indexes for arrays, own keys for
 * objects.
 *
 * @param {unknown} value
 * @returns {Array<string | number>}
 */
export function keysOf(value) {
  if (Array.isArray(value)) return Array.from({ length: value.length }, (_, i) => i);
  if (isContainer(value)) return Object.keys(/** @type {object} */ (value));
  return [];
}

/** @param {unknown} value */
export function childCount(value) {
  if (Array.isArray(value)) return value.length;
  if (isContainer(value)) return Object.keys(/** @type {object} */ (value)).length;
  return 0;
}

/**
 * Short description of a container, shown next to a collapsed node.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function summarize(value) {
  const count = childCount(value);
  if (Array.isArray(value)) return `[ ${count} ${count === 1 ? 'item' : 'items'} ]`;
  if (isContainer(value)) return `{ ${count} ${count === 1 ? 'key' : 'keys'} }`;
  return previewScalar(value);
}

/**
 * A scalar as JSON text, cut to `max` characters with an ellipsis.
 *
 * @param {unknown} value
 * @param {number} [max]
 * @returns {string}
 */
export function previewScalar(value, max = 200) {
  const text = isJsonNumber(value) ? value.text : (JSON.stringify(value) ?? 'null');
  if (text.length <= max) return text;
  return text.slice(0, Math.max(1, max - 2)) + '…' + (typeof value === 'string' ? '"' : '');
}

/**
 * Splits `count` children into groups so no level shows more than `size`
 * rows. Returns null when no grouping is needed. Very large counts get
 * nested groups: the step grows by a factor of `size` until there are at
 * most `size` groups.
 *
 * @param {number} start inclusive
 * @param {number} end exclusive
 * @param {number} [size]
 * @returns {Array<{ start: number, end: number }> | null}
 */
export function groupRanges(start, end, size = GROUP_SIZE) {
  const count = end - start;
  if (count <= size) return null;
  let step = size;
  while (Math.ceil(count / step) > size) step *= size;
  const groups = [];
  for (let from = start; from < end; from += step) {
    groups.push({ start: from, end: Math.min(end, from + step) });
  }
  return groups;
}

/**
 * Label for a group of children, by position.
 *
 * @param {{ start: number, end: number }} range
 * @returns {string}
 */
export function rangeLabel(range) {
  return `[${range.start} … ${range.end - 1}]`;
}

/**
 * Counts every node and the maximum nesting depth with an explicit stack.
 * `nodes` includes the root. Visiting stops after `limit` nodes so huge
 * documents stay responsive; `complete` says whether everything was seen.
 *
 * @param {unknown} value
 * @param {number} [limit]
 * @returns {{ nodes: number, depth: number, complete: boolean }}
 */
export function countNodes(value, limit = Infinity) {
  /** @type {Array<[unknown, number]>} */
  const stack = [[value, 0]];
  let nodes = 0;
  let depth = 0;

  while (stack.length > 0) {
    const [node, level] = /** @type {[unknown, number]} */ (stack.pop());
    nodes++;
    if (level > depth) depth = level;
    if (nodes >= limit) return { nodes, depth, complete: stack.length === 0 && !hasChildren(node) };
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push([node[i], level + 1]);
    } else if (isContainer(node)) {
      const record = /** @type {Record<string, unknown>} */ (node);
      for (const key of Object.keys(record)) stack.push([record[key], level + 1]);
    }
  }

  return { nodes, depth, complete: true };
}

/** @param {unknown} node */
function hasChildren(node) {
  return childCount(node) > 0;
}
