import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toYaml, isPlainSafe, quote, scalar } from '../js/lib/yaml-emit.js';

test('writes nested objects and arrays in block style', () => {
  const value = {
    name: 'json-formatter-tool',
    version: 1,
    private: true,
    license: null,
    tags: ['json', 'yaml'],
    author: { name: 'Asim', url: 'https://www.asimsaleem.dev' },
  };
  assert.equal(
    toYaml(value),
    [
      'name: json-formatter-tool',
      'version: 1',
      'private: true',
      'license: null',
      'tags:',
      '  - json',
      '  - yaml',
      'author:',
      '  name: Asim',
      '  url: https://www.asimsaleem.dev',
      '',
    ].join('\n'),
  );
});

test('uses the compact form for objects and arrays inside arrays', () => {
  const value = { items: [{ id: 1, tags: ['a'] }, [1, 2], [], {}] };
  assert.equal(
    toYaml(value),
    ['items:', '  - id: 1', '    tags:', '      - a', '  - - 1', '    - 2', '  - []', '  - {}', ''].join('\n'),
  );
});

test('writes top-level scalars and empty containers', () => {
  assert.equal(toYaml(null), 'null\n');
  assert.equal(toYaml(42), '42\n');
  assert.equal(toYaml('hello'), 'hello\n');
  assert.equal(toYaml([]), '[]\n');
  assert.equal(toYaml({}), '{}\n');
  assert.equal(toYaml([[[]]]), '- - []\n');
});

test('quotes strings that would read as another type', () => {
  for (const s of ['', 'true', 'False', 'yes', 'no', 'on', 'OFF', 'y', 'null', '~', '123', '-1', '+1', '1.5',
    '.5', '1e3', '0x1F', '0o17', '12:30', '2024-01-01', '.inf', '-.INF', '.nan', '<<']) {
    assert.equal(isPlainSafe(s), false, s);
    assert.equal(scalar(s), JSON.stringify(s));
  }
});

test('quotes strings with YAML syntax characters', () => {
  for (const s of ['- item', '-dash', '? q', ': c', 'a: b', 'a #b', 'trail ', ' lead', 'ends:', '[x]', '{x}', '#c',
    '&a', '*a', '!t', '|', '>', "'q'", '"q"', '%d', '@a', '`b', '...', 'tab\there', 'a\rb']) {
    assert.equal(isPlainSafe(s), false, s);
  }
});

test('leaves ordinary strings unquoted', () => {
  for (const s of ['hello world', 'https://x.dev/a?b=c#frag', 'a:b', 'a#b', 'C:\\path', 'naïve café', '日本語', 'x-1', 'v1.0', 'emoji 😀']) {
    assert.equal(isPlainSafe(s), true, s);
  }
});

test('escapes characters YAML treats as non-printable', () => {
  assert.equal(quote('a\u0085b'), '"a\\u0085b"');
  assert.equal(quote('a\u2028b'), '"a\\u2028b"');
  assert.equal(quote('bell\u0007'), '"bell\\u0007"');
  assert.equal(scalar('tab\t'), '"tab\\t"');
});

test('writes numbers so YAML 1.1 and 1.2 readers agree', () => {
  assert.equal(scalar(1e21), '1.0e+21');
  assert.equal(scalar(1.5e-7), '1.5e-7');
  assert.equal(scalar(-0), '-0');
  assert.equal(scalar(3.14), '3.14');
});

test('uses literal blocks for multi-line strings with the right chomping', () => {
  assert.equal(toYaml({ s: 'a\nb' }), 's: |-\n  a\n  b\n');
  assert.equal(toYaml({ s: 'a\nb\n' }), 's: |\n  a\n  b\n');
  assert.equal(toYaml({ s: 'a\n\n' }), 's: |+\n  a\n\n');
  assert.equal(toYaml({ s: 'a\n\nb' }), 's: |-\n  a\n\n  b\n');
  assert.equal(toYaml(['x\ny']), '- |-\n  x\n  y\n');
  assert.equal(toYaml('one\ntwo\n'), '|\n  one\n  two\n');
});

test('falls back to quotes when a literal block would be ambiguous', () => {
  assert.equal(toYaml({ s: '  indented\nline' }), 's: "  indented\\nline"\n');
  assert.equal(toYaml({ s: '\n\n' }), 's: "\\n\\n"\n');
  assert.equal(toYaml({ s: 'a\r\nb' }), 's: "a\\r\\nb"\n');
});

test('sorts keys when asked and honours the indent size', () => {
  assert.equal(toYaml({ b: 1, a: { d: 1, c: 2 } }, { sortKeys: true }), 'a:\n  c: 2\n  d: 1\nb: 1\n');
  assert.equal(toYaml({ a: { b: [1] } }, { indent: 4 }), 'a:\n    b:\n        - 1\n');
});

test('quotes keys that need it', () => {
  assert.equal(toYaml({ 'first name': 1, 'a: b': 2, 10: 3, '': 4 }), '"10": 3\nfirst name: 1\n"a: b": 2\n"": 4\n');
});
