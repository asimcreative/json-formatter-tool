import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJson, findSyntaxError, offsetToLineColumn, lineColumnToOffset, errorContext, stripBom } from '../js/lib/parse.js';

test('parses valid JSON with the native parser', () => {
  const result = parseJson('{"a": [1, 2.5, -3e2, true, false, null, "x"]}');
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok && result.value, { a: [1, 2.5, -300, true, false, null, 'x'] });
});

test('ignores a leading byte order mark', () => {
  assert.equal(stripBom('\uFEFF{}'), '{}');
  assert.equal(parseJson('\uFEFF{"a":1}').ok, true);
});

test('offsetToLineColumn counts LF, CRLF and CR line breaks', () => {
  assert.deepEqual(offsetToLineColumn('abc', 0), { line: 1, column: 1 });
  assert.deepEqual(offsetToLineColumn('abc', 2), { line: 1, column: 3 });
  assert.deepEqual(offsetToLineColumn('a\nbc', 3), { line: 2, column: 2 });
  assert.deepEqual(offsetToLineColumn('a\r\nbc', 4), { line: 2, column: 2 });
  assert.deepEqual(offsetToLineColumn('a\rbc', 2), { line: 2, column: 1 });
  assert.deepEqual(offsetToLineColumn('a\n\n\nb', 4), { line: 4, column: 1 });
});

test('reports the exact line and column of a missing comma', () => {
  const text = '{\n  "name": "Ada",\n  "age": 36\n  "city": "London"\n}';
  const result = parseJson(text);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.line, 4);
  assert.equal(result.error.column, 3);
  assert.match(result.error.message, /Missing ','/);
});

test('points at the trailing comma itself', () => {
  const text = '[\n  1,\n  2,\n]';
  const result = parseJson(text);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.deepEqual([result.error.line, result.error.column], [3, 4]);
  assert.match(result.error.message, /Trailing comma before '\]'/);

  const obj = parseJson('{"a": 1,}');
  assert.equal(obj.ok, false);
  if (!obj.ok) {
    assert.equal(obj.error.column, 8);
    assert.match(obj.error.message, /Trailing comma before '\}'/);
  }
});

test('explains common mistakes in plain words', () => {
  const cases = [
    ['', /empty/],
    ['   ', /empty/],
    ["{'a': 1}", /double quotes/],
    ['{a: 1}', /wrapped in double quotes/],
    ['["a\nb"]', /Line breaks are not allowed/],
    ['"tab\there"', /Control character U\+0009/],
    ['"\\x41"', /Invalid escape sequence '\\x'/],
    ['"\\u12G4"', /four hex digits/],
    ['"open', /Unterminated string/],
    ['[01]', /leading zeros/],
    ['[-]', /digit after '-'/],
    ['[1.]', /digit after '\.'/],
    ['[1e]', /exponent/],
    ['[+1]', /cannot start with '\+'/],
    ['[.5]', /digit before the decimal point/],
    ['[True]', /lowercase: use 'true'/],
    ['[None]', /'null' instead of 'None'/],
    ['[undefined]', /not valid JSON; use null/],
    ['[NaN]', /finite/],
    ['[hello]', /wrapped in double quotes/],
    ['{"a" 1}', /Expected ':'/],
    ['{"a": 1 "b": 2}', /Missing ','/],
    ['[1 2]', /Missing ','/],
    ['{"a": 1]', /Expected ',' or '\}'/],
    ['[1}', /Expected ',' or '\]'/],
    ['{} {}', /after the end/],
    ['{"a": 1', /missing '\}'/],
    ['[1, 2', /missing '\]'/],
    ['{"a":', /expected a value/],
    ['{"a"', /expected ':'/],
    ['{"a": 1,', /property name/],
    ['// note\n{}', /Comments are not allowed/],
    ['{"a": /* x */ 1}', /Comments are not allowed/],
    ['[,1]', /Unexpected ','/],
    ['{"a": }', /expected a value/],
  ];

  for (const [text, pattern] of cases) {
    const error = findSyntaxError(text);
    assert.ok(error, `expected an error for ${JSON.stringify(text)}`);
    assert.match(error.message, pattern, `message for ${JSON.stringify(text)}: ${error.message}`);
  }
});

test('the scanner agrees with JSON.parse on what is valid', () => {
  const samples = [
    '0', '-0', '1.5e+10', '-2E-3', '"\\u00e9\\n\\t\\"\\\\\\/"', 'true', 'null', '[]', '{}',
    ' [ 1 , [ ] , { } ] ', '{"a":{"b":[{"c":null}]}}', '"😀"', '\t\r\n{"k" : "v"}\n',
    '[1,]', '{"a":1,}', '[1 2]', '{"a"}', '01', '1.', '.1', '- 1', '"a', '[', ']', '{"a":1}}',
    'nul', 'truee', '[true false]', '"\u0001"', '1e', '[-]', '{,}', '[,]', '""', '" "',
  ];

  for (const text of samples) {
    let nativeOk = true;
    try {
      JSON.parse(text);
    } catch {
      nativeOk = false;
    }
    assert.equal(findSyntaxError(text) === null, nativeOk, `disagreement on ${JSON.stringify(text)}`);
  }
});

test('handles very deep nesting without overflowing the stack', () => {
  const depth = 100000;
  const valid = '['.repeat(depth) + ']'.repeat(depth);
  assert.equal(findSyntaxError(valid), null);

  const broken = '['.repeat(depth) + ']'.repeat(depth - 1);
  const error = findSyntaxError(broken);
  assert.ok(error);
  assert.match(error.message, /missing '\]'/);
});

test('errorContext shows the line with a caret under the column', () => {
  const text = '{\n  "a": tru\n}';
  const offset = text.indexOf('tru');
  const { snippet, caret } = errorContext(text, offset);
  assert.equal(snippet, '  "a": tru');
  assert.equal(caret, '       ^');
});

test('errorContext trims long lines around the error', () => {
  const text = 'x'.repeat(500) + '!' + 'y'.repeat(500);
  const { snippet, caret } = errorContext(text, 500, 10);
  assert.equal(snippet, '…xxxxxxxxxx!yyyyyyyyyy…');
  assert.equal(caret.length - 1, 11);
  assert.equal(snippet[caret.length - 1], '!');
});

test('lineColumnToOffset is the inverse of offsetToLineColumn', () => {
  for (const text of ['abc', 'a\nbc\n\nd', 'a\r\nbc\r\nd', 'a\rb\rc', '{\n  "a": 1\n}']) {
    for (let offset = 0; offset <= text.length; offset++) {
      if (text[offset - 1] === '\r' && text[offset] === '\n') continue;
      const { line, column } = offsetToLineColumn(text, offset);
      assert.equal(lineColumnToOffset(text, line, column), offset, `${JSON.stringify(text)} @ ${offset}`);
    }
  }
  assert.equal(lineColumnToOffset('ab', 9, 9), 2);
});
