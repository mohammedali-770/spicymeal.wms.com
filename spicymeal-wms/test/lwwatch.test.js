'use strict';
// Tills & Licences (lwwatch.js), against a made-up LazyWait (all data marked TEST): the daily reading, the things to look at,
// who is told and when, the licence list, and who may open and change what.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const LW = require('../src/lwsource');
const W = require('../src/lwwatch');
const { createServer } = require('../src/server');

const NOW = Date.parse('2026-12-24T05:00:00Z');   // 08:00 in Riyadh
const DAY = 864e5;
const NO_WAIT = async () => {};
const zero = { signed: 0, submitted: 0, reported: 0, cleared: 0, cleared_with_warnings: 0, rejected: 0, failed: 0, b2b: 0, total: 0 };

// LazyWait's answers in the shapes seen on 24 Dec 2026
function fake(over = {}) {
  const calls = [];
  const st = {
    branches: [{ branch_id: 'TEST-B1', name_en: 'TEST Jesh', name_ar: 'تجربة الجش', is_active: true }, { branch_id: 'TEST-B2', name_en: 'TEST Nasserah', is_active: true },
      { branch_id: 'TEST-SPARE', name_en: '###', is_active: true }, { branch_id: 'TEST-SHUT', name_en: 'TEST Shut', is_active: false }],
    terminals: [
      { terminal_id: 'T-1A', branch_id: 'TEST-B1', name: 'iPad', letter: 'A', is_main: true, type: 'POS', platform: 'ios', app_version: '26.12.23', last_login: '2026-12-23T20:00:00.000+00:00', archived_at: null },
      { terminal_id: 'T-1B', branch_id: 'TEST-B1', name: 'iPad', letter: 'B', is_main: false, type: 'POS', platform: 'ios', app_version: '26.9.3', last_login: '2026-12-19T10:00:00.000+00:00', archived_at: null },
      { terminal_id: 'T-1K', branch_id: 'TEST-B1', name: 'TV-KDS', letter: 'C', is_main: false, type: 'KDS', platform: 'android', app_version: '26.3.2.1', last_login: null, archived_at: null },
      { terminal_id: 'T-2A', branch_id: 'TEST-B2', name: 'iPad', letter: 'A', is_main: true, type: 'POS', platform: 'ios', app_version: '26.10.1', last_login: '2026-12-21T10:00:00.000+00:00', archived_at: null },
      { terminal_id: 'T-SP', branch_id: 'TEST-SPARE', name: 'iPad', letter: 'A', is_main: true, type: 'POS', platform: 'ios', app_version: '26.09.1', last_login: null, archived_at: null },
      { terminal_id: 'T-SH', branch_id: 'TEST-SHUT', name: 'iPad', letter: 'A', is_main: true, type: 'POS', platform: 'ios', app_version: '26.12.23', last_login: '2026-12-23T20:00:00.000+00:00', archived_at: null },
      { terminal_id: 'T-OLD', branch_id: 'TEST-B1', name: 'iPad', letter: 'D', is_main: false, type: 'POS', platform: 'ios', app_version: '26.1.1', last_login: '2026-12-01T10:00:00.000+00:00', archived_at: '2026-12-02T00:00:00.000+00:00' }],
    einvoices: [{ branch_id: 'TEST-B1', ...zero, signed: 50, reported: 47, rejected: 2, failed: 1, total: 50 }, { branch_id: 'TEST-B2', ...zero }, { branch_id: 'TEST-SPARE', ...zero }],
    failures: [{ branch_id: 'TEST-B1', invoice_number: 'TEST-A-101', type: 'simplified', status: 'rejected', retries: 3, date: '2026-12-22' },
      { branch_id: 'TEST-B1', invoice_number: 'TEST-A-102', type: 'simplified', status: 'failed', retries: 1, date: '2026-12-22' }],
    truncated: false, fail: null, ...over,
  };
  const source = LW.readOnly({ async call(tool, a) {
    calls.push(a.branch_id ? `${tool}|${a.branch_id}` : tool);
    if (st.fail === tool || st.fail === 'all') throw Object.assign(new Error('TEST down'), { code: 'LW_HTTP' });
    if (tool === 'list_branches') return { branches: st.branches };
    if (tool === 'list_terminals') return a.branch_id ? { terminals: st.terminals.filter((t) => t.branch_id === a.branch_id), truncated: false } : { terminals: st.truncated ? st.terminals.slice(0, 1) : st.terminals, truncated: st.truncated };
    if (tool === 'get_einvoice_status') { st.asked = [a.from, a.to]; return { zatca_by_branch: st.einvoices, other_providers: {} }; }
    if (tool === 'list_einvoice_failures') return { failures: st.failures, next_cursor: null };
    throw new Error(`unexpected ${tool}`);
  } });
  return { source, calls, st };
}
const read = (db, f, at = NOW, opts = {}) => W.read(db, f.source, { nowMs: at, sleep: NO_WAIT, ...opts });
const open = (db) => db.prepare('SELECT issue_key, severity FROM lw_watch_issues WHERE resolved_at IS NULL ORDER BY issue_key').all().map((r) => `${r.issue_key} ${r.severity}`);
const who = (db, role) => db.prepare('SELECT * FROM users WHERE role=?').get(role);
const notes = (db, role) => db.prepare('SELECT title, body, link FROM notifications WHERE user_id=? ORDER BY id').all(who(db, role).id);

