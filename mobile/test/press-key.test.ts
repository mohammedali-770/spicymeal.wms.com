// A save pressed again after no answer carries the same key, so the server does it once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressKey } from '../src/lib/press-key.ts';

test('no answer keeps the key; an answer, another text or 15 minutes gives a new one', () => {
  const a = pressKey('POST', '/x', { n: 1 }), b = pressKey('POST', '/x', { n: 1 });
  assert.equal(a.key, b.key);
  assert.match(a.key, /^[0-9a-f]{32}$/);
  assert.notEqual(pressKey('POST', '/x', { n: 2 }).key, a.key);
  b.answered();
  assert.notEqual(pressKey('POST', '/x', { n: 1 }).key, a.key);
  assert.notEqual(pressKey('POST', '/y', {}, 0).key, pressKey('POST', '/y', {}, 16 * 60e3).key);
});
