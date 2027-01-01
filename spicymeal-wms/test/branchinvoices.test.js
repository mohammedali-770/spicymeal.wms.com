'use strict';
// Supplier invoices photographed at the branches: rules, the order gate, the statement match and the morning check. All data is made up, marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const S = require('../src/services');
const F = require('../src/finance');
const BI = require('../src/branchinvoices');
const { createServer } = require('../src/server');

const T = S.today(), Y = S.addDays(T, -1);
const JPEG = () => { const b = Buffer.alloc(400, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b; };
const dataUrl = (buf) => 'data:image/jpeg;base64,' + buf.toString('base64');
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+03:00`);

function setup() {
  const { db } = openDb(':memory:');
  db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-binv-'));
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST HR','binv.hr',?, 'HR_MANAGER',0)").run(user('admin').password_hash);
  const x = { db, acc: user('accounts'), cfo: user('cfo'), hr: user('binv.hr'), admin: user('admin'), jish: user('jish'), awjam: user('awjam'), user };
  x.sup = (name) => F.saveSupplier(db, x.acc, null, { supplier_name: name }).id;
  x.milk = x.sup('TEST Almarai'); x.bread = x.sup('TEST Bakery');
  x.rule = (supplier_id, more = {}) => BI.saveRule(db, x.acc, { supplier_id, ...more });
  x.photo = (who, supplier_id, total, more = {}) => BI.addInvoice(db, who, { supplier_id, date: more.date || T, total, invoice_no: more.invoice_no, note: more.note, photo: dataUrl(JPEG()) }).id;
  x.bell = (uid) => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id').all(uid);
  return x;
}

test('rules: every branch or one branch, invoices per day, delivery weekdays; a branch row wins over the general one', () => {
  const { db, acc, hr, jish, awjam, milk, bread, rule } = setup();
  rule(milk);                                              // 1 a day, every day, every branch
  rule(bread, { per_day: 2, days: '0123456' });
  rule(bread, { branch_id: awjam.branch_id, per_day: 0 }); // Awjam bakes its own
  assert.throws(() => BI.saveRule(db, hr, { supplier_id: milk }), /Only the accountant/);
  assert.throws(() => rule(milk, { per_day: 25 }), /0 to 20/);
  assert.throws(() => rule(milk, { days: 'xyz' }), /at least one delivery day/);
  assert.deepEqual(BI.expectedFor(db, jish.branch_id, T).map((r) => [r.supplier_name, r.expected]), [['TEST Almarai', 1], ['TEST Bakery', 2]]);
  assert.deepEqual(BI.expectedFor(db, awjam.branch_id, T).map((r) => [r.supplier_name, r.expected]), [['TEST Almarai', 1]]);
  // only on delivery days: Friday (5) off
  rule(milk, { days: '012346' });
  const friday = (() => { let d = T; while (new Date(d + 'T00:00:00Z').getUTCDay() !== 5) d = S.addDays(d, 1); return d; })();
  assert.deepEqual(BI.expectedFor(db, jish.branch_id, friday).map((r) => r.supplier_name), ['TEST Bakery']);
  assert.equal(BI.listRules(db, acc).length, 3);
  BI.removeRule(db, acc, BI.listRules(db, acc).find((r) => r.branch_id).id);
  assert.deepEqual(BI.expectedFor(db, awjam.branch_id, S.addDays(friday, 1)).map((r) => r.supplier_name), ['TEST Almarai', 'TEST Bakery']);
});

test('the gate: no rules = nothing blocked; with rules the order waits for one photo per supplier or a "no delivery" mark; before 15:00 it looks at yesterday', () => {
  const { db, jish, milk, bread, rule, photo } = setup();
  const ff = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
  assert.doesNotThrow(() => BI.assertGate(db, jish));
  rule(milk); rule(bread);
  assert.equal(BI.gateDay(at(T, '14:59')), Y);
  assert.equal(BI.gateDay(at(T, '15:00')), T);
  let err;
  try { BI.assertGate(db, jish, at(T, '18:00')); } catch (e) { err = e; }
  assert.equal(err.status, 409);
  assert.match(err.message, /today's supplier invoices first: TEST Almarai, TEST Bakery/);
  assert.equal(err.data.gate, 'BRANCH_INVOICES');
  assert.deepEqual(err.data.suppliers, [milk, bread]);
  photo(jish, milk, '345.00', { invoice_no: 'ALM-1' });
  assert.throws(() => BI.assertGate(db, jish, at(T, '18:00')), /first: TEST Bakery\./);
  BI.markNoDelivery(db, jish, { supplier_id: bread, date: T });
  assert.doesNotThrow(() => BI.assertGate(db, jish, at(T, '18:00')));
  // the morning after: yesterday is judged, and the day order itself is stopped the same way
  assert.throws(() => BI.assertGate(db, jish, at(T, '09:00')), /yesterday's supplier invoices first: TEST Almarai, TEST Bakery/);
  const g = BI.gateDay(new Date());
  if (g !== T) {
    assert.throws(() => S.saveDayOrder(db, jish, { date: S.addDays(T, 1), submit: true, lines: [{ item_id: ff, quantity: 2 }] }), /supplier invoices first/);
    photo(jish, milk, '10.00', { date: g }); BI.markNoDelivery(db, jish, { supplier_id: bread, date: g });
  }
  // the gate day's photos are in: the order goes
  assert.doesNotThrow(() => S.saveDayOrder(db, jish, { date: S.addDays(T, 1), submit: true, lines: [{ item_id: ff, quantity: 2 }] }));
  // the branch's own screen
  const todayView = BI.branchToday(db, jish, {});
  assert.deepEqual(todayView.rows.map((r) => [r.supplier_name, r.state]), [['TEST Almarai', 'OK'], ['TEST Bakery', 'NONE']]);
  assert.equal(todayView.invoices.length, g !== T ? 2 : 1);
  // the order of someone who is not a branch is never gated
  assert.doesNotThrow(() => BI.assertGate(db, db.prepare("SELECT * FROM users WHERE email='accounts'").get()));
});

test('a photo: JPEG or PNG only, a total is required, the same invoice number is refused twice, cancelling needs a reason and a week at most', () => {
  const { db, acc, jish, awjam, hr, milk, photo } = setup();
  assert.throws(() => BI.addInvoice(db, jish, { supplier_id: milk, date: T, total: '12.50', photo: 'data:text/plain;base64,' + Buffer.from('hello').toString('base64') }), /JPEG or PNG/);
  assert.throws(() => BI.addInvoice(db, jish, { supplier_id: milk, date: T, photo: dataUrl(JPEG()) }), /Enter the invoice total/);
  assert.throws(() => BI.addInvoice(db, jish, { supplier_id: milk, date: S.addDays(T, 1), total: '1', photo: dataUrl(JPEG()) }), /cannot be in the future/);
  assert.throws(() => BI.addInvoice(db, jish, { supplier_id: milk, date: S.addDays(T, -9), total: '1', photo: dataUrl(JPEG()) }), /7 days back/);
  assert.throws(() => BI.addInvoice(db, acc, { supplier_id: milk, date: T, total: '1', photo: dataUrl(JPEG()) }), /Only a branch/);
  const a = photo(jish, milk, '1,234.56', { invoice_no: 'ALM-77', note: 'two crates' });
  assert.throws(() => photo(awjam, milk, '50', { invoice_no: 'alm 77' }), /already uploaded/, 'same number, another branch, spaces and case ignored');
  const inv = BI.getInvoice(db, acc, a);
  assert.deepEqual([inv.total_h, inv.invoice_no, inv.branch_name, inv.created_by_name], [123456, 'ALM-77', 'Jish', 'Jish Branch']);
  assert.throws(() => BI.getInvoice(db, awjam, a), /not found/i, 'another branch cannot see it');
  const pic = (u) => { const f = BI.photo(db, u, a); return f.file || f.data; };
  assert.ok(pic(hr), 'HR reads the photo'); assert.ok(pic(jish));
  assert.throws(() => BI.cancelInvoice(db, jish, a, {}), /Say why/);
  assert.throws(() => BI.cancelInvoice(db, awjam, a, { reason: 'x' }), /not found/i);
  // the accountant corrects the number and confirms after reading the photo
  const up = BI.updateInvoice(db, acc, a, { invoice_no: 'ALM-78', total: '1234.56', checked: true });
  assert.equal(up.invoice_no, 'ALM-78'); assert.ok(up.checked_at);
  assert.throws(() => BI.updateInvoice(db, hr, a, { invoice_no: 'x' }), /Only the accountant/);
  BI.cancelInvoice(db, jish, a, { reason: 'wrong photo' });
  assert.equal(BI.listInvoices(db, jish, {}).rows.length, 0);
  assert.equal(BI.listInvoices(db, acc, { state: 'CANCELLED' }).rows[0].cancel_reason, 'wrong photo');
  // after a week only the accountant can cancel
  const old = photo(jish, milk, '9', { date: S.addDays(T, -7) });
  db.prepare('UPDATE branch_invoices SET invoice_date=? WHERE id=?').run(S.addDays(T, -8), old);
  assert.throws(() => BI.cancelInvoice(db, jish, old, { reason: 'late' }), /ask the accountant/);
  BI.cancelInvoice(db, acc, old, { reason: 'late' });
  // a photo replaces a "no delivery" mark
  BI.markNoDelivery(db, jish, { supplier_id: milk, date: T });
  photo(jish, milk, '5');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM branch_no_delivery WHERE branch_id=?').get(jish.branch_id).n, 0);
  assert.throws(() => BI.markNoDelivery(db, jish, { supplier_id: milk, date: T }), /already uploaded/);
  const lines = db.prepare("SELECT summary FROM audit_log WHERE entity IN ('branch_invoice','branch_no_delivery') ORDER BY id").all().map((r) => r.summary);
  assert.match(lines[0], /^Branch invoice photo: TEST Almarai \d{4}-\d{2}-\d{2} SAR 1234\.56 \(ALM-77\)$/);
  assert.ok(lines.some((l) => /^Branch invoice cancelled: TEST Almarai .* — wrong photo$/.test(l)));
});

test('the statement: matched by number, else by amount + branch + date; differences, no photo, listed twice, photos not on it; HR told; remove frees the photos', () => {
  const { db, acc, hr, jish, awjam, milk, photo, bell } = setup();
  const d1 = S.addDays(T, -5), d2 = S.addDays(T, -4), d3 = S.addDays(T, -3);
  const a = photo(jish, milk, '100.00', { date: d1, invoice_no: 'A-1' });
  const b = photo(jish, milk, '200.00', { date: d2 });                 // number not readable
  const c = photo(awjam, milk, '200.00', { date: d2 });                // same amount, other branch
  const d = photo(awjam, milk, '300.00', { date: d3, invoice_no: 'A-4' });
  const e = photo(jish, milk, '50.00', { date: d3, invoice_no: 'A-5' });   // not on the statement
  assert.throws(() => BI.importStatement(db, hr, { supplier_id: milk, from: d1, to: T, lines: [{ amount: 1 }] }), /Only the accountant/);
  const st = BI.importStatement(db, acc, { supplier_id: milk, from: d1, to: T, file_name: 'almarai-dec.xlsx', lines: [
    { date: d1, branch: 'Jish', invoice_no: 'A-1', amount: '100' },
    { date: d2, branch: 'JISH', invoice_no: 'A-2', amount: '200' },      // our photo has no number: amount + branch + date
    { date: d2, branch: 'Awjam branch', invoice_no: 'A-3', amount: '200.05' },
    { date: d3, branch: 'Awjam', invoice_no: 'A-4', amount: '330' },     // we have 300
    { date: d3, branch: 'Jish', invoice_no: 'A-6', amount: '75' },       // never photographed
    { date: d3, branch: 'Jish', invoice_no: 'a 6', amount: '75' },       // the same line twice
  ] });
  assert.deepEqual(st.lines.map((l) => l.result), ['MATCH', 'MATCH', 'MATCH', 'AMOUNT_DIFFERS', 'NO_PHOTO', 'DUPLICATE']);
  assert.deepEqual(st.lines.map((l) => l.invoice_id), [a, b, c, d, null, null]);
  assert.equal(st.lines[3].diff_h, 3000);
  assert.equal(db.prepare('SELECT invoice_no FROM branch_invoices WHERE id=?').get(b).invoice_no, 'A-2', 'the statement gave us the number the branch could not read');
  assert.deepEqual(st.not_on_statement.map((i) => i.id), [e]);
  assert.deepEqual(st.counts, { match: 3, differs: 1, no_photo: 1, duplicate: 1, credit: 0, not_on: 1, open: 3 });
  assert.equal(st.problem_count, 3);
  assert.equal(BI.getInvoice(db, acc, d).statement_result, 'AMOUNT_DIFFERS');
  const hrBell = bell(hr.id);
  assert.equal(hrBell.length, 1);
  assert.match(hrBell[0].title, /Statement of TEST Almarai: 4 line\(s\) need a look/);
  assert.equal(hrBell[0].link, `#/branch-invoices?tab=statements&id=${st.id}`);
  assert.equal(bell(acc.id).length, 0, 'the importer is not told about their own import');
  // a matched photo cannot be cancelled by the branch; HR settles a line
  assert.throws(() => BI.cancelInvoice(db, awjam, d, { reason: 'x' }), /on a supplier statement already/);
  BI.resolveLine(db, hr, st.lines[3].id, { note: 'Supplier agreed to credit SAR 30' });
  assert.equal(BI.getStatement(db, hr, st.id).counts.open, 2);
  assert.equal(BI.listStatements(db, hr)[0].open_count, 2);
  // an invoice number that was on an earlier statement is billed twice, not a missing photo
  const again = BI.importStatement(db, acc, { supplier_id: milk, from: d1, to: T, lines: [{ invoice_no: 'A-1', amount: '100' }] });
  assert.equal(again.lines[0].result, 'DUPLICATE');
  BI.removeStatement(db, acc, again.id);
  BI.removeStatement(db, acc, st.id);
  assert.equal(BI.importStatement(db, acc, { supplier_id: milk, from: d1, to: T, lines: [{ invoice_no: 'A-1', amount: '100' }] }).lines[0].result, 'MATCH');
  // a statement without VAT is lifted before comparing
  const vat = BI.importStatement(db, acc, { supplier_id: milk, from: d1, to: T, includes_vat: false, lines: [{ invoice_no: 'A-5', amount: '43.48' }] });
  assert.equal(vat.lines[0].result, 'MATCH');
  assert.throws(() => BI.importStatement(db, acc, { supplier_id: milk, from: T, to: d1, lines: [{ amount: 1 }] }), /first date is after/);
  assert.throws(() => BI.importStatement(db, acc, { supplier_id: milk, from: d1, to: T, lines: [{ invoice_no: 'Q' }] }), /Row 1 has no amount/);
});

