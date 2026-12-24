'use strict';
// Claude (AI): the settings, the usage log and spend cap, and the daily business brief, with a made-up Claude client
// (no real API call is ever made by the tests). Sales are made-up data marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LY = require('../src/lwsync');
const AI = require('../src/ai');
const AIB = require('../src/aibrief');

const B = 'TEST-BRANCH-AI';
const D = '2026-11-29';
const ENV = { ANTHROPIC_API_KEY: 'test-key-not-real' };
const admin = (db) => db.prepare("SELECT * FROM users WHERE role='ADMIN' AND active=1").get();
const cfo = (db) => db.prepare("SELECT * FROM users WHERE role='CFO' AND active=1").get();

function fixture({ sales = true } = {}) {
  const { db } = openDb(':memory:');
  if (sales) {
    S.touchBranch(db, B, 'TEST Branch', 'فرع تجريبي', '2026-09-01T00:00:00Z');
    const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
    let n = 0;
    const order = (day, total) => {
      const o = { order_ref: `TEST-${++n}`, order_number: `#${n}`, branch_id: B, date: `${day}T09:00:00Z`, status: 'paid', order_type: 'pickup', source: 'LAZYWAITPOS', total, subtotal: total, vat: 0, discount: 0 };
      const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z' });
      w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
    };
    for (let d = S.addDays(D, -20); d <= D; d = S.addDays(d, 1)) for (let i = 0; i < (d === D ? 12 : 10); i++) order(d, 50);
    S.rebuildDaily(db);
  }
  return db;
}
// a made-up Claude client that records each request and answers with a brief in both languages
function fakeClient({ fail = null, usage = { input_tokens: 2000, output_tokens: 500 }, stop = 'end_turn' } = {}) {
  const calls = [];
  const answer = { en: { headline: 'TEST sales rose.', highlights: ['TEST Branch up 20%.'], concerns: [], actions: [] },
    ar: { headline: 'ارتفعت المبيعات.', highlights: ['ارتفاع فرع تجريبي.'], concerns: [], actions: [] } };
  const create = async (req) => {
    calls.push(req);
    if (fail) { const e = new Error('fail'); e.status = fail; throw e; }
    return { model: req.model, stop_reason: stop, usage, content: [{ type: 'text', text: JSON.stringify(answer) }] };
  };
  return { calls, messages: { create }, beta: { messages: { create } } };
}
const on = (db, more = {}) => AI.setSettings(db, admin(db), { enabled: true, ...more }, ENV);

test.afterEach(() => AI.setClient(null));

test('AI starts switched off with Opus 5.5 and a $50 cap, and only the administrator changes it', () => {
  const db = fixture({ sales: false });
  const s = AI.getStatus(db, admin(db), {});
  assert.equal(s.settings.enabled, false);
  assert.equal(s.settings.model, 'claude-opus-5-5');
  assert.equal(s.settings.monthly_cap_usd, 50);
  assert.equal(s.key_set, false);
  assert.throws(() => AI.getStatus(db, cfo(db)), /Only the administrator/);
  assert.throws(() => AI.setSettings(db, admin(db), { model: 'gpt-4' }), /Choose a model/);
  assert.throws(() => AI.setSettings(db, admin(db), { monthly_cap_usd: -1 }), /Monthly cap/);
  const r = on(db, { model: 'claude-sonnet-5-5', monthly_cap_usd: 30 });
  assert.equal(r.ready, true);
  assert.equal(r.settings.model, 'claude-sonnet-5-5');
  const log = db.prepare("SELECT summary FROM audit_log WHERE action='AI_SETTINGS_CHANGED'").all();
  assert.equal(log.length, 1);
  assert.match(log[0].summary, /switched on.*Claude Sonnet 5.5.*\$30/);
});

test('a call is refused while AI is off, and every call is logged with its cost', async () => {
  const db = fixture({ sales: false });
  const c = fakeClient(); AI.setClient(c);
  await assert.rejects(AI.ask(db, { feature: 'test', system: 's', prompt: 'p' }, ENV), /switched off/);
  assert.equal(c.calls.length, 0);
  on(db);
  const r = await AI.ask(db, { feature: 'test', user: admin(db), system: 's', prompt: 'p' }, ENV);
  assert.match(r.text, /TEST sales rose/);
  // Opus 5.5 goes through the fallback-enabled request; the cost is 2000 × $4 + 500 × $20 per million = $0.018
  assert.equal(c.calls[0].model, 'claude-opus-5-5');
  assert.equal(c.calls[0].fallbacks, 'default');
  const row = db.prepare('SELECT * FROM ai_usage').get();
  assert.equal(row.status, 'OK');
  assert.equal(row.cost_micro, 18000);
  assert.equal(row.user_id, admin(db).id);
});