test('tills and licences: one reading keeps the tills and e-invoices and says what to look at', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  db.prepare("INSERT INTO lw_branches (lw_id, name_en, ignored, seen_at) VALUES ('TEST-SPARE', '###', 1, ?)").run(new Date(NOW).toISOString());   // marked as not ours under Till Sales
  const r = await read(db, f);
  assert.deepEqual(f.calls, ['list_branches', 'list_terminals', 'get_einvoice_status', 'list_einvoice_failures']);
  assert.ok(f.calls.every((t) => LW.ALLOWED.includes(t)));
  assert.deepEqual(f.st.asked, ['2026-12-17', '2026-12-23']);   // the seven days before today
  // a closed branch's till and an archived till are not kept
  assert.deepEqual(db.prepare('SELECT terminal_id FROM lw_terminals WHERE gone=0 ORDER BY terminal_id').all().map((t) => t.terminal_id), ['T-1A', 'T-1B', 'T-1K', 'T-2A', 'T-SP']);
  assert.equal(db.prepare("SELECT last_login FROM lw_terminals WHERE terminal_id='T-1A'").get().last_login, '2026-12-23T20:00:00.000Z');
  assert.deepEqual(open(db), ['BRANCH_DARK:TEST-B2 HIGH', 'EINV_BRANCH_NONE:TEST-B2 WARN', 'EINV_FAILED:TEST-B1 HIGH', 'TILL_QUIET:T-1B WARN']);
  assert.deepEqual(r, { opened: 4, closed: 0, open: 4, told: 4 });
  const line = (k) => db.prepare('SELECT title_en, title_ar FROM lw_watch_issues WHERE issue_key=?').get(k);
  assert.equal(line('TILL_QUIET:T-1B').title_en, 'Till B at TEST Jesh has not been signed in to for 4 days');
  assert.match(line('TILL_QUIET:T-1B').title_ar, /تجربة الجش.*4 أيام/);
  assert.equal(line('BRANCH_DARK:TEST-B2').title_en, 'No till at TEST Nasserah has been signed in to for 2 days');
  assert.match(line('BRANCH_DARK:TEST-B2').title_ar, /يومين/);
  assert.equal(line('EINV_FAILED:TEST-B1').title_en, '3 e-invoices from TEST Jesh were rejected or failed between 17/12/2026 and 23/12/2026');
  assert.equal(db.prepare('SELECT count(*) n FROM lw_einvoice_failures').get().n, 2);
  // the administrator and the CFO are told once, nobody else
  for (const role of ['ADMIN', 'CFO']) assert.deepEqual(notes(db, role).map((n) => [n.title, n.link]), [['Tills & Licences: 4 new things to look at', '#/lw-watch']]);
  assert.equal(notes(db, 'ACCOUNTANT').length, 0);
  assert.equal(W.evaluate(db, { nowMs: NOW + 3600e3 }).told, 0);
  assert.equal(notes(db, 'ADMIN').length, 1);
});

