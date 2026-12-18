import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toJsonPath, toJsPath, valueAt } from '../js/lib/path.js';

test('toJsonPath uses dot notation for identifiers and indexes for arrays', () => {
  assert.equal(toJsonPath([]), '$');
  assert.equal(toJsonPath(['items', 0, 'name']), '$.items[0].name');
  assert.equal(toJsonPath(['_id', 'a1']), '$._id.a1');
});

test('toJsonPath brackets keys with "$", which RFC 9535 shorthand does not allow', () => {
  assert.equal(toJsonPath(['_id', '$ref', 'a1']), "$._id['$ref'].a1");
  assert.equal(toJsonPath(['$schema']), "$['$schema']");
  assert.equal(toJsonPath(['price$']), "$['price$']");
  // JavaScript identifiers may contain "$", so the accessor keeps dot notation.
  assert.equal(toJsPath(['$ref']), 'data.$ref');
});

test('toJsonPath quotes keys that are not identifiers', () => {
  assert.equal(toJsonPath(['first name']), "$['first name']");
  assert.equal(toJsonPath(['1abc']), "$['1abc']");
  assert.equal(toJsonPath(['']), "$['']");
  assert.equal(toJsonPath(['0']), "$['0']");
  assert.equal(toJsonPath(["it's"]), "$['it\\'s']");
  assert.equal(toJsonPath(['say "hi"']), `$['say "hi"']`);
  assert.equal(toJsonPath(['back\\slash']), "$['back\\\\slash']");
  assert.equal(toJsonPath(['line\nbreak']), "$['line\\nbreak']");
  assert.equal(toJsonPath(['a.b', 2]), "$['a.b'][2]");
});

test('toJsPath produces a working accessor', () => {
  const data = { items: [{ 'first name': 'Ada', meta: { 'x-y': 1 } }] };
  const path = toJsPath(['items', 0, 'first name']);
  assert.equal(path, 'data.items[0]["first name"]');
  assert.equal(new Function('data', `return ${path}`)(data), 'Ada');
  assert.equal(toJsPath(['items', 0, 'meta', 'x-y'], 'json'), 'json.items[0].meta["x-y"]');
});

test('valueAt follows a path and rejects mismatched segments', () => {
  const data = { a: [{ b: 'x' }], 0: 'zero' };
  assert.equal(valueAt(data, ['a', 0, 'b']), 'x');
  assert.equal(valueAt(data, ['0']), 'zero');
  assert.equal(valueAt(data, [0]), undefined);
  assert.equal(valueAt(data, ['a', '0']), undefined);
  assert.equal(valueAt(data, ['missing']), undefined);
  assert.equal(valueAt(data, ['a', 0, 'b', 'c']), undefined);
  assert.equal(valueAt(data, ['toString']), undefined);
  assert.equal(valueAt(data, []), data);
});
