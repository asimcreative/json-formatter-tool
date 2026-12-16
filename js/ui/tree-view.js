import { el, icon } from './dom.js';
import { kindOf, isContainer, keysOf, childCount, summarize, previewScalar, groupRanges, rangeLabel } from '../lib/tree-model.js';

/**
 * Collapsible tree following the WAI-ARIA tree view pattern. Children are
 * only built when a node is first expanded, and long arrays and objects are
 * split into groups of 100, so even very large documents open instantly.
 *
 * @typedef {Array<string | number>} Segments
 * @typedef {{
 *   value: unknown,
 *   segments: Segments,
 *   keys?: Array<string | number>,
 *   range?: { start: number, end: number },
 *   built: boolean,
 * }} NodeData
 */

const EXPAND_ALL_LIMIT = 3000;

/**
 * @param {HTMLUListElement} container the element with role="tree"
 * @param {{ onSelect: (segments: Segments, value: unknown) => void, onCopyPath: (segments: Segments) => void }} handlers
 */
export function createTreeView(container, { onSelect, onCopyPath }) {
  /** @type {WeakMap<HTMLElement, NodeData>} */
  const data = new WeakMap();
  /** @type {HTMLElement | null} */
  let selected = null;

  // ----- Building -----

  /**
   * @param {{ label: Node, value: unknown, segments: Segments, level: number, setSize: number, position: number, range?: { start: number, end: number }, keys?: Array<string | number> }} options
   */
  const makeItem = ({ label, value, segments, level, setSize, position, range, keys }) => {
    const expandable = range !== undefined || (isContainer(value) && childCount(value) > 0);
    const item = el('li', {
      role: 'treeitem',
      'aria-level': level,
      'aria-setsize': setSize,
      'aria-posinset': position,
      'aria-selected': 'false',
      'aria-expanded': expandable ? 'false' : null,
      tabindex: '-1',
    });

    const twisty = el('span', { class: expandable ? 'twisty' : 'twisty is-leaf', 'aria-hidden': 'true' }, icon('chevron'));
    const row = el('div', { class: 'node-row' }, twisty, label);

    if (range) {
      row.append(el('span', { class: 'node-summary', text: ` ${range.end - range.start} entries` }));
    } else {
      row.append(el('span', { class: 'node-sep', text: ': ' }));
      if (isContainer(value)) {
        row.append(el('span', { class: 'node-summary', text: summarize(value) }));
      } else {
        const kind = kindOf(value);
        const tokenClass = { string: 'tok-str', number: 'tok-num', boolean: 'tok-bool', null: 'tok-null' }[kind] ?? '';
        row.append(el('span', { class: tokenClass, text: previewScalar(value) }));
      }
      row.append(el('button', { class: 'node-copy', type: 'button', tabindex: '-1', 'aria-hidden': 'true', 'data-copy': '', text: 'Copy path' }));
    }

    item.append(row);
    data.set(item, { value, segments, range, keys, built: false });
    return item;
  };

  /**
   * @param {string | number | null} key
   * @param {boolean} isRoot
   */
  const keyLabel = (key, isRoot) => {
    if (isRoot) return el('span', { class: 'node-index', text: '$' });
    if (typeof key === 'number') return el('span', { class: 'node-index', text: String(key) });
    return el('span', { class: 'node-key', text: JSON.stringify(key) });
  };

  /**
   * Creates the child list of an expandable item the first time it opens.
   *
   * @param {HTMLElement} item
   */
  const build = (item) => {
    const node = data.get(item);
    if (!node || node.built) return;
    node.built = true;

    const level = Number(item.getAttribute('aria-level')) + 1;
    const keys = node.keys ?? keysOf(node.value);
    const start = node.range ? node.range.start : 0;
    const end = node.range ? node.range.end : keys.length;
    const group = el('ul', { role: 'group' });
    const groups = groupRanges(start, end);

    if (groups) {
      groups.forEach((range, index) => {
        group.append(
          makeItem({
            label: el('span', { class: 'node-group', text: rangeLabel(range) }),
            value: node.value,
            segments: node.segments,
            level,
            setSize: groups.length,
            position: index + 1,
            range,
            keys,
          }),
        );
      });
    } else {
      const record = /** @type {Record<string | number, unknown>} */ (node.value);
      for (let i = start; i < end; i++) {
        const key = keys[i];
        group.append(
          makeItem({
            label: keyLabel(key, false),
            value: record[key],
            segments: [...node.segments, key],
            level,
            setSize: end - start,
            position: i - start + 1,
          }),
        );
      }
    }

    item.append(group);
  };

  // ----- Expanding and selecting -----

  /** @param {HTMLElement} item */
  const isExpanded = (item) => item.getAttribute('aria-expanded') === 'true';

  /**
   * @param {HTMLElement} item
   * @param {boolean} open
   */
  const setExpanded = (item, open) => {
    if (!item.hasAttribute('aria-expanded')) return;
    if (open) build(item);
    item.setAttribute('aria-expanded', String(open));
    const group = groupOf(item);
    if (group) group.hidden = !open;
  };

  /** @param {HTMLElement} item */
  const groupOf = (item) => /** @type {HTMLElement | null} */ (item.querySelector(':scope > ul'));

  /**
   * @param {HTMLElement} item
   * @param {{ focus?: boolean }} [options]
   */
  const select = (item, { focus = true } = {}) => {
    if (selected && selected !== item) {
      selected.setAttribute('aria-selected', 'false');
      selected.tabIndex = -1;
    }
    selected = item;
    item.setAttribute('aria-selected', 'true');
    item.tabIndex = 0;
    if (focus) {
      item.focus({ preventScroll: true });
      item.querySelector(':scope > .node-row')?.scrollIntoView({ block: 'nearest' });
    }
    const node = data.get(item);
    if (node) onSelect(node.segments, node.range ? undefined : node.value);
  };

  // ----- Moving through visible items -----

  /** @param {HTMLElement} item */
  const parentItem = (item) => {
    const parent = item.parentElement?.closest('[role="treeitem"]');
    return parent instanceof HTMLElement && container.contains(parent) ? parent : null;
  };

  /** @param {HTMLElement} item */
  const firstChild = (item) =>
    isExpanded(item) ? /** @type {HTMLElement | null} */ (groupOf(item)?.firstElementChild ?? null) : null;

  /** @param {HTMLElement} item */
  const lastVisible = (item) => {
    let current = item;
    while (isExpanded(current)) {
      const last = /** @type {HTMLElement | null} */ (groupOf(current)?.lastElementChild ?? null);
      if (!last) break;
      current = last;
    }
    return current;
  };

  /** @param {HTMLElement} item */
  const next = (item) => {
    const child = firstChild(item);
    if (child) return child;
    /** @type {HTMLElement | null} */
    let current = item;
    while (current) {
      if (current.nextElementSibling) return /** @type {HTMLElement} */ (current.nextElementSibling);
      current = parentItem(current);
    }
    return null;
  };

  /** @param {HTMLElement} item */
  const previous = (item) => {
    const sibling = /** @type {HTMLElement | null} */ (item.previousElementSibling);
    return sibling ? lastVisible(sibling) : parentItem(item);
  };

  const rootItem = () => /** @type {HTMLElement | null} */ (container.firstElementChild);

  // ----- Events -----

  container.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const item = /** @type {HTMLElement | null} */ (target.closest('[role="treeitem"]'));
    if (!item) return;
    select(item);
    if (target.closest('[data-copy]')) {
      const node = data.get(item);
      if (node) onCopyPath(node.segments);
      return;
    }
    if (target.closest('.twisty')) setExpanded(item, !isExpanded(item));
  });

  container.addEventListener('dblclick', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.closest('[data-copy]') || target.closest('.twisty')) return;
    const item = /** @type {HTMLElement | null} */ (target.closest('[role="treeitem"]'));
    if (item) setExpanded(item, !isExpanded(item));
  });

  container.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const item = /** @type {HTMLElement | null} */ (
      document.activeElement instanceof HTMLElement ? document.activeElement.closest('[role="treeitem"]') : null
    );
    if (!item || !container.contains(item)) return;

    /** @type {HTMLElement | null} */
    let target = null;
    switch (event.key) {
      case 'ArrowDown':
        target = next(item);
        break;
      case 'ArrowUp':
        target = previous(item);
        break;
      case 'ArrowRight':
        if (item.hasAttribute('aria-expanded')) {
          if (isExpanded(item)) target = firstChild(item);
          else setExpanded(item, true);
        }
        break;
      case 'ArrowLeft':
        if (isExpanded(item)) setExpanded(item, false);
        else target = parentItem(item);
        break;
      case 'Home':
        target = rootItem();
        break;
      case 'End': {
        const root = rootItem();
        target = root ? lastVisible(/** @type {HTMLElement} */ (container.lastElementChild ?? root)) : null;
        break;
      }
      case 'Enter':
      case ' ':
        setExpanded(item, !isExpanded(item));
        break;
      case 'c':
      case 'C': {
        const node = data.get(item);
        if (node) onCopyPath(node.segments);
        break;
      }
      default:
        return;
    }

    event.preventDefault();
    if (target) select(target);
  });

  // ----- Public API -----

  return {
    /**
     * Replaces the tree with a new value. The root starts expanded.
     *
     * @param {unknown} value
     */
    render(value) {
      selected = null;
      const root = makeItem({ label: keyLabel(null, true), value, segments: [], level: 1, setSize: 1, position: 1 });
      container.replaceChildren(root);
      setExpanded(root, true);
      select(root, { focus: false });
    },

    clear() {
      selected = null;
      container.replaceChildren();
    },

    /**
     * Expands nodes breadth first until about EXPAND_ALL_LIMIT rows exist.
     *
     * @returns {boolean} true when everything could be expanded
     */
    expandAll() {
      const root = rootItem();
      if (!root) return true;
      let created = container.querySelectorAll('[role="treeitem"]').length;
      /** @type {HTMLElement[]} */
      let level = [root];
      while (level.length > 0) {
        /** @type {HTMLElement[]} */
        const nextLevel = [];
        for (const item of level) {
          if (!item.hasAttribute('aria-expanded')) continue;
          const node = data.get(item);
          if (!node) continue;
          if (!node.built) {
            const size = node.range
              ? Math.min(node.range.end - node.range.start, 100)
              : Math.min(childCount(node.value), 100);
            if (created + size > EXPAND_ALL_LIMIT) return false;
            created += size;
          }
          setExpanded(item, true);
          const group = groupOf(item);
          if (group) nextLevel.push(.../** @type {HTMLElement[]} */ (Array.from(group.children)));
        }
        level = nextLevel;
      }
      return true;
    },

    collapseAll() {
      for (const item of container.querySelectorAll('[aria-expanded="true"]')) {
        setExpanded(/** @type {HTMLElement} */ (item), false);
      }
      const root = rootItem();
      if (root) {
        setExpanded(root, true);
        select(root, { focus: false });
      }
    },

    /** Moves keyboard focus into the tree, on the selected node. */
    focus() {
      (selected ?? rootItem())?.focus();
    },
  };
}