test('tills and licences: an issue closes by itself when it is no longer true', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  await read(db, f);
  f.st.terminals.find((t) => t.terminal_id === 'T-2A').last_login = '2026-12-24T13:00:00.000+00:00';
  f.st.terminals.find((t) => t.terminal_id === 'T-1B').last_login = '2026-12-24T14:00:00.000+00:00';
  f.st.einvoices = [{ branch_id: 'TEST-B1', ...zero, signed: 60, reported: 60, total: 60 }, { branch_id: 'TEST-B2', ...zero, signed: 9, reported: 9, total: 9 }];
  const r = await read(db, f, NOW + DAY);
  assert.deepEqual([r.opened, r.closed, r.open, r.told], [0, 4, 0, 0]);
  assert.equal(f.calls.filter((c) => c === 'list_einvoice_failures').length, 1);   // not asked for when nothing was rejected
  assert.equal(db.prepare('SELECT count(*) n FROM lw_einvoice_failures').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM lw_watch_issues WHERE resolved_at IS NOT NULL').get().n, 4);   // kept as history
});

test('tills and licences: a branch that sold after the last sign-in is not called dark', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  await read(db, f);
  assert.ok(open(db).includes('BRANCH_DARK:TEST-B2 HIGH'));
  db.prepare("INSERT INTO lw_days (lw_branch, business_date, net_h, vat_h, gross_h, order_count, updated_at) VALUES ('TEST-B2', '2026-12-23', 100, 15, 115, 3, ?)").run(new Date(NOW).toISOString());
  W.evaluate(db, { nowMs: NOW });
  assert.ok(!open(db).includes('BRANCH_DARK:TEST-B2 HIGH'));
  // a till that was last signed in to more than 30 days ago is a spare, not something to look at
  f.st.terminals.find((t) => t.terminal_id === 'T-1B').last_login = '2026-11-01T10:00:00.000+00:00';
  await read(db, f, NOW + 1000);
  assert.ok(!open(db).some((k) => k.startsWith('TILL_QUIET')));
});

test('tills and licences: no e-invoices at all is flagged until the administrator says another system reports them', async () => {
  const { db } = openDb(':memory:');
  const f = fake({ einvoices: [{ branch_id: 'TEST-B1', ...zero }, { branch_id: 'TEST-B2', ...zero }] });
  await read(db, f);
  assert.ok(open(db).includes('EINV_NONE:all WARN'));
  assert.ok(!open(db).some((k) => k.startsWith('EINV_BRANCH_NONE')));
  assert.equal(f.calls.includes('list_einvoice_failures'), false);
  assert.throws(() => W.saveSettings(db, who(db, 'CFO'), { einvoice_elsewhere: true }), { status: 403 });
  assert.throws(() => W.saveSettings(db, who(db, 'ADMIN'), { einvoice_elsewhere: 'yes' }), { status: 400 });
  W.saveSettings(db, who(db, 'ADMIN'), { einvoice_elsewhere: true }, { nowMs: NOW });
  assert.ok(!open(db).includes('EINV_NONE:all WARN'));
  assert.equal(W.overview(db, who(db, 'CFO'), { nowMs: NOW }).einvoices.elsewhere, true);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='LW_WATCH_SETTING'").get().n, 1);
  W.saveSettings(db, who(db, 'ADMIN'), { einvoice_elsewhere: false }, { nowMs: NOW });
  assert.ok(open(db).includes('EINV_NONE:all WARN'));
});