test('the morning check: from 09:00, once a day, yesterday is judged; fewer or more than expected is written down, the branch and the office are told', () => {
  const { db, acc, hr, jish, awjam, milk, bread, rule, photo, bell } = setup();
  rule(milk); rule(bread, { per_day: 2 });
  photo(jish, milk, '10', { date: Y }); photo(jish, bread, '20', { date: Y });                            // bread 1 of 2
  photo(awjam, milk, '10', { date: Y }); photo(awjam, milk, '11', { date: Y });                          // milk 2 of 1
  BI.markNoDelivery(db, awjam, { supplier_id: bread, date: Y });                                          // fine
  assert.equal(BI.morningCheck(db, at(T, '08:59')), 0, 'too early');
  const n = BI.morningCheck(db, at(T, '09:00'));
  const branches = db.prepare('SELECT COUNT(*) n FROM branches WHERE active=1').get().n;
  assert.equal(n, 1 + 1 + (branches - 2) * 2, 'jish bread, awjam milk, and both suppliers for every other branch');
  assert.equal(BI.morningCheck(db, at(T, '10:00')), 0, 'only once a day');
  const alerts = BI.listAlerts(db, hr, {});
  const j = alerts.find((x) => x.branch_id === jish.branch_id), w = alerts.find((x) => x.branch_id === awjam.branch_id);
  assert.deepEqual([j.supplier_name, j.kind, j.expected, j.uploaded], ['TEST Bakery', 'FEWER', 2, 1]);
  assert.deepEqual([w.supplier_name, w.kind, w.expected, w.uploaded], ['TEST Almarai', 'MORE', 1, 2]);
  const jb = bell(jish.id);
  assert.equal(jb.length, 1);
  assert.match(jb[0].title, new RegExp(`Supplier invoices of ${Y}: 1 supplier\\(s\\) do not add up`));
  assert.match(jb[0].body, /TEST Bakery: 1 of 2/);
  assert.equal(jb[0].link, `#/supplier-invoices?date=${Y}`);
  assert.equal(bell(acc.id).length, 1); assert.equal(bell(hr.id).length, 1);
  assert.match(bell(hr.id)[0].title, new RegExp(`${branches} branch\\(es\\) to check`));
  // the branch adds the photo later: the alert shows it; HR settles it
  photo(jish, bread, '21', { date: Y });
  assert.equal(BI.listAlerts(db, acc, {}).find((x) => x.id === j.id).uploaded_now, 2);
  assert.throws(() => BI.resolveAlert(db, jish, j.id, { note: 'done' }), /Only accounts or HR/);
  BI.resolveAlert(db, hr, j.id, { note: 'Photo added the next day' });
  assert.equal(BI.listAlerts(db, acc, {}).some((x) => x.id === j.id), false);
  assert.equal(BI.listAlerts(db, acc, { open: '0' }).find((x) => x.id === j.id).resolve_note, 'Photo added the next day');
  // the month board
  const board = BI.monthBoard(db, acc, { from: Y, to: T });
  const row = board.rows.find((r) => r.branch_id === awjam.branch_id);
  assert.deepEqual([row.expected, row.uploaded, row.more, row.none, row.missing_days], [3, 2, 1, 1, 0]);
  assert.deepEqual(BI.openCounts(db), { alerts: n - 1, lines: 0 });
});

