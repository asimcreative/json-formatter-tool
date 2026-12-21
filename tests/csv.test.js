import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv, flattenObject, cellText, escapeCell, findTablePath, CsvError, guardFormula, needsFormulaGuard } from '../js/lib/csv.js';

test('writes a header and one row per object', () => {
  const { csv, rows, columns } = toCsv([
    { name: 'Ada', born: 1815 },
    { name: 'Alan', born: 1912 },
  ]);
  assert.equal(csv, 'name,born\r\nAda,1815\r\nAlan,1912\r\n');
  assert.equal(rows, 2);
  assert.deepEqual(columns, ['name', 'born']);
});

test('collects columns from every row in first-seen order', () => {
  const { csv } = toCsv([{ a: 1 }, { b: 2, a: 3 }, { c: null }]);
  assert.equal(csv, 'a,b,c\r\n1,,\r\n3,2,\r\n,,\r\n');
});

test('quotes fields as RFC 4180 requires', () => {
  assert.equal(escapeCell('plain', ','), 'plain');
  assert.equal(escapeCell('a,b', ','), '"a,b"');
  assert.equal(escapeCell('say "hi"', ','), '"say ""hi"""');
  assert.equal(escapeCell('two\nlines', ','), '"two\nlines"');
  assert.equal(escapeCell('cr\r', ','), '"cr\r"');
  assert.equal(escapeCell(' padded', ','), '" padded"');
  assert.equal(escapeCell('a;b', ','), 'a;b');
  assert.equal(escapeCell('a;b', ';'), '"a;b"');
});

test('flattens nested objects into dotted columns and keeps arrays as JSON', () => {
  const row = flattenObject({ id: 1, address: { city: 'Lahore', geo: { lat: 31.5 } }, tags: ['a', 'b'], meta: {} });
  assert.deepEqual([...row.entries()], [
    ['id', 1],
    ['address.city', 'Lahore'],
    ['address.geo.lat', 31.5],
    ['tags', ['a', 'b']],
    ['meta', {}],
  ]);
  const { csv } = toCsv([{ id: 1, address: { city: 'Lahore' }, tags: ['a', 'b'] }]);
  assert.equal(csv, 'id,address.city,tags\r\n1,Lahore,"[""a"",""b""]"\r\n');
});

test('keeps both values when a dotted key has the same name as a nested column', () => {
  assert.equal(toCsv([{ a: { b: 1 }, 'a.b': 2 }]).csv, 'a.b,a.b (2)\r\n1,2\r\n');
  assert.equal(toCsv([{ 'a.b': 1, a: { b: 2 }, 'a.b (2)': 3 }]).csv, 'a.b,a.b (2),a.b (2) (2)\r\n1,2,3\r\n');
  // Different rows never clash: the same column is used for both.
  assert.equal(toCsv([{ a: { b: 1 } }, { 'a.b': 2 }]).csv, 'a.b\r\n1\r\n2\r\n');
});

test('can keep nested objects as JSON instead of flattening', () => {
  const { csv } = toCsv([{ a: { b: 1 } }], { flatten: false });
  assert.equal(csv, 'a\r\n"{""b"":1}"\r\n');
});

test('supports other delimiters and line endings', () => {
  const { csv } = toCsv([{ a: 'x;y', b: 2 }], { delimiter: ';', newline: '\n' });
  assert.equal(csv, 'a;b\n"x;y";2\n');
  const tab = toCsv([{ a: 'x\ty', b: 2 }], { delimiter: '\t' });
  assert.equal(tab.csv, 'a\tb\r\n"x\ty"\t2\r\n');
});

test('handles arrays of scalars and arrays of arrays', () => {
  assert.equal(toCsv([1, 'two', null, true]).csv, 'value\r\n1\r\ntwo\r\n\r\ntrue\r\n');
  assert.equal(toCsv([[1, 2], [3, 4, 5]]).csv, '0,1,2\r\n1,2,\r\n3,4,5\r\n');
});

test('cellText writes values without losing information', () => {
  assert.equal(cellText(null), '');
  assert.equal(cellText(false), 'false');
  assert.equal(cellText(0), '0');
  assert.equal(cellText({ a: [1] }), '{"a":[1]}');
});

test('explains why data cannot be exported', () => {
  assert.throws(() => toCsv({ a: 1 }), CsvError);
  assert.throws(() => toCsv({ a: 1 }), /JSON array at the top level/);
  assert.throws(() => toCsv([]), /empty/);
});

test('findTablePath finds the first array of objects', () => {
  assert.deepEqual(findTablePath([1, 2]), []);
  assert.deepEqual(findTablePath({ meta: { count: 2 }, data: { items: [{ id: 1 }] } }), ['data', 'items']);
  assert.deepEqual(findTablePath({ tags: ['a'], users: [{ id: 1 }] }), ['users']);
  assert.equal(findTablePath({ a: 1 }), null);
  assert.equal(findTablePath('x'), null);
});

test('guards text that a spreadsheet would run as a formula', () => {
  const { csv, guarded } = toCsv([
    { name: '=HYPERLINK("http://example.com","x")', balance: -5, note: '-5', tag: '@team', cmd: '+cmd', tab: '\t=1', cr: '\r=1' },
  ]);
  assert.equal(
    csv,
    'name,balance,note,tag,cmd,tab,cr\r\n' + '"\'=HYPERLINK(""http://example.com"",""x"")",-5,-5,\'@team,\'+cmd,\'\t=1,"\'\r=1"\r\n',
  );
  assert.equal(guarded, 5);
});

test('formula guard: plain-number strings, JSON numbers and other values stay as they are', () => {
  for (const text of ['-5', '+5', '-3.25', '+923001234567', '1e3']) assert.equal(needsFormulaGuard(text), false, text);
  for (const text of ['-5+5', '-', '- 5', '@', '=1', '+1+1']) assert.equal(needsFormulaGuard(text), true, text);
  assert.equal(needsFormulaGuard(-5), false);
  assert.equal(guardFormula('a=b'), 'a=b');
  assert.equal(guardFormula('=1'), "'=1");
  assert.equal(toCsv([{ a: [1, '=x'], b: true, c: null }]).csv, 'a,b,c\r\n"[1,""=x""]",true,\r\n');
});

test('formula guard covers header names and can be turned off', () => {
  assert.equal(toCsv([{ '=x': 1 }]).csv, "'=x\r\n1\r\n");
  const off = toCsv([{ '=x': '=1+1' }], { formulaGuard: false });
  assert.equal(off.csv, '=x\r\n=1+1\r\n');
  assert.equal(off.guarded, 0);
});
