import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  kindOf,
  isContainer,
  keysOf,
  childCount,
  summarize,
  previewScalar,
  groupRanges,
  rangeLabel,
  countNodes,
} from '../js/lib/tree-model.js';

test('kindOf names every JSON type', () => {
  assert.equal(kindOf(null), 'null');
  assert.equal(kindOf([]), 'array');
  assert.equal(kindOf({}), 'object');
  assert.equal(kindOf('x'), 'string');
  assert.equal(kindOf(1), 'number');
  assert.equal(kindOf(false), 'boolean');
  assert.equal(isContainer([]), true);
  assert.equal(isContainer(null), false);
});

test('keysOf and childCount', () => {
  assert.deepEqual(keysOf(['a', 'b']), [0, 1]);
  assert.deepEqual(keysOf({ x: 1, y: 2 }), ['x', 'y']);
  assert.deepEqual(keysOf(5), []);
  assert.equal(childCount({ a: 1 }), 1);
  assert.equal(childCount('abc'), 0);
});

test('summarize describes containers with correct plurals', () => {
  assert.equal(summarize([]), '[ 0 items ]');
  assert.equal(summarize([1]), '[ 1 item ]');
  assert.equal(summarize({ a: 1, b: 2 }), '{ 2 keys }');
  assert.equal(summarize({ a: 1 }), '{ 1 key }');
  assert.equal(summarize('hi'), '"hi"');
});

test('previewScalar truncates long strings but keeps the closing quote', () => {
  assert.equal(previewScalar(42), '42');
  assert.equal(previewScalar(null), 'null');
  const long = previewScalar('a'.repeat(50), 10);
  assert.equal(long, '"aaaaaaa…"');
  assert.equal(long.length, 10);
});

test('groupRanges leaves small containers alone', () => {
  assert.equal(groupRanges(0, 100), null);
  assert.equal(groupRanges(0, 5, 10), null);
});

test('groupRanges splits into groups that cover every index once', () => {
  const groups = groupRanges(0, 250);
  assert.deepEqual(groups, [
    { start: 0, end: 100 },
    { start: 100, end: 200 },
    { start: 200, end: 250 },
  ]);
  assert.equal(rangeLabel(groups[2]), '[200 … 249]');
});

test('groupRanges nests for very large counts', () => {
  const groups = groupRanges(0, 1_000_000);
  assert.equal(groups.length, 100);
  assert.deepEqual(groups[0], { start: 0, end: 10000 });
  const inner = groupRanges(groups[0].start, groups[0].end);
  assert.equal(inner.length, 100);
  assert.deepEqual(inner[1], { start: 100, end: 200 });
  assert.equal(groupRanges(100, 200), null);

  const odd = groupRanges(0, 12345);
  assert.ok(odd.length <= 100);
  assert.equal(odd[odd.length - 1].end, 12345);
});

test('countNodes counts nodes and depth', () => {
  assert.deepEqual(countNodes(1), { nodes: 1, depth: 0, complete: true });
  assert.deepEqual(countNodes({ a: [1, 2, { b: null }] }), { nodes: 6, depth: 3, complete: true });
  const limited = countNodes(Array.from({ length: 100 }, () => [1]), 10);
  assert.equal(limited.nodes, 10);
  assert.equal(limited.complete, false);
});

test('countNodes copes with deep nesting', () => {
  let deep = [];
  for (let i = 0; i < 50000; i++) deep = [deep];
  assert.equal(countNodes(deep).depth, 50000);
});
