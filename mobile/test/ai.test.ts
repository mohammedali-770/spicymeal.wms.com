import assert from 'node:assert/strict';
import test from 'node:test';
import { aiChanged, aiForm, aiRoute, aiSaveBody, aiState, aiUsd, briefText, capUsed, dayLabel, askGen, askTurns, clearAsk, keepTurns, storeAsk, type Brief } from '../src/lib/ai-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

test('the brief and Ask the ERP open natively for the administrator and the CFO, the AI settings for the administrator only', () => {
  for (const role of ['ADMIN', 'CFO']) {
    assert.deepEqual(nativeRoute('#/brief', role), { pathname: '/ai', params: {} });
    assert.deepEqual(nativeRoute('#/ask', role), { pathname: '/ai/ask', params: {} });
  }
  assert.deepEqual(nativeRoute('#/ai', 'ADMIN'), { pathname: '/ai/settings', params: {} });
  assert.equal(aiRoute('#/ai', 'CFO'), null);
  assert.equal(aiRoute('#/brief', 'ACCOUNTANT'), null);
  assert.equal(aiRoute('#/ask', 'BRANCH'), null);
  // the link keeps the day and the language; anything else is dropped
  assert.deepEqual(aiRoute('#/brief?day=2026-12-20&lang=ar&x=1', 'CFO'), { pathname: '/ai', params: { day: '2026-12-20', lang: 'ar' } });
  assert.deepEqual(aiRoute('#/brief?day=yesterday&lang=fr', 'CFO'), { pathname: '/ai', params: {} });
});

test('the brief shows the chosen language, or English when that one is missing; nothing until it is written', () => {
  const en = { headline: 'Good day', highlights: ['a'], concerns: [], actions: [] }, ar = { ...en, headline: 'يوم جيد' };
  const b = (over: Partial<Brief>): Brief => ({ biz_date: '2026-12-20', status: 'DONE', content: { en, ar }, model: 'm', cost_micro: 1, error: null, by_name: null, updated_at: '', ...over });
  assert.equal(briefText(b({}), 'ar')?.headline, 'يوم جيد');
  assert.equal(briefText(b({ content: { en } }), 'ar')?.headline, 'Good day');
  assert.equal(briefText(b({ status: 'RUNNING' }), 'en'), null);
  assert.equal(briefText(null, 'en'), null);
  assert.equal(dayLabel({ biz_date: '2026-12-20', status: 'FAILED' }), '2026-12-20 ✕');
  assert.equal(dayLabel({ biz_date: '2026-12-20', status: 'DONE' }), '2026-12-20');
});

test('the AI settings form sends what the website sends; a switch the server has not stored is on', () => {
  const f = aiForm({ enabled: false, model: 'claude-opus-5-5', monthly_cap_usd: 50, brief_enabled: true, brief_hour: '07' });
  assert.deepEqual(f, { enabled: false, model: 'claude-opus-5-5', cap: '50', brief_enabled: true, brief_hour: '07', receipts_enabled: true, email_enabled: true, assistant_enabled: true });
  assert.equal(aiChanged(f, { ...f }), false);
  const g = { ...f, enabled: true, cap: ' 80 ', email_enabled: false };
  assert.equal(aiChanged(f, g), true);
  assert.deepEqual(aiSaveBody(g), { enabled: true, model: 'claude-opus-5-5', monthly_cap_usd: '80', brief_enabled: true, brief_hour: '07', receipts_enabled: true, email_enabled: false, assistant_enabled: true });
});

test('cost in dollars, the cap meter and the status line', () => {
  assert.equal(aiUsd(1234), '$0.0012');
  assert.equal(aiUsd(12_500_000), '$12.50');
  assert.equal(aiUsd(null), '$0.00');
  assert.equal(capUsed(25e6, 50e6), 50);
  assert.equal(capUsed(80e6, 50e6), 100);
  assert.equal(capUsed(0, 0), 100);
  assert.deepEqual(aiState({ ready: true, key_set: true }), ['AI is connected and switched on.', 'ok']);
  assert.equal(aiState({ ready: false, key_set: false })[0], 'AI is not working yet: the key is not on the server.');
  assert.equal(aiState({ ready: false, key_set: true })[0], 'AI is switched off.');
});

test('Ask the ERP keeps the newest 20 turns', () => {
  const h = Array.from({ length: 25 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', text: String(i) }));
  assert.equal(keepTurns(h).length, 20);
  assert.equal(keepTurns(h)[0].text, '5');
});

test('a cleared Ask the ERP conversation never comes back', () => {
  clearAsk();
  const g = askGen();
  assert.equal(storeAsk(g, [{ role: 'user', text: 'Sales today?' }]), true);
  assert.equal(askTurns().length, 1);
  // "New conversation" or signing out while the answer is on its way
  clearAsk();
  assert.deepEqual(askTurns(), []);
  assert.equal(storeAsk(g, [{ role: 'user', text: 'Sales today?' }, { role: 'assistant', text: '12,000 SAR' }]), false);
  assert.deepEqual(askTurns(), []);
  // the new conversation still stores, and keeps only the newest 20 turns
  const h = Array.from({ length: 25 }, (_, i) => ({ role: 'user' as const, text: String(i) }));
  assert.equal(storeAsk(askGen(), h), true);
  assert.equal(askTurns().length, 20);
});
