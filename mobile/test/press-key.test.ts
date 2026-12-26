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

test('already saved: the same key however often it is pressed; may be saved: a new save only after the minute to wait', () => {
  const p = (now: number) => pressKey('POST', '/z', { n: 1 }, now), first = p(0);
  p(1000).answered('SAVED', 1000);
  assert.equal(p(2000).key, first.key, 'a third press is not a new save');
  p(3000).answered(undefined, 3000);
  const cut = p(4000);
  assert.notEqual(cut.key, first.key);
  p(5000).answered('UNKNOWN', 5000); p(50e3).answered('UNKNOWN', 50e3);
  assert.equal(p(64e3).key, cut.key);
  assert.notEqual(p(66e3).key, cut.key);
  const slow = p(70e3); // the first try was only slow: the next press hears that it was saved
  slow.answered('UNKNOWN', 70e3); p(80e3).answered('SAVED', 80e3);
  assert.equal(p(200e3).key, slow.key);
});
