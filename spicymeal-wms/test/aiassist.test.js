'use strict';
// Claude (AI) "Ask the ERP": the read-only tools and the tool loop, with a made-up Claude client (no real call).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/lwstore');
const LY = require('../src/lwsync');
const AI = require('../src/ai');
const AIA = require('../src/aiassist');

const B = 'TEST-BRANCH-ASK';
const D = '2026-11-29';
const ENV = { ANTHROPIC_API_KEY: 'test-key-not-real' };
const role = (db, r) => db.prepare('SELECT * FROM users WHERE role=? AND active=1').get(r);

function fixture() {
  const { db } = openDb(':memory:');
  S.touchBranch(db, B, 'TEST Ask Branch', 'فرع تجريبي', '2026-09-01T00:00:00Z');
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  let n = 0;
  for (let d = S.addDays(D, -9); d <= D; d = S.addDays(d, 1)) for (let i = 0; i < 4; i++) {
    const o = { order_ref: `TEST-ASK-${++n}`, order_number: `#${n}`, branch_id: B, date: `${d}T09:00:00Z`, status: 'paid', order_type: 'pickup', source: 'LAZYWAITPOS', total: 25, subtotal: 25, vat: 0, discount: 0 };
    const m = LY.mapOrder(o, { rules, cutoffOf, secret: null, nowIso: '2026-11-30T00:00:00Z' });
    w.write(m.row, m.payments, m.items, '2026-11-30T00:00:00Z');
  }
  S.rebuildDaily(db);
  AI.setSettings(db, role(db, 'ADMIN'), { enabled: true });
  return db;
}
// answers in order: each entry is the content of one reply
function scripted(replies) {
  const calls = [];
  const create = async (req) => {
    calls.push(JSON.parse(JSON.stringify(req)));
    const content = replies[Math.min(calls.length - 1, replies.length - 1)];
    return { model: req.model, stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: { input_tokens: 1000, output_tokens: 100 }, content };
  };
  return { calls, messages: { create }, beta: { messages: { create } } };
}
test.afterEach(() => AI.setClient(null));

test('ask: Claude calls a read-only tool, gets the ERP figures and answers; only admin and CFO', async () => {
  const db = fixture();
  const fc = scripted([
    [{ type: 'text', text: 'Let me check.' }, { type: 'tool_use', id: 't1', name: 'sales', input: { from: S.addDays(D, -6), to: D, group_by: 'total', branch: 'ask' } }],
    [{ type: 'text', text: 'Last 7 days: 700 SAR.' }],
  ]);
  AI.setClient(fc);
  const r = await AIA.askErp(db, role(db, 'CFO'), { question: 'How much did we sell in the last 7 days?', history: [{ role: 'assistant', text: 'hi' }] }, ENV);
  assert.equal(r.answer, 'Last 7 days: 700 SAR.');
  assert.deepEqual(r.tools_used, ['sales']);
  const second = fc.calls[1];
  const result = second.messages[second.messages.length - 1].content[0];
  assert.equal(result.type, 'tool_result');
  const data = JSON.parse(result.content);
  assert.equal(data.net_sales_sar, 700);
  assert.equal(data.paid_orders, 28);
  assert.equal(fc.calls[0].messages[0].role, 'user', 'a history that starts with the assistant is trimmed');
  assert.ok(fc.calls[0].tools.every((t) => AIA.RUN[t.name]), 'every tool offered can be run');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM ai_usage WHERE feature='assistant'").get().n, 2);
  await assert.rejects(AIA.askErp(db, role(db, 'ACCOUNTANT'), { question: 'x' }, ENV), /administrator and the CFO/);
  await assert.rejects(AIA.askErp(db, role(db, 'ADMIN'), { question: '  ' }, ENV), /Type a question/);
});

test('ask: tool errors go back to Claude; the loop stops after a few turns; tools read figures correctly', async () => {
  const db = fixture();
  const fc = scripted([[{ type: 'tool_use', id: 'x', name: 'sales', input: { from: 'bad', to: D, group_by: 'total' } }]]);
  AI.setClient(fc);
  const r = await AIA.askErp(db, role(db, 'ADMIN'), { question: 'loop' }, ENV);
  assert.equal(r.incomplete, true);
  assert.equal(fc.calls.length, 6);
  const err = fc.calls[1].messages[2].content[0];
  assert.equal(err.is_error, true);
  assert.match(err.content, /YYYY-MM-DD/);
  // the tools themselves
  const byBranch = AIA.RUN.sales(db, { from: D, to: D, group_by: 'branch' });
  assert.equal(byBranch.branches[0].branch, 'TEST Ask Branch');
  assert.equal(byBranch.branches[0].net_sales_sar, 100);
  assert.equal(AIA.RUN.sales(db, { from: S.addDays(D, -2), to: D, group_by: 'day' }).days.length, 3);
  assert.throws(() => AIA.RUN.sales(db, { from: D, to: D, group_by: 'total', branch: 'nowhere' }), /No branch matches/);
  assert.ok(Array.isArray(AIA.RUN.menu_items(db, { from: S.addDays(D, -6), to: D, order: 'top', limit: 5 }).items));
  assert.ok(Array.isArray(AIA.RUN.sales_alerts(db).alerts));
  const w = AIA.RUN.waiting_and_operations(db);
  assert.ok('purchase_orders_waiting_approval' in w && Array.isArray(w.payment_requests_waiting));
  assert.ok(Array.isArray(AIA.RUN.supplier_balances(db).approved_not_paid));
  AI.setSettings(db, role(db, 'ADMIN'), { assistant_enabled: false });
  await assert.rejects(AIA.askErp(db, role(db, 'ADMIN'), { question: 'x' }, ENV), /feature is switched off/);
});