test('tills and licences: a licence is warned about 30 days before it ends, and again when it becomes urgent', () => {
  const { db } = openDb(':memory:');
  const admin = who(db, 'ADMIN'), at = { nowMs: NOW };
  assert.throws(() => W.saveLicence(db, who(db, 'CFO'), null, { name: 'TEST AI assistants', ends_on: '2027-01-04' }), { status: 403 });
  assert.throws(() => W.saveLicence(db, admin, null, { name: '', ends_on: '2027-01-04' }, at), { status: 400 });
  assert.throws(() => W.saveLicence(db, admin, null, { name: 'TEST x', ends_on: '2027-02-30' }, at), { status: 400 });
  const far = W.saveLicence(db, admin, null, { name: 'TEST Yearly', ends_on: '2027-06-30', notes: 'TEST note' }, at);
  assert.deepEqual(open(db), []);
  const ai = W.saveLicence(db, admin, null, { name: 'TEST AI assistants', ends_on: '2027-01-04' }, at);
  assert.throws(() => W.saveLicence(db, admin, null, { name: 'test ai assistants', ends_on: '2027-01-05' }, at), { status: 400 });   // the same name twice
  assert.deepEqual(open(db), [`LICENCE:${ai.id} WARN`]);
  const row = () => db.prepare('SELECT title_en, title_ar FROM lw_watch_issues WHERE issue_key=? AND resolved_at IS NULL').get(`LICENCE:${ai.id}`);
  assert.equal(row().title_en, 'Licence “TEST AI assistants” ends in 11 days (04/01/2027)');
  assert.match(row().title_ar, /ينتهي خلال 11 يومًا/);
  for (const role of ['ADMIN', 'CFO']) assert.deepEqual(notes(db, role).map((n) => n.title), ['Tills & Licences: 1 new thing to look at']);
  assert.equal(notes(db, 'CFO')[0].body, 'Licence “TEST AI assistants” ends in 11 days (04/01/2027)');
  // it needs no LazyWait: the hourly check counts the days down, and tells again when 7 days are left
  assert.equal(W.evaluate(db, { nowMs: NOW + 3 * DAY, connected: false }).told, 0);
  assert.equal(W.evaluate(db, { nowMs: NOW + 5 * DAY, connected: false }).told, 1);
  assert.deepEqual(open(db), [`LICENCE:${ai.id} HIGH`]);
  assert.equal(row().title_en, 'Licence “TEST AI assistants” ends in 6 days (04/01/2027)');
  W.evaluate(db, { nowMs: NOW + 11 * DAY });
  assert.equal(row().title_en, 'Licence “TEST AI assistants” ends today (04/01/2027)');
  W.evaluate(db, { nowMs: NOW + 12 * DAY });
  assert.equal(row().title_en, 'Licence “TEST AI assistants” ended 1 day ago (04/01/2027)');
  // renewed: the date moves and the issue closes
  W.saveLicence(db, admin, ai.id, { name: 'TEST AI assistants', ends_on: '2028-01-04' }, { nowMs: NOW + 12 * DAY });
  assert.deepEqual(open(db), []);
  const o = W.overview(db, who(db, 'CFO'), { nowMs: NOW });
  assert.deepEqual(o.licences.map((l) => [l.name, l.days_left]), [['TEST Yearly', 188], ['TEST AI assistants', 376]]);
  assert.deepEqual([o.can.edit, W.overview(db, admin, { nowMs: NOW }).can.edit], [false, true]);
  // taken off the list: the row stays, the screen no longer shows it
  assert.throws(() => W.removeLicence(db, who(db, 'CFO'), far.id), { status: 403 });
  W.removeLicence(db, admin, far.id, at);
  assert.throws(() => W.removeLicence(db, admin, far.id, at), { status: 404 });
  assert.equal(W.overview(db, admin, { nowMs: NOW }).licences.length, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM lw_licences').get().n, 2);
  assert.deepEqual(db.prepare("SELECT action FROM audit_log WHERE action LIKE 'LW_LICENCE%' ORDER BY id").all().map((a) => a.action), ['LW_LICENCE_ADD', 'LW_LICENCE_ADD', 'LW_LICENCE_EDIT', 'LW_LICENCE_REMOVE']);
});

test('tills and licences: when LazyWait stops answering, that is said, and the old findings are left as they are', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  await read(db, f);
  const before = open(db);
  f.st.fail = 'all';
  await assert.rejects(read(db, f, NOW + DAY), { code: 'LW_HTTP' });
  assert.equal(W.overview(db, who(db, 'ADMIN'), { nowMs: NOW + DAY, connected: true }).error.message, 'TEST down');
  assert.deepEqual(open(db), before);                                  // one bad day changes nothing
  W.evaluate(db, { nowMs: NOW + 3 * DAY, connected: true });
  assert.deepEqual(open(db), [...before, 'READ_STALE:all HIGH'].sort());   // the tills' issues are not closed on old data
  assert.match(db.prepare("SELECT title_en FROM lw_watch_issues WHERE rule='READ_STALE'").get().title_en, /^LazyWait has not answered since 24\/12\/2026/);
  // disconnected on purpose: not an alarm
  W.evaluate(db, { nowMs: NOW + 3 * DAY, connected: false });
  assert.deepEqual(open(db), before);
  // it answers again
  f.st.fail = null;
  await read(db, f, NOW + 4 * DAY);
  assert.equal(W.overview(db, who(db, 'ADMIN'), { nowMs: NOW + 4 * DAY }).error, null);
  assert.ok(!open(db).includes('READ_STALE:all HIGH'));
  // the button on the screen: a plain message, never LazyWait's own
  f.st.fail = 'list_terminals';
  await assert.rejects(W.readNow(db, who(db, 'CFO'), f.source, { nowMs: NOW, sleep: NO_WAIT }), { status: 502, message: 'LazyWait could not be read just now. Try again in a few minutes.' });
  await assert.rejects(W.readNow(db, who(db, 'CFO'), null), { status: 400 });
  await assert.rejects(W.readNow(db, who(db, 'ACCOUNTANT'), f.source), { status: 403 });
});

