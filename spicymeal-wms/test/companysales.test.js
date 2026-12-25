'use strict';
// Company Sales: leads with a next day to follow up, quotes of meals or goods, and the order an accepted quote becomes. Made-up TEST data.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const AR = require('../src/receivables');
const DS = require('../src/directsales');
const CS = require('../src/companysales');
const { createServer } = require('../src/server');

const D = S.today(), IN3 = S.addDays(D, 3), IN14 = S.addDays(D, 14);
const status = (n, re) => (e) => { assert.equal(e.status, n, e.message); if (re) assert.match(e.message, re); return true; };
function setup(db = openDb(':memory:').db) {
  const user = (n) => db.prepare('SELECT * FROM users WHERE email=?').get(n), item = (code) => db.prepare('SELECT id FROM items WHERE item_code=?').get(code).id;
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES ('TEST Mona', 'test.mkt', 'x', 'MARKETING')").run();
  const x = { db, mgr: user('warehouse'), fac: user('factory'), acc: user('accounts'), cfo: user('cfo'), admin: user('admin'), mkt: user('test.mkt'), A: item('W0001'), B: item('W0002') };
  const put = db.prepare("INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, category_ar, prices, seen_at) VALUES (?,?,?,?,?,?,'2026-01-01T00:00:00Z')");
  put.run('T1', 'TEST Broast', 'بروست', 'Meals', 'وجبات', JSON.stringify([{ price_id: 11, size: 'Small', price: 20 }, { price_id: 12, size: 'Large', price: 30.5 }]));
  put.run('T2', 'TEST Hummus', 'حمص', 'Sides', 'مقبلات', JSON.stringify([{ price_id: 21, price: 6.09 }]));
  DS.setPrices(db, x.cfo, { lines: [{ item_id: x.A, price: '60' }] });
  x.lead = (over = {}, by = x.mkt) => CS.create(db, by, { company: 'TEST Bank', wants: 'Lunch for 120 people', value: '3000', next_date: IN3, next_step: 'Call them', ...over });
  x.meals = (id, over = {}, by = x.mkt) => CS.saveQuote(db, by, id, { kind: 'MEALS', valid_until: IN14, lines: [{ menu_item_id: 'T1', size_key: '12', quantity: 100 }, { menu_item_id: 'T2', size_key: '21', quantity: 50 }], ...over });
  return x;
}
const news = (db, u) => db.prepare('SELECT title, link FROM notifications WHERE user_id=? ORDER BY id DESC').all(u.id);

test('company sales: a lead has an owner and always a next day to follow up; the owner is reminded once', () => {
  const x = setup(), { db, mkt, mgr, admin } = x;
  assert.throws(() => x.lead({ next_date: '' }), status(400)); assert.throws(() => x.lead({ next_date: S.addDays(D, -1) }), status(400, /today or later/));
  assert.throws(() => x.lead({ company: ' ' }), status(400, /Company is required/)); assert.throws(() => x.lead({ email: 'nope' }), status(400, /email/));
  const l = x.lead({ owner_id: mgr.id });
  assert.match(l.number, /^LD-\d{4}-0001$/); assert.deepEqual([l.stage, l.value_h, l.owner_name], ['NEW', 300000, mgr.name]);
  assert.match(news(db, mgr)[0].title, /TEST Bank is yours/);
  assert.throws(() => x.lead({ company: 'test bank' }), status(409, /already has an open lead: LD-/));
  assert.throws(() => CS.addNote(db, mkt, l.id, { kind: 'CALL', text: 'They ask for a price' }), status(400), 'a note says when to follow up next');
  assert.equal(CS.addNote(db, mkt, l.id, { kind: 'CALL', text: 'They ask for a price', next_date: D, next_step: 'Send the quote' }).stage, 'TALKING');
  const at = (h) => new Date(`${D}T${h}:00+03:00`), had = news(db, mgr).length;
  assert.equal(CS.reminders(db, at('07:30')), 0); assert.equal(CS.reminders(db, at('08:10')), 1); assert.equal(CS.reminders(db, at('09:10')), 0);
  assert.equal(news(db, mgr).length, had + 1); assert.match(news(db, mgr)[0].title, /Follow up with TEST Bank today/);
  const s = CS.list(db, admin);
  assert.deepEqual([s.totals.open, s.totals.open_value_h, s.totals.due, s.rows[0].due, s.counts.TALKING], [1, 300000, 1, true, 1]);
});

