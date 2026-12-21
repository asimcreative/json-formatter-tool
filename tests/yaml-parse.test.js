import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYaml, tryParseYaml, YamlError, resolvePlain, stripComment, findMappingColon, fold } from '../js/lib/yaml-parse.js';
import { toYaml } from '../js/lib/yaml-emit.js';

test('reads a typical config file', () => {
  const text = `# Service settings
name: web
replicas: 3
debug: false
ratio: 0.75
owner: ~
image: "nginx:1.27"
ports:
  - 80
  - 443
env:
  NODE_ENV: production
  GREETING: 'it''s here'   # trailing comment
servers:
- host: a.example.com
  port: 8080
- host: b.example.com
  port: 8081
`;
  assert.deepEqual(parseYaml(text), {
    name: 'web',
    replicas: 3,
    debug: false,
    ratio: 0.75,
    owner: null,
    image: 'nginx:1.27',
    ports: [80, 443],
    env: { NODE_ENV: 'production', GREETING: "it's here" },
    servers: [
      { host: 'a.example.com', port: 8080 },
      { host: 'b.example.com', port: 8081 },
    ],
  });
});

test('resolves core schema scalars', () => {
  assert.equal(resolvePlain('null'), null);
  assert.equal(resolvePlain('~'), null);
  assert.equal(resolvePlain('True'), true);
  assert.equal(resolvePlain('FALSE'), false);
  assert.equal(resolvePlain('-12'), -12);
  assert.equal(resolvePlain('0x1F'), 31);
  assert.equal(resolvePlain('0o17'), 15);
  assert.equal(resolvePlain('1.5e3'), 1500);
  assert.equal(resolvePlain('.5'), 0.5);
  assert.equal(resolvePlain('yes'), 'yes');
  assert.equal(resolvePlain('2024-01-01'), '2024-01-01');
  assert.equal(resolvePlain('12:30'), '12:30');
  assert.throws(() => resolvePlain('.inf'), /cannot be represented in JSON/);
  assert.throws(() => resolvePlain('.NaN'), /cannot be represented in JSON/);
});

test('reads quoted strings with escapes', () => {
  assert.deepEqual(parseYaml('a: "line\\nbreak \\u00e9 \\x41 \\U0001F600 \\"q\\""\nb: \'single \\n stays\''), {
    a: 'line\nbreak é A 😀 "q"',
    b: 'single \\n stays',
  });
});

test('reads literal and folded block scalars', () => {
  const text = [
    'literal: |',
    '  one',
    '    indented',
    '',
    '  two',
    'strip: |-',
    '  x',
    'keep: |+',
    '  y',
    '',
    'folded: >',
    '  a',
    '  b',
    '',
    '  c',
    'folded_strip: >-',
    '  joined',
    '  words',
    'explicit: |2',
    '    leading spaces',
    'end: 1',
  ].join('\n');
  assert.deepEqual(parseYaml(text), {
    literal: 'one\n  indented\n\ntwo\n',
    strip: 'x',
    keep: 'y\n\n',
    folded: 'a b\nc\n',
    folded_strip: 'joined words',
    explicit: '  leading spaces\n',
    end: 1,
  });
});

test('fold keeps more-indented lines on their own lines', () => {
  assert.equal(fold(['a', 'b']), 'a b');
  assert.equal(fold(['a', '', 'b']), 'a\nb');
  assert.equal(fold(['a', '  code', 'b']), 'a\n  code\nb');
  assert.equal(fold(['', 'a']), '\na');
});

test('reads single-line flow collections', () => {
  assert.deepEqual(parseYaml('a: [1, "two", three, [x], {k: v}]\nb: {x: 1, "y z": [true, null], empty: }\nc: []\nd: {}'), {
    a: [1, 'two', 'three', ['x'], { k: 'v' }],
    b: { x: 1, 'y z': [true, null], empty: null },
    c: [],
    d: {},
  });
  assert.deepEqual(parseYaml('[1, 2, ]'), [1, 2]);
});

test('reads nested sequences and the compact forms', () => {
  assert.deepEqual(parseYaml('- - a\n  - b\n- - c\n-\n  k: v\n- \n'), [['a', 'b'], ['c'], { k: 'v' }, null]);
  assert.deepEqual(parseYaml('matrix:\n  - [1, 2]\n  - - 3\n    - 4\n'), { matrix: [[1, 2], [3, 4]] });
});

test('handles documents markers, empty input and top-level scalars', () => {
  assert.equal(parseYaml(''), null);
  assert.equal(parseYaml('# only a comment\n'), null);
  assert.deepEqual(parseYaml('---\na: 1\n...\n'), { a: 1 });
  assert.equal(parseYaml('--- hello'), 'hello');
  assert.equal(parseYaml('42'), 42);
  assert.equal(parseYaml('--- |\n  text\n'), 'text\n');
  assert.deepEqual(parseYaml('\uFEFFa: 1\r\nb: 2\r\n'), { a: 1, b: 2 });
});

test('plain values may start with - ? or : when no space follows', () => {
  assert.deepEqual(parseYaml('a: -b\nb: ?q=1\nc: :x\nd: --flag\ne: -5'), { a: '-b', b: '?q=1', c: ':x', d: '--flag', e: -5 });
});