test('tills and licences: the reading runs once a day after 06:00 Riyadh, and half an hour after a failure', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  assert.equal(W.due(db, Date.parse('2026-12-24T02:59:00Z')), false);   // 05:59 Riyadh
  assert.equal(W.due(db, NOW), true);
  f.st.fail = 'all';
  await assert.rejects(read(db, f));
  assert.equal(W.due(db, NOW + 10 * 60e3), false);
  assert.equal(W.due(db, NOW + 31 * 60e3), true);
  f.st.fail = null;
  await read(db, f, NOW + 31 * 60e3);
  assert.equal(W.due(db, NOW + 5 * 3600e3), false);
  assert.equal(W.due(db, NOW + DAY), true);
  assert.equal(await W.read(db, null), null);
});

test('tills and licences: more tills than one answer holds are read branch by branch', async () => {
  const { db } = openDb(':memory:');
  const f = fake({ truncated: true });
  await read(db, f);
  assert.deepEqual(f.calls.filter((c) => c.startsWith('list_terminals')), ['list_terminals', 'list_terminals|TEST-B1', 'list_terminals|TEST-B2', 'list_terminals|TEST-SPARE']);
  assert.equal(db.prepare('SELECT count(*) n FROM lw_terminals WHERE gone=0').get().n, 5);
  // a till LazyWait no longer lists is marked gone, not deleted
  f.st.truncated = false;
  f.st.terminals = f.st.terminals.filter((t) => t.terminal_id !== 'T-1K');
  await read(db, f, NOW + 1000);
  assert.equal(db.prepare("SELECT gone FROM lw_terminals WHERE terminal_id='T-1K'").get().gone, 1);
});