test('over HTTP: the branch uploads and is stopped at the order until the photos are in; HR reads but does not import; the photo is served', async () => {
  const { server, db } = createServer({ dbFile: ':memory:' });
  if (!db.isPostgres) db.uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wms-binv-http-'));
  db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) VALUES ('TEST HR','binv.hr',?, 'HR_MANAGER',0)").run(db.prepare("SELECT password_hash FROM users WHERE email='admin'").get().password_hash);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signIn = async (email) => {
    const res = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: '1234' }) });
    assert.equal(res.status, 200, email);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    return (method, p, body) => fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: base }, body: body ? JSON.stringify(body) : undefined });
  };
  try {
    const acc = await signIn('accounts'), branch = await signIn('jish'), hr = await signIn('binv.hr');
    const milk = F.saveSupplier(db, db.prepare("SELECT * FROM users WHERE email='accounts'").get(), null, { supplier_name: 'TEST Almarai' }).id;
    assert.equal((await hr('POST', '/api/branch-invoices/rules', { supplier_id: milk })).status, 403);
    assert.equal((await acc('POST', '/api/branch-invoices/rules', { supplier_id: milk })).status, 200);
    const ff = db.prepare("SELECT id FROM items WHERE item_code='W0001'").get().id;
    const day = S.addDays(T, 1);
    const blocked = await branch('PUT', '/api/branch/day-order', { date: day, submit: true, lines: [{ item_id: ff, quantity: 1 }] });
    assert.equal(blocked.status, 409);
    const err = await blocked.json();
    assert.match(err.error, /supplier invoices first: TEST Almarai/);
    assert.equal(err.gate, 'BRANCH_INVOICES');
    assert.equal(err.link, '#/supplier-invoices');
    const up = await branch('POST', '/api/branch-invoices', { supplier_id: milk, date: err.day, total: '99.90', photo: dataUrl(JPEG()) });
    assert.equal(up.status, 200);
    const { id } = await up.json();
    assert.equal((await branch('PUT', '/api/branch/day-order', { date: day, submit: true, lines: [{ item_id: ff, quantity: 1 }] })).status, 200);
    const pic = await hr('GET', `/api/branch-invoices/${id}/photo`);
    assert.equal(pic.status, 200);
    assert.equal(pic.headers.get('content-type'), 'image/jpeg');
    assert.ok(Buffer.from(await pic.arrayBuffer()).equals(JPEG()));
    assert.equal((await hr('POST', '/api/branch-invoices/statements', { supplier_id: milk, from: T, to: T, lines: [{ amount: 1 }] })).status, 403);
    assert.equal((await branch('GET', '/api/branch-invoices/board')).status, 403);
    assert.equal((await hr('GET', '/api/branch-invoices/board')).status, 200);
    const today = await (await branch('GET', '/api/branch-invoices/today')).json();
    assert.equal(today.rows.length, 1);
  } finally { server.close(); }
});