test('empty values become null', () => {
  assert.deepEqual(parseYaml('a:\nb: # nothing\nc: 1'), { a: null, b: null, c: 1 });
});

test('keeps keys as strings and protects the prototype', () => {
  const value = parseYaml('1: one\ntrue: yes\n__proto__: x\n');
  assert.deepEqual(Object.keys(value), ['1', 'true', '__proto__']);
  assert.equal(Object.getPrototypeOf(value), Object.prototype);
  assert.equal(value.__proto__, 'x');
});

test('rejects unsupported or unsafe features with line numbers', () => {
  const cases = [
    ['a: &x 1', /Anchors/, 1],
    ['a: 1\nb: *x', /Aliases/, 2],
    ['a: !!python/object:os.system x', /Tags/, 1],
    ['%YAML 1.2\n---\na: 1', /directives/, 1],
    ['a: 1\n---\nb: 2', /one YAML document/, 2],
    ['a: 1\na: 2', /Duplicate key 'a'/, 2],
    ['a:\n\tb: 1', /Tabs are not allowed/, 2],
    ['a: hello\n  world', /Multi-line values/, 2],
    ['a: "open', /Unterminated string/, 1],
    ['a: [1, 2', /flow collections must close/, 1],
    ['a: x: y', /cannot contain ': '/, 1],
    ['a: .inf', /cannot be represented/, 1],
    ['? complex\n: key', /Complex mapping keys/, 1],
    ['a: 1\n  b: 2', /Multi-line values|indentation/, 2],
    ['- a\nb: 1', /Unexpected content/, 2],
    ['a: "x" y', /after the closing quote/, 1],
    ['a: "\\q"', /Unknown escape/, 1],
    ['a: |x\n  t', /Invalid block scalar header/, 1],
    ['a: - 1', /cannot start with '-'/, 1],
    ['b: 1\na: -', /cannot start with '-'/, 2],
    ['- ? x', /cannot start with '\?'/, 1],
    ['a: [- b]', /cannot start with '-'/, 1],
    ['a: %d', /cannot start with '%'/, 1],
    ['a: ,b', /cannot start with ','/, 1],
    ['a: ]', /cannot start with '\]'/, 1],
  ];

  for (const [text, pattern, line] of cases) {
    const result = tryParseYaml(text);
    assert.equal(result.ok, false, `expected failure for ${JSON.stringify(text)}`);
    if (!result.ok) {
      assert.match(result.error.message, pattern, `message for ${JSON.stringify(text)}: ${result.error.message}`);
      assert.equal(result.error.line, line, `line for ${JSON.stringify(text)}`);
    }
  }
  assert.throws(() => parseYaml('a: *x'), YamlError);
});

test('comment and colon helpers respect quotes', () => {
  assert.equal(stripComment(' value # note'), 'value');
  assert.equal(stripComment(' "a # b" # c'), '"a # b"');
  assert.equal(stripComment(" 'it''s # in' # c"), "'it''s # in'");
  assert.equal(stripComment(' a#b'), 'a#b');
  assert.equal(stripComment(" don't # c"), "don't");
  assert.equal(findMappingColon('key: value'), 3);
  assert.equal(findMappingColon('url: http://x'), 3);
  assert.equal(findMappingColon('http://x'), -1);
  assert.equal(findMappingColon('"a: b": c'), 6);
  assert.equal(findMappingColon('key:'), 3);
  assert.equal(findMappingColon('a # b: c'), -1);
  assert.equal(findMappingColon('[a]: b'), -1);
});

test('reads back everything the writer produces', () => {
  const samples = [
    null, true, 0, -0, 1.5, -2e-7, 1e21, 'plain', '', 'yes', 'no', '123', '0x1F', '- dash', 'a: b', 'x #y',
    ' padded ', 'tab\there', 'multi\nline', 'multi\nline\n', 'keep\n\n\n', '\nleading', '  indented\nx',
    'quote "double" and \'single\'', 'back\\slash', 'unicode é 日本 😀', '\u2028sep', 'bell\u0007', '\r\n', '...',
    [], {}, [[]], [{}], [1, [2, [3, []]]],
    { a: { b: { c: [1, { d: 'e' }] } } },
    { 'first name': 'Ada', 'a: b': 1, '': 'empty', '10': 'ten', 'true': false, '#hash': '#', '__proto__': 'safe' },
    { list: [{ a: 1, b: [{ c: 'x\ny' }] }, ['nested', 'list'], 'text\n'], empty: { o: {}, a: [] } },
    { long: 'x'.repeat(500), date: '2024-01-01', time: '12:30', version: '1.0', octal: '0o17' },
  ];

  for (const value of samples) {
    for (const indent of [2, 4]) {
      const yaml = toYaml(value, { indent });
      assert.deepEqual(parseYaml(yaml), value, `round trip failed for ${JSON.stringify(value)}:\n${yaml}`);
    }
  }
});

test('reads back a larger mixed document', () => {
  const value = {
    users: Array.from({ length: 200 }, (_, i) => ({
      id: i,
      name: `User ${i}`,
      email: `user${i}@example.com`,
      active: i % 3 === 0,
      score: i / 7,
      tags: i % 2 ? ['a', 'b'] : [],
      bio: i % 5 === 0 ? `Line one\nLine two for ${i}` : null,
    })),
  };
  assert.deepEqual(parseYaml(toYaml(value)), value);
});
