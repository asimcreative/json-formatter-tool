import { test } from 'node:test';
import assert from 'node:assert/strict';
import { highlightJson, escapeHtml } from '../js/lib/highlight.js';

test('marks keys, strings, numbers, booleans, null and punctuation', () => {
  const html = highlightJson('{"a": "b", "n": -1.5e3, "t": true, "z": null}');
  assert.match(html, /<span class="tok-key">&quot;a&quot;<\/span><span class="tok-punct">:<\/span>/);
  assert.match(html, /<span class="tok-str">&quot;b&quot;<\/span>/);
  assert.match(html, /<span class="tok-num">-1.5e3<\/span>/);
  assert.match(html, /<span class="tok-bool">true<\/span>/);
  assert.match(html, /<span class="tok-null">null<\/span>/);
  assert.match(html, /^<span class="tok-punct">\{<\/span>/);
});

test('escapes HTML inside strings', () => {
  const html = highlightJson('["<img src=x onerror=alert(1)>", "a & b"]');
  assert.ok(!html.includes('<img'));
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /a &amp; b/);
});

test('handles escaped quotes inside strings', () => {
  const html = highlightJson('{"say \\"hi\\"": "x"}');
  assert.match(html, /<span class="tok-key">&quot;say \\&quot;hi\\&quot;&quot;<\/span>/);
});

test('removing the tags gives back the original text', () => {
  const json = JSON.stringify({ a: [1, 'two <three>', { b: null, c: false }], 'd&e': 'f\'g' }, null, 2);
  const text = highlightJson(json)
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
  assert.equal(text, json);
});

test('escapeHtml escapes all five special characters', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});