test('statement: credit notes are kept, the same file is not taken twice, and accounts can cancel a wrong photo that is on it', () => {
  const { db, acc, hr, jish, milk, photo, bell } = setup();
  const p = photo(jish, milk, '100', { invoice_no: 'A-1' });
  const L = [{ invoice_no: 'A-1', amount: '100', date: T }, { invoice_no: 'CN-1', amount: '-20' }, { invoice_no: 'CN-2', amount: '(1,000.50)' }, { invoice_no: 'CN-3', amount: '5-' }];
  const im = (lines, more = {}) => BI.importStatement(db, acc, { supplier_id: milk, from: Y, to: T, lines, ...more });
  assert.throws(() => im([{ amount: '-abc' }]), /Invalid amount on row 1/);
  const st = im(L);
  assert.deepEqual(st.lines.map((l) => [l.result, l.amount_h]), [['MATCH', 10000], ['CREDIT', -2000], ['CREDIT', -100050], ['CREDIT', -500]]);
  assert.deepEqual([st.counts.open, st.counts.credit, st.problem_count, st.totals.statement_h], [0, 3, 0, -92550]);
  assert.equal(BI.listStatements(db, acc)[0].open_count, 0);
  assert.equal(bell(hr.id).length, 0, 'a credit note is nobody’s problem');
  // the same file again, in another order: refused, and nobody is told that photos are missing
  assert.throws(() => im([...L].reverse()), (e) => e.status === 409 && /already imported/.test(e.message));
  assert.equal(bell(hr.id).length, 0);
  // the branch cannot cancel an invoice on a statement; accounts can, and its line is open again
  assert.throws(() => BI.cancelInvoice(db, jish, p, { reason: 'TEST' }), /ask the accountant/);
  BI.cancelInvoice(db, acc, p, { reason: 'TEST wrong photo' });
  const after = BI.getStatement(db, acc, st.id);
  assert.deepEqual([after.lines[0].result, after.lines[0].invoice_id, after.counts.open, after.problem_count], ['NO_PHOTO', null, 1, 1]);
});
