import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionFor, SHORTCUTS } from '../js/lib/shortcuts.js';

test('Ctrl or Cmd with Enter formats, with Shift minifies', () => {
  assert.equal(actionFor({ key: 'Enter', ctrlKey: true }), 'format');
  assert.equal(actionFor({ key: 'Enter', metaKey: true }), 'format');
  assert.equal(actionFor({ key: 'Enter', ctrlKey: true, shiftKey: true }), 'minify');
});

test('open and download', () => {
  assert.equal(actionFor({ key: 'o', ctrlKey: true }), 'open');
  assert.equal(actionFor({ key: 'O', metaKey: true }), 'open');
  assert.equal(actionFor({ key: 's', ctrlKey: true }), 'download');
  assert.equal(actionFor({ key: 's', ctrlKey: true, shiftKey: true }), null);
});

test('Alt shortcuts use the physical key', () => {
  assert.equal(actionFor({ key: 'Ç', code: 'KeyC', altKey: true, shiftKey: true }), 'copy');
  assert.equal(actionFor({ key: '¡', code: 'Digit1', altKey: true }), 'tab-text');
  assert.equal(actionFor({ key: '2', code: 'Digit2', altKey: true }), 'tab-tree');
  assert.equal(actionFor({ key: '3', code: 'Digit3', altKey: true }), 'tab-yaml');
  assert.equal(actionFor({ key: '4', code: 'Digit4', altKey: true }), 'tab-csv');
  assert.equal(actionFor({ key: '5', code: 'Digit5', altKey: true }), null);
});

test('plain typing never triggers an action', () => {
  for (const key of ['a', 'Enter', 'o', 's', ' ', '1', 'Tab', 'Escape']) {
    assert.equal(actionFor({ key }), null, key);
    assert.equal(actionFor({ key, shiftKey: true }), null, key);
  }
  assert.equal(actionFor({ key: 'Enter', ctrlKey: true, altKey: true }), null);
  assert.equal(actionFor({ key: 'c', code: 'KeyC', altKey: true, ctrlKey: true, shiftKey: true }), null);
});

test('every listed shortcut has a label and keys', () => {
  const actions = new Set();
  for (const item of SHORTCUTS) {
    assert.ok(item.keys && item.label);
    assert.ok(!actions.has(item.action));
    actions.add(item.action);
  }
  assert.equal(actions.size, 9);
});
