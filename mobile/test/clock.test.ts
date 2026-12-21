// Clocking in and out: the body sent to /api/hr/me/punch, the day's words and the server messages in Arabic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_STATUS, hmm, inNowWith, messagePhrase, newDeviceKey, punchBody, shiftLine, statusOf, validDeviceKey } from '../src/lib/clock-core.ts';
import { hasArabic, translate } from '../src/lib/i18n.ts';

const input = { kind: 'IN' as const, lat: 24.7, lng: 46.6, accuracy: 12.6, selfie: 'AAAA', deviceKey: 'a'.repeat(36), deviceLabel: 'iPhone', now: new Date('2026-12-21T05:00:00Z') };

test('the punch body is what the server reads', () => {
  const b = punchBody(input);
  assert.deepEqual(b, { kind: 'IN', lat: 24.7, lng: 46.6, accuracy: 13, selfie: 'data:image/jpeg;base64,AAAA', device_key: 'a'.repeat(36), device_label: 'iPhone', device_time: '2026-12-21T05:00:00.000Z' });
  assert.equal('offline' in b, false, 'a punch sent straight away uses the server time');
  const late = punchBody({ ...input, mocked: true }, true);
  assert.equal(late.offline, true);
  assert.equal(late.mocked, true);
  assert.equal(punchBody({ ...input, selfie: 'data:image/jpeg;base64,BBBB' }).selfie, 'data:image/jpeg;base64,BBBB');
});

test('the phone key fits the server rule', () => {
  const k = newDeviceKey(new Uint8Array(18).fill(171));
  assert.equal(k.length, 36);
  assert.ok(validDeviceKey(k));
  assert.equal(validDeviceKey('short'), false);
  assert.equal(validDeviceKey(null), false);
});

test('every day status has a word in English and Arabic', () => {
  for (const [k, [label]] of Object.entries(DAY_STATUS)) assert.ok(hasArabic(label), `${k}: ${label}`);
  assert.deepEqual(statusOf('SOMETHING_NEW'), ['SOMETHING_NEW', 'plain']);
  assert.equal(hmm(0), '—');
  assert.equal(hmm(125), '2:05');
});

test('the shift line', () => {
  const sh = { label: 'Morning', from: '08:00', to: '16:00', place: 'Olaya' };
  const a = shiftLine({ shift: sh, leave: null, holiday: null, scheduled: true });
  assert.equal(translate('en', a.phrase, a.vars), 'Morning 08:00–16:00 · Olaya');
  assert.equal(shiftLine({ shift: null, leave: null, holiday: null, scheduled: true }).phrase, 'Day off');
  assert.equal(shiftLine({ shift: null, leave: null, holiday: null, scheduled: false }).phrase, 'No shift recorded for today');
  const l = shiftLine({ shift: null, leave: { id: 1, type: 'Annual leave', code: 'AL' }, holiday: null, scheduled: true });
  assert.equal(translate('ar', l.phrase, l.vars), 'في إجازة: Annual leave');
});

test('server messages with numbers are shown in Arabic', () => {
  const far = messagePhrase('You are about 420 m from your workplace. Clock in within 150 m, or ask your manager for a manual punch with the reason.');
  assert.equal(translate('ar', far.phrase, far.vars), 'أنت على بُعد 420 م تقريبًا من مكان عملك. سجّل الحضور ضمن 150 م، أو اطلب من مديرك تسجيلًا يدويًا مع ذكر السبب.');
  const twice = messagePhrase('You are already clocked in since 08:02. Clock out first.');
  assert.equal(translate('ar', twice.phrase, twice.vars), 'أنت مسجّل حضور منذ 08:02. سجّل الانصراف أولًا.');
  assert.ok(hasArabic(messagePhrase('This is a new phone. HR must approve it before you can clock in with it. HR has been told.').phrase));
  assert.deepEqual(messagePhrase('Anything else'), { phrase: 'Anything else', vars: {} });
});

test('a punch waiting for a signal decides the next button', () => {
  const p = (kind: string) => ({ path: '/api/hr/me/punch', body: { kind } });
  assert.equal(inNowWith(false, []), false);
  assert.equal(inNowWith(false, [p('IN')]), true, 'offline Clock in: offer Clock out');
  assert.equal(inNowWith(true, [p('OUT')]), false);
  assert.equal(inNowWith(false, [p('IN'), p('OUT')]), false);
  assert.equal(inNowWith(true, [{ path: '/api/driver/loaded', body: {} }]), true, 'other waiting actions do not count');
});