test('company sales: a manager sees only their own companies and the goods orders of their warehouse', () => {
  const x = setup(), { db, mkt, mgr, fac, acc } = x;
  const mine = x.lead({ owner_id: mgr.id }), other = x.lead({ company: 'TEST School' });
  assert.deepEqual(CS.list(db, mgr).rows.map((r) => r.id), [mine.id]); assert.equal(CS.list(db, acc).rows.length, 2);
  assert.throws(() => CS.get(db, mgr, other.id), status(404));
  assert.deepEqual(CS.update(db, mgr, mine.id, { company: 'TEST Bank', wants: 'Lunch', owner_id: mkt.id }), { id: mine.id, gone: true }, 'given away: the manager no longer sees it');
  assert.throws(() => CS.create(db, acc, { company: 'X' }), status(403));
  CS.saveQuote(db, mkt, other.id, { kind: 'GOODS', warehouse_id: x.mgr.warehouse_id || 1, valid_until: IN14, lines: [{ item_id: x.A, quantity: 2 }] });
  assert.equal(CS.get(db, mgr, other.id).company, 'TEST School'); assert.throws(() => CS.get(db, fac, other.id), status(404));
  assert.throws(() => CS.list(db, db.prepare("SELECT * FROM users WHERE role='BRANCH' LIMIT 1").get()), status(403));
});

test('company sales: menu prices need nobody; another price waits for the CFO, and a newer quote replaces the old one', () => {
  const x = setup(), { db, mkt, cfo, admin } = x, l = x.lead();
  assert.deepEqual(CS.options(db, mkt).menu.map((m) => [m.name, m.price_h]), [['TEST Broast (Small)', 2000], ['TEST Broast (Large)', 3050], ['TEST Hummus', 609]], 'before VAT, as the till keeps them');
  let r = x.meals(l.id), q = r.quotes[0];
  assert.deepEqual([q.status, q.subtotal_h, q.vat_h, q.total_h], ['READY', 100 * 3050 + 50 * 609, 45750 + 4568, 100 * 3050 + 50 * 609 + 50318]);
  assert.equal(CS.list(db, mkt).totals.open_value_h, q.subtotal_h, 'the quote counts instead of the guess');
  const cheap = { lines: [{ menu_item_id: 'T1', size_key: '12', quantity: 100, unit_price: '28' }, { name: 'Two waiters', quantity: 2, unit_price: '150' }] };
  assert.throws(() => x.meals(l.id, cheap), status(400, /the CFO has to approve/));
  r = x.meals(l.id, { ...cheap, price_reason: 'Large order' });
  assert.deepEqual(r.quotes.map((z) => z.status), ['PRICE_APPROVAL', 'REPLACED']); assert.equal(F.financeHome(db, cfo).quotes_price_waiting, 1);
  assert.throws(() => CS.sent(db, mkt, l.id, r.quotes[0].id, { next_date: IN3 }), status(409)); assert.throws(() => CS.accept(db, mkt, l.id, r.quotes[0].id), status(409));
  assert.throws(() => CS.decide(db, admin, l.id, r.quotes[0].id, { approve: true }), status(403)); assert.throws(() => CS.decide(db, cfo, l.id, r.quotes[0].id, { approve: false }), status(400, /Reason is required/));
  assert.equal(CS.decide(db, cfo, l.id, r.quotes[0].id, { approve: false, note: 'Too low' }).quotes[0].status, 'REJECTED');
  assert.match(news(db, mkt)[0].title, /was rejected/);
  r = x.meals(l.id, { ...cheap, price_reason: 'Agreed' }); r = CS.decide(db, cfo, l.id, r.quotes[0].id, { approve: true });
  r = CS.sent(db, mkt, l.id, r.quotes[0].id, { next_date: IN3 }); assert.deepEqual([r.stage, r.quotes[0].status], ['QUOTED', 'SENT']);
  assert.equal(x.meals(l.id, { lines: cheap.lines }, cfo).quotes[0].status, 'READY', 'the CFO sets prices, so nobody else is asked');
  for (const [bad, re] of [[{ lines: [] }, /at least one line/], [{ lines: [{ menu_item_id: 'T1', size_key: '99', quantity: 1 }] }, /not on the menu/], [{ lines: [{ name: 'X', quantity: 1.5, unit_price: '1' }] }, /whole quantity/], [{ lines: [{ name: 'X', quantity: 1 }] }, /enter the price/], [{ valid_until: S.addDays(D, -1) }, /last day/]])
    assert.throws(() => x.meals(l.id, { price_reason: 'x', ...bad }), status(400, re));
});