test('a failed call is logged and explained without passing on the provider’s message', async () => {
  const db = fixture({ sales: false });
  on(db); AI.setClient(fakeClient({ fail: 401 }));
  await assert.rejects(AI.ask(db, { feature: 'test', system: 's', prompt: 'p' }, ENV), /key was not accepted/);
  const row = db.prepare('SELECT * FROM ai_usage').get();
  assert.equal(row.status, 'ERROR');
  assert.equal(row.cost_micro, 0);
});

test('the monthly cap stops AI calls and tells the administrator once', async () => {
  const db = fixture({ sales: false });
  on(db, { monthly_cap_usd: 1 });
  const c = fakeClient({ usage: { input_tokens: 100000, output_tokens: 40000 } }); AI.setClient(c);   // $1.20
  await AI.ask(db, { feature: 'test', system: 's', prompt: 'p' }, ENV);
  await assert.rejects(AI.ask(db, { feature: 'test', system: 's', prompt: 'p' }, ENV), /spend cap \(\$1\) is reached/);
  await assert.rejects(AI.ask(db, { feature: 'test', system: 's', prompt: 'p' }, ENV), /spend cap/);
  assert.equal(c.calls.length, 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM notifications WHERE title LIKE 'AI spend cap%'").get().n, db.prepare("SELECT COUNT(*) n FROM users WHERE role='ADMIN' AND active=1").get().n);
  on(db, { monthly_cap_usd: 5 });
  await AI.ask(db, { feature: 'test', system: 's', prompt: 'p' }, ENV);
  assert.equal(c.calls.length, 2);
});

test('the brief facts come from the sales store and name no cashier or customer', () => {
  const db = fixture();
  const f = AIB.facts(db, D);
  assert.equal(f.sales.business_day, D);
  assert.equal(f.sales.day.net_sales_sar, 600);               // 12 × SAR 50
  assert.equal(f.sales.same_day_last_week.net_sales_sar, 500);
  assert.equal(f.sales.change_vs_last_week_pct, 20);
  assert.equal(f.sales.branches[0].branch_en, 'TEST Branch');
  assert.equal(f.sales.branches[0].branch_ar, 'فرع تجريبي');
  assert.doesNotMatch(JSON.stringify(f), /cashier|customer_|phone/i);
  assert.equal(AIB.facts(db, '2026-12-25'), null);              // no sales that day: nothing to write
});

test('the hourly job writes the brief once a day after the hour, in both languages, and tells the administrator and the CFO', async () => {
  const db = fixture();
  const c = fakeClient(); AI.setClient(c);
  const at = (hhmm) => Date.parse(`2026-11-30T${hhmm}:00+03:00`);
  assert.equal(await AIB.runDue(db, at('08:00'), ENV), null);               // AI is off
  on(db, { brief_hour: '07' });
  assert.equal(await AIB.runDue(db, at('06:30'), ENV), null);               // before the hour
  assert.equal(await AIB.runDue(db, at('07:05'), ENV), 'DONE');
  assert.equal(await AIB.runDue(db, at('08:05'), ENV), null);               // once a day
  assert.equal(c.calls.length, 1);
  assert.equal(c.calls[0].output_config.format.type, 'json_schema');
  assert.match(c.calls[0].messages[0].content, /"net_sales_sar":600/);
  const g = AIB.get(db, cfo(db), {});
  assert.equal(g.brief.biz_date, D);
  assert.equal(g.brief.content.ar.headline, 'ارتفعت المبيعات.');
  assert.equal(g.can_write, false);
  const told = db.prepare("SELECT user_id FROM notifications WHERE title=?").all(`Daily business brief for ${D} is ready`).map((r) => r.user_id);
  assert.ok(told.includes(admin(db).id) && told.includes(cfo(db).id));
  const wm = db.prepare("SELECT * FROM users WHERE role='WAREHOUSE_MANAGER' AND active=1").get();
  assert.throws(() => AIB.get(db, wm, {}), /Only the administrator and the CFO/);
});

test('a failed brief is retried at most 3 times, and the administrator can write it again', async () => {
  const db = fixture();
  on(db, { brief_hour: '07' });
  AI.setClient(fakeClient({ fail: 500 }));
  for (let h = 7; h < 12; h++) await AIB.runDue(db, Date.parse(`2026-11-30T${String(h).padStart(2, '0')}:05:00+03:00`), ENV);
  const row = db.prepare('SELECT * FROM ai_briefs WHERE biz_date=?').get(D);
  assert.equal(row.status, 'FAILED');
  assert.equal(row.tries, 3);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_usage').get().n, 3);
  // writeNow uses the last complete business day of today's clock; give it the same day directly
  AI.setClient(fakeClient());
  assert.equal(await AIB.produce(db, D, admin(db), true), 'DONE');
  assert.equal(db.prepare('SELECT status FROM ai_briefs WHERE biz_date=?').get(D).status, 'DONE');
});
