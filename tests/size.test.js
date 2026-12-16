import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utf8Length, formatBytes, lineCount, liveDelay, LIMITS } from '../js/lib/size.js';

test('utf8Length matches the encoded byte length', () => {
  for (const text of ['', 'abc', 'é', '日本語', '😀', 'a😀b', '\ud800', 'x\udc00y', '߿ࠀ']) {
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
