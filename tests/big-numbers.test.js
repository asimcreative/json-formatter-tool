import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJson } from '../js/lib/parse.js';
import { stringifyJson, sortKeysDeep } from '../js/lib/format.js';
import { toYaml } from '../js/lib/yaml-emit.js';
import { toCsv, findTablePath } from '../js/lib/csv.js';
import { kindOf, isContainer, previewScalar, countNodes, childCount } from '../js/lib/tree-model.js';
import { parseYaml } from '../js/lib/yaml-parse.js';
import { decimalParts, isExactNumber, isJsonNumber, JsonNumber, toJsonNumberText, yamlNumberText } from '../js/lib/json-number.js';

const TEXT =
  '{"z":1,"id":12345678901234567890,"neg":-98765432109876543210,"tiny":0.10000000000000000001,' +
  '"huge":1E400,"under":1e-400,"safe":9007199254740991,"pow":9007199254740992,"over":9007199254740993,' +
  '"list":[{"n":12345678901234567891}],"plain":1.5}';

/** @returns {Record<string, any>} */
function parsed() {
  const result = parseJson(TEXT);
  assert.equal(result.ok, true);
  return /** @type {any} */ (result).value;
}

test('parseJson keeps numbers JavaScript would round, and only those', () => {
  const result = /** @type {any} */ (parseJson(TEXT));
  const value = result.value;
  assert.equal(result.inexact, 7);
  for (const key of ['id', 'neg', 'tiny', 'huge', 'under', 'over']) assert.ok(isJsonNumber(value[key]), key);
  assert.equal(value.id.text, '12345678901234567890');
  assert.equal(value.huge.text, '1E400');
  assert.equal(value.list[0].n.text, '12345678901234567891');
  assert.equal(value.safe, 9007199254740991);
  assert.equal(value.pow, 9007199254740992);
  assert.equal(value.plain, 1.5);
  assert.deepEqual(parseJson('{"a":[1,2.5,-3e2,"12345678901234567890"]}'), { ok: true, value: { a: [1, 2.5, -300, '12345678901234567890'] }, inexact: 0 });
});

test('Sort keys keeps big numbers exactly', () => {
  const out = stringifyJson(sortKeysDeep(parsed()), { indent: '', sortKeys: true });
  assert.equal(
    out,
    '{"huge":1E400,"id":12345678901234567890,"list":[{"n":12345678901234567891}],"neg":-98765432109876543210,' +
      '"over":9007199254740993,"plain":1.5,"pow":9007199254740992,"safe":9007199254740991,' +
      '"tiny":0.10000000000000000001,"under":1e-400,"z":1}',
  );
});

test('the tree shows big numbers exactly, as numbers and not containers', () => {
  const value = parsed();
  assert.equal(kindOf(value.id), 'number');
  assert.equal(isContainer(value.id), false);
  assert.equal(childCount(value.id), 0);
  assert.equal(previewScalar(value.id), '12345678901234567890');
  assert.equal(previewScalar(value.tiny), '0.10000000000000000001');
  assert.deepEqual(countNodes(value), { nodes: 14, depth: 3, complete: true });
});

test('YAML keeps big numbers exactly', () => {
  const yaml = toYaml(parsed());
  assert.match(yaml, /^id: 12345678901234567890$/m);
  assert.match(yaml, /^neg: -98765432109876543210$/m);
  assert.match(yaml, /^tiny: 0\.10000000000000000001$/m);
  assert.match(yaml, /^huge: 1\.0e\+400$/m);
  assert.match(yaml, /^under: 1\.0e-400$/m);
  assert.match(yaml, /^over: 9007199254740993$/m);
  assert.match(yaml, /^ {2}- "n": 12345678901234567891$/m);
  assert.equal(toYaml(new JsonNumber('12345678901234567890')), '12345678901234567890\n');
});

test('YAML written from big numbers reads back exactly', () => {
  const back = /** @type {any} */ (parseYaml(toYaml(parsed())));
  assert.equal(stringifyJson(back.id), '12345678901234567890');
  assert.equal(stringifyJson(back.tiny), '0.10000000000000000001');
  assert.equal(stringifyJson(back.huge), '1.0e+400');
  assert.equal(back.safe, 9007199254740991);
});

test('YAML input keeps big numbers too', () => {
  const value = /** @type {any} */ (parseYaml('a: +12345678901234567890\nb: 0x1FFFFFFFFFFFFFFFF\nc: .10000000000000000001\nd: 42\ne: 0x1F\n'));
  assert.equal(stringifyJson(value, { indent: '' }), '{"a":12345678901234567890,"b":36893488147419103231,"c":0.10000000000000000001,"d":42,"e":31}');
});

test('CSV keeps big numbers exactly', () => {
  const value = parsed();
  assert.deepEqual(findTablePath(value), ['list']);
  const { csv } = toCsv([{ id: value.id, tiny: value.tiny, neg: value.neg }]);
  assert.equal(csv, 'id,tiny,neg\r\n12345678901234567890,0.10000000000000000001,-98765432109876543210\r\n');
  // An array of big numbers is not a table of objects.
  assert.equal(findTablePath({ ids: [value.id, value.over] }), null);
  assert.equal(toCsv([value.id]).csv, 'value\r\n12345678901234567890\r\n');
});

test('isExactNumber and decimalParts', () => {
  assert.equal(isExactNumber('0.1'), true);
  assert.equal(isExactNumber('1.50'), true);
  assert.equal(isExactNumber('1e21'), true);
  assert.equal(isExactNumber('-0'), true);
  assert.equal(isExactNumber('123456789012345678'), false);
  assert.equal(isExactNumber('100000000000000000000'), true);
  assert.equal(isExactNumber('5e-324'), true);
  assert.equal(isExactNumber('1e-400'), false);
  assert.deepEqual(decimalParts('-012.3400e2'), { negative: true, digits: '1234', exponent: 0 });
  assert.equal(decimalParts('Infinity'), null);
});

test('toJsonNumberText and yamlNumberText', () => {
  assert.equal(toJsonNumberText('+007.50'), '7.50');
  assert.equal(toJsonNumberText('.5e3'), '0.5e3');
  assert.equal(toJsonNumberText('0o777'), '511');
  assert.equal(toJsonNumberText('nope'), null);
  assert.equal(yamlNumberText('12345678901234567890'), '12345678901234567890');
  assert.equal(yamlNumberText('1E400'), '1.0e+400');
  assert.equal(yamlNumberText('2.5e-400'), '2.5e-400');
});

test('long strings and deep nesting do not break the exact-number pass', () => {
  const long = `{"s":${JSON.stringify('a"b\\'.repeat(200000))},"n":12345678901234567890}`;
  const result = /** @type {any} */ (parseJson(long));
  assert.equal(result.ok, true);
  assert.equal(result.value.n.text, '12345678901234567890');
  assert.equal(result.value.s.length, 800000);

  const deep = '['.repeat(20000) + '12345678901234567890' + ']'.repeat(20000);
  assert.equal(/** @type {any} */ (parseJson(deep)).inexact, 1);
});

test('a string that looks like the internal tag is left as a string', () => {
  const result = /** @type {any} */ (parseJson('{"a":"\\u0000json-number-x:1","b":12345678901234567890}'));
  assert.equal(result.value.a, '\u0000json-number-x:1');
  assert.equal(result.value.b.text, '12345678901234567890');
});
