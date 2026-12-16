import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indentUnit, formatJson, minifyJson, reformatJson, stringifyJson, sortKeysDeep } from '../js/lib/format.js';

const messy = ' { "b" :1,"a":[ 1 ,2,{ }, [ ] ,{"x":null}],\n\t"s":"a, b: {c} [d]" } ';

test('indentUnit maps options to whitespace', () => {
  assert.equal(indentUnit('2'), '  ');
  assert.equal(indentUnit('4'), '    ');
  assert.equal(indentUnit('tab'), '\t');
  assert.equal(indentUnit('nonsense'), '  ');
});

test('formatJson matches JSON.stringify output for ordinary data', () => {
  const expected = JSON.stringify(JSON.parse(messy), null, 2);
  assert.equal(formatJson(messy, '2'), expected);
  assert.equal(formatJson(messy, '4'), JSON.stringify(JSON.parse(messy), null, 4));
  assert.equal(formatJson(messy, 'tab'), JSON.stringify(JSON.parse(messy), null, '\t'));
});

test('minifyJson matches JSON.stringify without spacing', () => {
  assert.equal(minifyJson(messy), JSON.stringify(JSON.parse(messy)));
});

test('keeps punctuation and escapes inside strings untouched', () => {
  const text = '{"q":"say \\"hi\\", {ok} [1]: done\\\\","t":"\\\\"}';
  assert.equal(minifyJson(text), text);
  assert.deepEqual(JSON.parse(formatJson(text)), JSON.parse(text));
});

test('preserves big numbers, key order and duplicates exactly', () => {
  const text = '{"b":1,"10":2,"9":3,"big":12345678901234567890,"tiny":0.10000000000000000001,"b":4}';
  assert.equal(minifyJson(text), text);
  const pretty = formatJson(text);
  assert.match(pretty, /"big": 12345678901234567890/);
  assert.match(pretty, /"tiny": 0.10000000000000000001/);
  assert.ok(pretty.indexOf('"10"') > pretty.indexOf('"b"'));
});

test('writes empty containers compactly, even with inner whitespace', () => {
  assert.equal(formatJson('{"a":[  ],"b":{\n}}'), '{\n  "a": [],\n  "b": {}\n}');
});

test('formats top-level scalars and strips a byte order mark', () => {
  assert.equal(formatJson('  42 '), '42');
  assert.equal(formatJson('"x"'), '"x"');
  assert.equal(minifyJson('\ufeff[1, 2]'), '[1,2]');
});

test('reformatJson with an empty unit minifies', () => {
  assert.equal(reformatJson('[ 1, { "a" : true } ]', ''), '[1,{"a":true}]');
});

test('handles large input quickly', () => {
  const big = JSON.stringify(Array.from({ length: 50000 }, (_, i) => ({ id: i, name: `item ${i}`, tags: ['a', 'b'] })));
  const started = performance.now();
  const pretty = formatJson(big);
  const elapsed = performance.now() - started;
  assert.equal(pretty, JSON.stringify(JSON.parse(big), null, 2));
  assert.ok(elapsed < 2000, `took ${elapsed}ms`);
});

test('stringifyJson matches JSON.stringify by default', () => {
  const value = { b: 1, a: [1, 'two', null, { c: false }], e: {}, f: [] };
  assert.equal(stringifyJson(value), JSON.stringify(value, null, 2));
  assert.equal(stringifyJson(value, { indent: '' }), JSON.stringify(value));
  assert.equal(stringifyJson(value, { indent: '\t' }), JSON.stringify(value, null, '\t'));
  assert.equal(stringifyJson('a"b'), '"a\\"b"');
});

test('stringifyJson sorts keys deeply in text order', () => {
  const value = { b: 1, a: { z: 1, y: [{ d: 1, c: 2 }] }, 10: 'x', 9: 'y' };
  const out = stringifyJson(value, { indent: '', sortKeys: true });
  assert.equal(out, '{"10":"x","9":"y","a":{"y":[{"c":2,"d":1}],"z":1},"b":1}');
});

test('sortKeysDeep returns a sorted copy and leaves the input alone', () => {
  const value = { b: [{ y: 1, x: 2 }], a: 1 };
  const sorted = sortKeysDeep(value);
  assert.deepEqual(Object.keys(sorted), ['a', 'b']);
  assert.deepEqual(Object.keys(sorted.b[0]), ['x', 'y']);
  assert.deepEqual(Object.keys(value), ['b', 'a']);
});