test('company sales: an accepted quote of meals becomes a customer invoice line by line, and no stock moves', () => {
  const x = setup(), { db, mkt, acc, cfo } = x, l = x.lead(), branch = db.prepare('SELECT id FROM branches ORDER BY id LIMIT 1').get().id;
  const q = x.meals(l.id, { branch_id: branch }).quotes[0], stock = db.prepare('SELECT COUNT(*) n FROM inventory_transactions').get().n;
  let r = CS.accept(db, mkt, l.id, q.id);
  assert.deepEqual([r.stage, r.next_date, r.can.lose], ['WON', null, true]); assert.match(news(db, acc)[0].title, /accepted quote QT-/); assert.equal(F.financeHome(db, acc).quotes_accepted, 1);
  assert.throws(() => CS.invoice(db, acc, l.id, q.id, { date: D }), status(409, /choose the customer/)); assert.throws(() => CS.setCustomer(db, mkt, l.id, { name: 'TEST Bank' }), status(403));
  r = CS.setCustomer(db, acc, l.id, { name: 'TEST Bank', vat_number: '300000000000003', credit_days: 30 }); assert.equal(r.can.invoice, true);
  r = CS.invoice(db, acc, l.id, q.id, { date: D, einvoice_no: 'TEST-E-9' });
  const inv = AR.getInvoice(db, acc, r.invoice_id);
  assert.deepEqual([inv.subtotal_h, inv.vat_h, inv.lines.map((z) => [z.description, z.quantity]), inv.due_date, inv.account_code], [q.subtotal_h, q.vat_h, [['TEST Broast (Large)', 100], ['TEST Hummus', 50]], S.addDays(D, 30), '4120']);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM inventory_transactions').get().n, stock); assert.equal(F.financeHome(db, acc).quotes_accepted, 0);
  assert.throws(() => CS.invoice(db, acc, l.id, q.id, { date: D }), status(409, /already CI-/)); assert.throws(() => CS.lose(db, mkt, l.id, { reason: 'x' }), status(409, /Cancel that first/));
  AR.cancelInvoice(db, cfo, inv.id, { reason: 'Wrong day' });
  assert.equal(CS.get(db, acc, l.id).can.invoice, true, 'a cancelled invoice can be made again');
  const s = CS.lose(db, mkt, l.id, { reason: 'They cancelled the event' }); assert.deepEqual([s.stage, s.quotes[0].status], ['LOST', 'CANCELLED']);
  assert.equal(CS.reopen(db, mkt, l.id, { next_date: IN3 }).stage, 'TALKING');
});

test('company sales: an accepted quote of goods becomes a Direct Sales order at the agreed prices', () => {
  const x = setup(), { db, mkt, mgr, fac, acc, cfo, A } = x, l = x.lead(), wh = mgr.warehouse_id || 1;
  S.supplierReceipt(db, mgr, { supplier_name: 'TEST Supplier', date: D, lines: [{ item_id: A, quantity: 20, unit_price: '40' }] });
  let r = CS.saveQuote(db, mkt, l.id, { kind: 'GOODS', warehouse_id: wh, valid_until: IN14, price_reason: 'Monthly order', lines: [{ item_id: A, quantity: 5, unit_price: '55' }] });
  const q = r.quotes[0]; CS.decide(db, cfo, l.id, q.id, { approve: true }); CS.accept(db, mkt, l.id, q.id);
  assert.match(news(db, mgr)[0].title, /accepted quote/);
  assert.throws(() => CS.recordSale(db, mgr, l.id, q.id), status(409, /choose the customer/)); CS.setCustomer(db, acc, l.id, { name: 'TEST Bank' });
  assert.throws(() => CS.recordSale(db, fac, l.id, q.id), status(404)); assert.throws(() => CS.invoice(db, acc, l.id, q.id, {}), status(409, /Direct Sales/));
  const had = news(db, acc).length; CS.unaccept(db, mkt, l.id, q.id, { next_date: IN3 }); CS.accept(db, mkt, l.id, q.id);
  assert.match(news(db, mgr)[0].title, /ready to be recorded/, 'the customer is known already'); assert.equal(news(db, acc).length, had + 1, 'accounts have nothing to do again');
  r = CS.recordSale(db, mgr, l.id, q.id);
  const d = DS.getSale(db, mgr, r.sale_id); assert.deepEqual([d.status, d.subtotal_h, d.lines[0].unit_price_h], ['READY', 27500, 5500], 'the CFO is not asked twice'); assert.equal(d.from_lead_id, l.id, 'a stopped one is recorded again from the quote');
  assert.deepEqual([r.can.open_sale, CS.get(db, mkt, l.id).can.open_sale], [true, false]);
  assert.throws(() => CS.recordSale(db, mgr, l.id, q.id), status(409, /already DS-/));
  DS.stopSale(db, mgr, d.id, { reason: 'Later' }); assert.equal(CS.get(db, mgr, l.id).can.sale, true, 'a stopped sale can be recorded again');
});

