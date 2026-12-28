import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utf8Length, formatBytes, lineCount, liveDelay, previewText, LIMITS } from '../js/lib/size.js';

test('utf8Length matches the encoded byte length', () => {
  for (const text of ['', 'abc', 'é', '日本語', '😀', 'a😀b', '\ud800', 'x\udc00y', '\u07ff\u0800']) {
    assert.equal(utf8Length(text), new TextEncoder().encode(text).length, JSON.stringify(text));
  }
});

test('formatBytes picks a readable unit', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1023), '1023 B');
  assert.equal(formatBytes(1024), '1.0 KB');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(200 * 1024), '200 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatBytes(3 * 1024 ** 3), '3.0 GB');
  assert.equal(formatBytes(1024 ** 2 - 1), '1.0 MB');
  assert.equal(formatBytes(1024 ** 3 - 1), '1.0 GB');
  assert.equal(formatBytes(1024 ** 2 - 1024), '1023 KB');
});

test('lineCount counts lines', () => {
  assert.equal(lineCount(''), 1);
  assert.equal(lineCount('a'), 1);
  assert.equal(lineCount('a\nb\n'), 3);
  assert.equal(lineCount('a\r\nb'), 2);
});

test('liveDelay backs off for large input and turns off for huge input', () => {
  assert.equal(liveDelay(10), 200);
  assert.equal(liveDelay(LIMITS.liveFast + 1), 900);
  assert.equal(liveDelay(LIMITS.liveOff + 1), null);
});

test('previewText keeps short text whole', () => {
  assert.deepEqual(previewText('a\nb', 10, 100), { text: 'a\nb', truncated: false, hiddenLines: 0, hiddenChars: 0 });
  assert.equal(previewText('a\nb\n', 2, 100).truncated, false);
});

test('previewText cuts after a number of lines', () => {
  const text = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n');
  const preview = previewText(text, 3, 1000);
  assert.equal(preview.text, 'line 0\nline 1\nline 2\n');
  assert.equal(preview.truncated, true);
  assert.equal(preview.hiddenLines, 7);
  assert.equal(preview.text.length + preview.hiddenChars, text.length);
});

test('previewText cuts long single lines by characters', () => {
  const text = 'x'.repeat(1000);
  const preview = previewText(text, 100, 50);
  assert.equal(preview.text.length, 50);
  assert.equal(preview.truncated, true);
  assert.equal(preview.hiddenLines, 0);
  assert.equal(preview.hiddenChars, 950);
});

test('previewText stops at the character limit inside a long line', () => {
  const text = 'abc\n' + 'y'.repeat(100);
  const preview = previewText(text, 100, 50);
  assert.equal(preview.text, 'abc\n' + 'y'.repeat(46));
  assert.equal(preview.hiddenLines, 0);
});