test('tills and licences: the screen shows each till once, with its state, and hides branches that are not ours', async () => {
  const { db } = openDb(':memory:');
  const f = fake();
  await read(db, f);
  db.prepare("UPDATE lw_branches SET ignored=1 WHERE lw_id='TEST-SPARE'").run();
  const o = W.overview(db, who(db, 'CFO'), { nowMs: NOW, connected: true });
  assert.deepEqual(o.branches.map((b) => [b.name_en, b.name_ar, b.tills.map((t) => `${t.letter}:${t.state}${t.old_app ? ':old' : ''}`).join(' ')]),
    [['TEST Jesh', 'تجربة الجش', 'A:in_use B:quiet:old C:other'], ['TEST Nasserah', 'TEST Nasserah', 'A:in_use:old']]);
  assert.deepEqual(o.counts, { issues: 4, urgent: 2, tills_in_use: 2, tills_quiet: 1, einvoices_bad: 3, licences_soon: 0 });
  assert.deepEqual([o.einvoices.from, o.einvoices.to, o.einvoices.rows.length, o.einvoices.failures.length], ['2026-12-17', '2026-12-23', 2, 2]);
  assert.deepEqual(o.einvoices.failures[0], { lw_branch: 'TEST-B1', invoice_no: 'TEST-A-101', kind: 'simplified', status: 'rejected', retries: 3, day: '2026-12-22', name_en: 'TEST Jesh', name_ar: 'تجربة الجش' });
  assert.equal(o.issues[0].severity, 'HIGH');
  assert.deepEqual([o.connected, o.can.read, o.read_at], [true, true, new Date(NOW).toISOString()]);
  assert.throws(() => W.overview(db, who(db, 'ACCOUNTANT')), { status: 403 });
  assert.deepEqual([W.internal.versionMonth('26.12.23'), W.internal.versionMonth('26.9.3'), W.internal.versionMonth('1'), W.internal.versionMonth(null)], [324, 321, null, null]);
});

test('tills and licences: the pages answer the CFO and the administrator, and only the administrator changes the list', async () => {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  try {
    const base = `http://localhost:${server.address().port}/api/lw-watch`;
    assert.equal((await fetch(base)).status, 401);
    const as = (role) => {
      const token = require('node:crypto').randomBytes(32).toString('hex'), u = db.prepare('SELECT id FROM users WHERE role=?').get(role);
      db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').run(u.id);
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)').run(require('node:crypto').createHash('sha256').update(token).digest('hex'), u.id, new Date(Date.now() + 3600e3).toISOString());
      return (method, path = '', body) => fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    };
    const cfo = as('CFO'), admin = as('ADMIN'), acc = as('ACCOUNTANT'), branch = as('BRANCH');
    assert.equal((await acc('GET')).status, 403);
    assert.equal((await branch('GET')).status, 403);
    const empty = await (await cfo('GET')).json();
    assert.deepEqual([empty.connected, empty.read_at, empty.issues, empty.branches, empty.licences, empty.can], [false, null, [], [], [], { edit: false, read: false }]);
    assert.equal((await cfo('POST', '/read')).status, 400);   // LazyWait is not connected in this test
    const day = new Date(Date.now() + 3 * 3600e3 + 10 * DAY).toISOString().slice(0, 10);
    assert.equal((await cfo('POST', '/licences', { name: 'TEST Deliverect', ends_on: day })).status, 403);
    assert.equal((await cfo('PUT', '/settings', { einvoice_elsewhere: true })).status, 403);
    const made = await admin('POST', '/licences', { name: 'TEST Deliverect', ends_on: day });
    assert.equal(made.status, 200);
    const { id } = await made.json();
    const seen = await (await cfo('GET')).json();
    assert.deepEqual(seen.licences.map((l) => [l.name, l.days_left]), [['TEST Deliverect', 10]]);
    assert.deepEqual(seen.issues.map((i) => [i.rule, i.severity]), [['LICENCE', 'WARN']]);
    assert.equal((await admin('PUT', `/licences/${id}`, { name: 'TEST Deliverect', ends_on: 'soon' })).status, 400);
    assert.equal((await cfo('DELETE', `/licences/${id}`)).status, 403);
    assert.equal((await admin('DELETE', `/licences/${id}`)).status, 200);
    assert.deepEqual((await (await admin('GET')).json()).issues, []);
    assert.equal((await admin('PUT', '/settings', { einvoice_elsewhere: true })).status, 200);
  } finally { server.close(); }
});