test('company sales: the pages answer the people who sell and nobody else', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false }), x = setup(db), l = x.lead();
  await new Promise((ok) => server.listen(0, ok));
  const crypto = require('node:crypto'), url = `http://localhost:${server.address().port}`;
  const as = (u) => { const tok = crypto.randomBytes(16).toString('hex'); db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(tok).digest('hex'), u.id, new Date(Date.now() + 3600e3).toISOString()); return (path) => fetch(url + path, { headers: { cookie: `wms_session=${tok}` } }).then((r) => r.status); };
  try {
    for (const u of [x.mkt, x.mgr, x.acc, x.cfo, x.admin]) assert.equal(await as(u)('/api/company-sales'), 200, u.role);
    assert.equal(await as(x.mkt)(`/api/company-sales/${l.id}`), 200); assert.equal(await as(x.acc)('/api/company-sales/options'), 403);
    assert.equal(await as(db.prepare("SELECT * FROM users WHERE role='BRANCH' LIMIT 1").get())('/api/company-sales'), 403);
  } finally { server.close(); }
});

test('company sales: the answer can be taken back until it is invoiced, and each list of waiting quotes is its own', () => {
  const x = setup(), { db, mkt, acc, mgr, cfo } = x, l = x.lead();
  let r = x.meals(l.id, { lines: [{ menu_item_id: 'T2', size_key: '21', quantity: 10, unit_price: '5' }], price_reason: 'Large order' });
  assert.deepEqual([CS.list(db, cfo, { stage: 'PRICE' }).rows.map((z) => z.id), CS.list(db, cfo).counts.PRICE, CS.list(db, cfo).partial, CS.list(db, mgr).partial], [[l.id], 1, false, true]);
  CS.decide(db, cfo, l.id, r.quotes[0].id, { approve: true }); CS.sent(db, mkt, l.id, r.quotes[0].id, { next_date: IN3 });
  assert.equal(CS.get(db, mkt, l.id).stage, 'QUOTED'); r = x.meals(l.id); assert.equal(r.stage, 'TALKING', 'the company does not have the new quote yet');
  const q = r.quotes[0].id;
  assert.throws(() => CS.unaccept(db, mkt, l.id, q, { next_date: IN3 }), status(409));
  assert.equal(CS.accept(db, mkt, l.id, q).can.unaccept, true); assert.deepEqual(CS.list(db, acc, { stage: 'ACCOUNTS' }).rows.map((z) => z.id), [l.id]);
  assert.throws(() => CS.unaccept(db, acc, l.id, q, { next_date: IN3 }), status(403)); assert.throws(() => CS.unaccept(db, mkt, l.id, q, {}), status(400), 'a next day again');
  r = CS.unaccept(db, mkt, l.id, q, { next_date: IN3 });
  assert.deepEqual([r.stage, r.quotes[0].status, r.closed_at, r.next_date, r.notes[0].kind], ['QUOTED', 'SENT', null, IN3, 'UNDONE']); assert.match(news(db, acc)[0].title, /was taken back/);
  CS.accept(db, mkt, l.id, q); CS.setCustomer(db, acc, l.id, { name: 'TEST Bank' });
  CS.unaccept(db, mkt, l.id, q, { next_date: IN3 }); CS.accept(db, mkt, l.id, q); assert.match(db.prepare('SELECT body FROM notifications WHERE user_id=? ORDER BY id DESC').get(acc.id).body, /customer is chosen/);
  r = CS.invoice(db, acc, l.id, q, {}); assert.deepEqual([r.can.unaccept, r.can.open_invoice, CS.list(db, acc).counts.ACCOUNTS], [false, true, 0]);
  assert.throws(() => CS.unaccept(db, mkt, l.id, q, { next_date: IN3 }), status(409, /already/));
  const n = x.lead({ company: 'TEST School' }); x.meals(n.id); assert.equal(CS.lose(db, mkt, n.id, { reason: 'No budget' }).quotes[0].status, 'CANCELLED', 'they never got it, so they did not refuse it');
  const w = x.lead({ company: 'TEST Hotel' }), wq = x.meals(w.id).quotes[0]; CS.accept(db, mkt, w.id, wq.id); CS.lose(db, mkt, w.id, { reason: 'They changed their mind' });
  assert.match(news(db, acc)[0].title, /The order of quote .+ was cancelled/);
});
