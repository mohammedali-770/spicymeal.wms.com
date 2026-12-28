'use strict';
// Tills & Licences (tillwatch.js) on made-up tills, sales and e-invoices (all marked TEST): the things to look at, who is
// told and when, the licence list, and who may open and change what. Everything it reads is the ERP's own data.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const LW = require('../src/lwsource');
const W = require('../src/tillwatch');
const { createServer } = require('../src/server');

const NOW = Date.parse('2026-12-24T05:00:00Z');   // 08:00 in Riyadh
const DAY = 864e5, HOUR = 3600e3;
const ago = (ms) => new Date(NOW - ms).toISOString();
const who = (db, role) => db.prepare('SELECT * FROM users WHERE role=?').get(role);
const notes = (db, role) => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id').all(who(db, role).id);
const open = (db) => db.prepare('SELECT issue_key, severity FROM sys_watch_issues WHERE resolved_at IS NULL ORDER BY issue_key').all().map((r) => `${r.issue_key} ${r.severity}`);

function setup() {
  const { db } = openDb(':memory:');
  const [b1, b2] = db.prepare('SELECT id, branch_name FROM branches ORDER BY id LIMIT 2').all();
  let n = 0;
  const till = (branch, letter, { training = 0, linked = true, seen = null, active = 1 } = {}) => Number(db.prepare(
    'INSERT INTO pos_terminals (branch_id, name, letter, training, active, key_hash, last_seen_at, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(branch.id, `TEST till ${letter}`, letter, training, active, linked ? `TEST-KEY-${++n}` : null, seen, ago(90 * DAY)).lastInsertRowid);
  const cashier = (branch) => Number(db.prepare("INSERT INTO pos_cashiers (branch_id, name, pin_salt, pin_hash, pin_set_at, created_at) VALUES (?,?,'x','x',?,?)")
    .run(branch.id, `TEST cashier ${++n}`, ago(90 * DAY), ago(90 * DAY)).lastInsertRowid);
  const sale = (tillId, branch, cashierId, at, training = 0) => db.prepare(`INSERT INTO pos_orders (uuid, terminal_id, branch_id, seq, order_no, order_type, status, training, created_at, cashier_id,
      subtotal_h, total_h, vat_h, received_at) VALUES (?,?,?,?,?,'PICKUP','PAID',?,?,?,1150,1150,150,?)`).run(`TEST-O-${++n}`, tillId, branch.id, n, `T${n}`, training, at, cashierId, at);
  const icv = new Map(); // each till counts its own invoices, with no number missing
  const next = (tillId) => { icv.set(tillId, (icv.get(tillId) || 0) + 1); return icv.get(tillId); };
  const invoice = (tillId, branch, status, at, { kind = 'INVOICE', tries = 0, result = null } = {}) => Number(db.prepare(
    "INSERT INTO pos_invoices (uuid, terminal_id, branch_id, kind, number, icv, hash, xml, status, tries, result, received_at) VALUES (?,?,?,?,?,?,'h','<x/>',?,?,?,?)")
    .run(`TEST-I-${++n}`, tillId, branch.id, kind, `TEST-${n}`, next(tillId), status, tries, result, at).lastInsertRowid);
  return { db, b1, b2, till, cashier, sale, invoice, skip: next };
}

test('tills and licences: a till that sold lately and went quiet is listed, a branch with none left is urgent, and each is told once', () => {
  const c = setup(), { db, b1, b2 } = c;
  const c1 = c.cashier(b1), c2 = c.cashier(b2);
  const a = c.till(b1, 'A', { seen: ago(HOUR) }), b = c.till(b1, 'B', { seen: ago(4 * DAY) });
  c.till(b1, 'C', { training: 1, seen: ago(9 * DAY) });
  c.till(b1, 'D', { linked: false });
  const e = c.till(b1, 'E', { seen: ago(40 * DAY) });
  c.till(b1, 'F', { seen: ago(9 * DAY), active: 0 });
  const z = c.till(b2, 'A', { seen: ago(3 * DAY) });
  c.sale(a, b1, c1, ago(2 * HOUR)); c.sale(b, b1, c1, ago(5 * DAY)); c.sale(e, b1, c1, ago(60 * DAY)); c.sale(z, b2, c2, ago(3 * DAY));
  db.prepare("INSERT INTO pos_zatca_units (terminal_id, env, status, updated_at) VALUES (?, 'sandbox', 'READY', ?)").run(a, ago(DAY));

  const r = W.evaluate(db, { nowMs: NOW });
  assert.deepEqual(r, { opened: 2, closed: 0, open: 2, told: 2 });
  assert.deepEqual(open(db), [`BRANCH_DARK:${b2.id} HIGH`, `TILL_QUIET:${b} WARN`]);
  const o = W.overview(db, who(db, 'CFO'), { nowMs: NOW });
  assert.deepEqual(o.tills.map((t) => `${t.branch_name === b1.branch_name ? 1 : 2}${t.letter}:${t.state}${t.einvoice_ready ? ':ready' : ''}`),
    [...(b1.branch_name < b2.branch_name ? ['1A:in_use:ready', '1B:quiet', '1C:training', '1D:not_linked', '1E:idle', '2A:quiet'] : ['2A:quiet', '1A:in_use:ready', '1B:quiet', '1C:training', '1D:not_linked', '1E:idle'])]);
  // the till's link to ZATCA comes in Branch POS's own words
  assert.deepEqual([...new Set(o.tills.map((t) => `${t.zatca_status}:${t.einvoice_ready}`))].sort(), ['NONE:false', 'READY:true']);
  assert.deepEqual(o.counts, { issues: 2, urgent: 1, tills_in_use: 1, tills_quiet: 2, einvoices_bad: 0, licences_soon: 0 });
  assert.equal(o.issues[0].rule, 'BRANCH_DARK');
  assert.equal(o.issues[0].title_en, `No till at ${b2.branch_name} has reached the ERP for 3 days`);
  assert.match(o.issues[0].title_ar, /منذ 3 أيام/);
  assert.equal(o.issues[1].title_en, `Till B at ${b1.branch_name} has not reached the ERP for 4 days`);
  assert.equal(o.can.edit, false);

  // the administrator and the CFO are told once, with a link to the screen; an accountant is not
  for (const role of ['ADMIN', 'CFO']) assert.deepEqual(notes(db, role).map((x) => [x.title, x.link]), [['Tills & Licences: 2 new things to look at', '#/till-watch']]);
  assert.equal(notes(db, 'ACCOUNTANT').length, 0);
  assert.deepEqual(W.evaluate(db, { nowMs: NOW + HOUR }), { opened: 0, closed: 0, open: 2, told: 0 });
  assert.equal(notes(db, 'ADMIN').length, 1);

  // the branch's till reaches the ERP again: its line closes by itself
  db.prepare('UPDATE pos_terminals SET last_seen_at=? WHERE id=?').run(new Date(NOW + HOUR).toISOString(), z);
  assert.deepEqual(W.evaluate(db, { nowMs: NOW + 2 * HOUR }), { opened: 0, closed: 1, open: 1, told: 0 });
  assert.deepEqual(open(db), [`TILL_QUIET:${b} WARN`]);
  assert.deepEqual(W.openIssues(db).map((i) => [i.rule, i.branch_name]), [['TILL_QUIET', b1.branch_name]]);
});

test('tills and licences: a practice sale does not make a till count as selling', () => {
  const c = setup(), { db, b1 } = c;
  const t = c.till(b1, 'A', { seen: ago(5 * DAY) });
  c.sale(t, b1, c.cashier(b1), ago(5 * DAY), 1);
  assert.deepEqual(W.findings(db, { nowMs: NOW }), []);
  assert.equal(W.tills(db, NOW)[0].state, 'idle');
});

test('tills and licences: e-invoices ZATCA did not take, and ones waiting more than a day, are urgent until they are sent', () => {
  const c = setup(), { db, b1, b2 } = c;
  const a = c.till(b1, 'A', { seen: ago(HOUR) }), z = c.till(b2, 'A', { seen: ago(HOUR) });
  for (let i = 0; i < 3; i++) c.invoice(a, b1, 'REPORTED', ago((i + 1) * DAY));
  c.invoice(a, b1, 'REPORTED', ago(20 * DAY));                       // older than the seven days counted
  c.invoice(a, b1, 'WARNING', ago(2 * DAY));
  c.invoice(a, b1, 'PENDING', ago(HOUR));                            // just sold: not late yet
  const late = c.invoice(a, b1, 'PENDING', ago(30 * HOUR), { tries: 4 });
  const bad = c.invoice(a, b1, 'REJECTED', ago(12 * DAY), { kind: 'CREDIT', tries: 1, result: JSON.stringify({ http: 400, status: 'REJECTED', messages: ['TEST-CODE TEST the seller VAT number is wrong'] }) });
  const dead = c.invoice(a, b1, 'FAILED', ago(3 * DAY), { tries: 12, result: 'not json' });
  c.invoice(a, b1, 'TRAINING', ago(DAY));
  c.invoice(z, b2, 'REPORTED', ago(DAY));

  const e = W.einvoices(db, NOW);
  assert.deepEqual([e.from, e.to], ['2026-12-17', '2026-12-24']);
  const row = (b) => e.rows.find((r) => r.branch_id === b.id);
  assert.deepEqual(row(b1), { branch_id: b1.id, branch_name: b1.branch_name, total: 7, reported: 3, warned: 1, waiting: 1, late: 1, rejected: 1, failed: 1 });
  assert.deepEqual(row(b2), { branch_id: b2.id, branch_name: b2.branch_name, total: 1, reported: 1, warned: 0, waiting: 0, late: 0, rejected: 0, failed: 0 });
  assert.deepEqual(e.stuck.map((s) => [s.id, s.status, s.kind, s.tries, s.till, s.why]),
    [[late, 'LATE', 'INVOICE', 4, 'A', null], [dead, 'FAILED', 'INVOICE', 12, 'A', null], [bad, 'REJECTED', 'CREDIT', 1, 'A', 'TEST-CODE TEST the seller VAT number is wrong']]);

  W.evaluate(db, { nowMs: NOW });
  assert.deepEqual(open(db), [`EINV_FAILED:${b1.id} HIGH`, `EINV_LATE:${b1.id} HIGH`]);
  const o = W.overview(db, who(db, 'ADMIN'), { nowMs: NOW });
  assert.equal(o.counts.einvoices_bad, 3);
  assert.deepEqual(o.issues.map((i) => i.title_en).sort(), [`1 e-invoice from ${b1.branch_name} has waited more than 24 hours to be reported to ZATCA`, `2 e-invoices from ${b1.branch_name} were not accepted by ZATCA`]);
  assert.match(o.issues.find((i) => i.rule === 'EINV_FAILED').title_ar, /^فاتورتان إلكترونيتان من /);

  // sent again and accepted (Branch POS does that): the lines close
  db.prepare("UPDATE pos_invoices SET status='REPORTED' WHERE id IN (?,?,?)").run(late, bad, dead);
  assert.deepEqual(W.evaluate(db, { nowMs: NOW + HOUR }), { opened: 0, closed: 2, open: 0, told: 0 });
});

test('tills and licences: missing and broken invoices, sales with none, a refused one issued again, and a till certificate about to end', () => {
  const c = setup(), { db, b1 } = c, a = c.till(b1, 'A', { seen: ago(HOUR) }), who1 = c.cashier(b1);
  const bad = c.invoice(a, b1, 'REJECTED', ago(DAY));
  c.invoice(a, b1, 'REPORTED', ago(DAY));
  db.prepare("UPDATE pos_invoices SET replaced_by='TEST-new' WHERE id=?").run(bad); // issued again: nothing left to do
  W.evaluate(db, { nowMs: NOW });
  assert.deepEqual(open(db), []);
  c.skip(a); // the next invoice never arrived
  const broken = c.invoice(a, b1, 'REPORTED', ago(5 * HOUR));
  db.prepare("UPDATE pos_invoices SET problem='CHAIN' WHERE id=?").run(broken);
  db.prepare("INSERT INTO pos_zatca_units (terminal_id, env, status, cert, onboarded_at, updated_at) VALUES (?,'sandbox','READY',?,?,'x')").run(a, 'not a certificate', ago(3 * DAY));
  c.sale(a, b1, who1, ago(4 * DAY)); c.sale(a, b1, who1, ago(10 * HOUR)); c.sale(a, b1, who1, ago(10 * HOUR), 1); // before the link · with no invoice · practice
  W.evaluate(db, { nowMs: NOW });
  assert.deepEqual(open(db), [`EINV_BROKEN:${a} HIGH`, `EINV_MISSING:${a} HIGH`, `EINV_NONE:${a} HIGH`]);
  const words = W.openIssues(db).map((i) => i.title_en).sort();
  assert.deepEqual(words, [`1 e-invoice from till A at ${b1.branch_name} does not match the invoice before or was changed on the way`, `1 e-invoice signed by till A at ${b1.branch_name} never arrived`, `1 sale at till A of ${b1.branch_name} has no e-invoice`]);
});

test('tills and licences: a lost invoice is found again after the tills go back to a ZATCA environment they used before', () => {
  const c = setup(), { db, b1 } = c, a = c.till(b1, 'A', { seen: ago(HOUR) }), Z = require('../src/poszatca');
  const signed = (env) => db.prepare('UPDATE pos_invoices SET env=? WHERE id=?').run(env, c.invoice(a, b1, 'REPORTED', ago(DAY)));
  const lost = () => Z.missing(db).map((m) => [m.terminal_id, m.n]);
  signed('sandbox'); signed('simulation'); signed('sandbox'); // counters 1, 2 and 3
  assert.deepEqual(lost(), [], 'the one signed for the other environment is not a gap');
  c.skip(a); signed('sandbox'); // 4 never arrived, 5 did
  assert.deepEqual(lost(), [[a, 1]]);
  signed('simulation'); // 6: the tills moved on, and sandbox starts again after it
  assert.deepEqual(lost(), []);
  c.skip(a); c.skip(a); signed('sandbox');
  assert.deepEqual(lost(), [[a, 2]]);
});

test('tills and licences: the licence list warns at 30 days, is urgent at 7, and only the administrator changes it', () => {
  const { db } = setup();
  const admin = who(db, 'ADMIN'), cfo = who(db, 'CFO'), at = { nowMs: NOW };
  const day = (n) => new Date(NOW + 3 * HOUR + n * DAY).toISOString().slice(0, 10);
  assert.throws(() => W.saveLicence(db, cfo, null, { name: 'TEST delivery app link', ends_on: day(40) }, at), { status: 403 });
  assert.throws(() => W.saveLicence(db, admin, null, { name: '', ends_on: day(40) }, at), /Licence name is required/);
  assert.throws(() => W.saveLicence(db, admin, null, { name: 'TEST x', ends_on: '2026-02-30' }, at), /Choose the day the licence ends/);
  const far = W.saveLicence(db, admin, null, { name: 'TEST delivery app link', ends_on: day(40), notes: 'TEST orders stop arriving' }, at);
  assert.throws(() => W.saveLicence(db, admin, null, { name: 'test DELIVERY app link', ends_on: day(50) }, at), /already on the list/);
  assert.deepEqual(open(db), []);
  const soon = W.saveLicence(db, admin, null, { name: 'TEST text messages', ends_on: day(20) }, at);
  assert.deepEqual(open(db), [`LICENCE:${soon.id} WARN`]);
  assert.equal(notes(db, 'CFO').length, 1);
  assert.equal(notes(db, 'CFO')[0].body, `Licence “TEST text messages” ends in 20 days (${day(20).slice(8)}/${day(20).slice(5, 7)}/${day(20).slice(0, 4)})`);

  // a warning that becomes urgent is told again; nothing more after that
  W.saveLicence(db, admin, soon.id, { name: 'TEST text messages', ends_on: day(5) }, at);
  assert.deepEqual(open(db), [`LICENCE:${soon.id} HIGH`]);
  assert.equal(notes(db, 'CFO').length, 2);
  W.evaluate(db, at);
  assert.equal(notes(db, 'CFO').length, 2);
  const o = W.overview(db, admin, at);
  assert.deepEqual(o.licences.map((l) => [l.name, l.days_left]), [['TEST text messages', 5], ['TEST delivery app link', 40]]);
  assert.deepEqual([o.can.edit, o.counts.licences_soon, o.counts.urgent], [true, 1, 1]);

  // the last day, the day after, and off the list
  const ends = (n) => W.findings(db, { nowMs: NOW + n * DAY }).filter((f) => f.rule === 'LICENCE').map((f) => f.title_en.replace(/ \(.*/, ''));
  assert.deepEqual(ends(5), ['Licence “TEST text messages” ends today']);
  assert.deepEqual(ends(7), ['Licence “TEST text messages” ended 2 days ago']);
  assert.match(W.findings(db, { nowMs: NOW + 6 * DAY })[0].title_ar, /انتهى منذ يوم واحد/);
  assert.throws(() => W.removeLicence(db, cfo, soon.id, at), { status: 403 });
  W.removeLicence(db, admin, soon.id, at);
  assert.deepEqual(open(db), []);
  assert.throws(() => W.removeLicence(db, admin, soon.id, at), { status: 404 });
  assert.equal(db.prepare('SELECT count(*) n FROM sys_licences').get().n, 2);   // the row stays
  assert.deepEqual(db.prepare("SELECT action FROM audit_log WHERE entity='sys_licences' ORDER BY id").all().map((r) => r.action), ['LICENCE_ADD', 'LICENCE_ADD', 'LICENCE_EDIT', 'LICENCE_REMOVE']);
  assert.ok(far.id);
});

test('tills and licences: nothing is read from LazyWait for it', () => {
  const { db } = setup();
  for (const tool of ['list_terminals', 'get_einvoice_status', 'list_einvoice_failures']) assert.equal(LW.ALLOWED.includes(tool), false, tool);
  for (const t of ['lw_terminals', 'lw_einvoices', 'lw_einvoice_failures', 'lw_licences', 'lw_watch_issues']) assert.throws(() => db.prepare(`SELECT count(*) n FROM ${t}`).get(), t);
  const src = require('node:fs').readFileSync(require.resolve('../src/tillwatch'), 'utf8');
  assert.equal(/require\('\.\/lw/.test(src), false);
});

test('tills and licences: the pages answer the CFO and the administrator, and only the administrator changes the list', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  try {
    const base = `http://localhost:${server.address().port}/api/till-watch`;
    assert.equal((await fetch(base)).status, 401);
    const as = (role) => {
      const token = crypto.randomBytes(32).toString('hex'), u = db.prepare('SELECT id FROM users WHERE role=?').get(role);
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + HOUR).toISOString());
      return (method, path = '', body) => fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    };
    const cfo = as('CFO'), admin = as('ADMIN'), acc = as('ACCOUNTANT'), branch = as('BRANCH');
    assert.equal((await acc('GET')).status, 403);
    assert.equal((await branch('GET')).status, 403);
    const empty = await (await cfo('GET')).json();
    assert.deepEqual([empty.issues, empty.tills, empty.einvoices.rows, empty.einvoices.stuck, empty.licences, empty.can], [[], [], [], [], [], { edit: false }]);
    const day = new Date(Date.now() + 3 * HOUR + 10 * DAY).toISOString().slice(0, 10);
    assert.equal((await cfo('POST', '/licences', { name: 'TEST delivery app link', ends_on: day })).status, 403);
    const made = await admin('POST', '/licences', { name: 'TEST delivery app link', ends_on: day });
    assert.equal(made.status, 200);
    const { id } = await made.json();
    const seen = await (await cfo('GET')).json();
    assert.deepEqual(seen.licences.map((l) => [l.name, l.days_left]), [['TEST delivery app link', 10]]);
    assert.deepEqual(seen.issues.map((i) => [i.rule, i.severity]), [['LICENCE', 'WARN']]);
    assert.equal((await admin('PUT', `/licences/${id}`, { name: 'TEST delivery app link', ends_on: 'soon' })).status, 400);
    assert.equal((await cfo('DELETE', `/licences/${id}`)).status, 403);
    assert.equal((await admin('DELETE', `/licences/${id}`)).status, 200);
    assert.deepEqual((await (await admin('GET')).json()).issues, []);
    assert.equal((await admin('POST', '/read')).status, 404);   // there is nothing to read from outside
  } finally { server.close(); }
});
