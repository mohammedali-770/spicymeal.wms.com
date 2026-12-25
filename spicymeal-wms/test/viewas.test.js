'use strict';
// View as: the administrator opens the ERP as another login sees it, and can change nothing (src/viewas.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

async function start() {
  const { server, db } = createServer({ dbFile: ':memory:', timers: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'Content-Type': 'application/json' };
  const login = async (email) => (await (await fetch(base + '/api/app/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password: '1234' }) })).json()).token;
  const call = async (token, method, p, body) => {
    const r = await fetch(base + p, { method, headers: { ...json, Authorization: `Bearer ${token}` }, body: body || method !== 'GET' ? JSON.stringify(body || {}) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const user = (where, ...a) => db.prepare(`SELECT * FROM users WHERE ${where} LIMIT 1`).get(...a);
  const log = () => db.prepare("SELECT a.action, a.summary, u.role FROM audit_log a JOIN users u ON u.id=a.user_id WHERE a.action LIKE 'VIEW_AS%' ORDER BY a.id").all();
  return { server, db, login, call, user, log };
}

test('view as a branch: its screens under the administrator’s own sign-in, nothing can be changed, both ends in the change log', async () => {
  const { server, db, login, call, user, log } = await start();
  try {
    const t = await login('admin'), other = await login('admin'), branch = user("role='BRANCH' AND active=1"), admin = user("role='ADMIN'");
    assert.equal((await call(t, 'GET', '/api/admin/users')).status, 200);
    assert.equal((await call(t, 'POST', '/api/view-as', { user_id: branch.id })).status, 200);
    const me = (await call(t, 'GET', '/api/me')).body;
    assert.deepEqual([me.role, me.branch_id, me.id, me.must_change_password], ['BRANCH', branch.branch_id, admin.id, false]);
    assert.equal(me.viewing.name, branch.name);
    assert.equal(me.viewing.place, me.branch_name);

    // reads what the branch reads, and no longer what only the administrator reads
    const own = await login(branch.email);
    db.prepare('UPDATE users SET must_change_password=0').run();
    const seen = await call(t, 'GET', '/api/orders'), real = await call(own, 'GET', '/api/orders');
    assert.equal(seen.status, 200); assert.deepEqual(seen.body, real.body);
    assert.equal((await call(t, 'GET', '/api/admin/users')).status, 403);

    // nothing can be changed, not even a second view
    for (const [m, p, b] of [['POST', '/api/maint/jobs', { title: 'TEST' }], ['POST', '/api/view-as', { user_id: admin.id }], ['POST', '/api/me/password', { current: '1234', password: 'x' }], ['PUT', '/api/admin/settings', {}], ['POST', '/api/app/web-link', {}]]) {
      const r = await call(t, m, p, b);
      assert.equal(r.status, 403, `${m} ${p}`); assert.match(r.body.error, /nothing can be changed/);
    }
    // the administrator's other sign-in is not touched
    assert.equal((await call(other, 'GET', '/api/me')).body.role, 'ADMIN');

    assert.equal((await call(t, 'POST', '/api/view-as/stop')).status, 200);
    const back = (await call(t, 'GET', '/api/me')).body;
    assert.deepEqual([back.role, back.viewing], ['ADMIN', undefined]);
    assert.equal((await call(t, 'POST', '/api/view-as/stop')).status, 200, 'leaving twice is no error and writes nothing');
    assert.deepEqual(log().map((l) => [l.action, l.role]), [['VIEW_AS_STARTED', 'ADMIN'], ['VIEW_AS_ENDED', 'ADMIN']]);
    assert.match(log()[0].summary, new RegExp(branch.name));
  } finally { server.close(); }
});

test('view as: pay, personal files and email stay closed, and messages stay the administrator’s own', async () => {
  const { server, db, login, call, user } = await start();
  try {
    db.prepare("INSERT INTO users (name, email, password_hash, role) SELECT 'TEST HR', 'testhr', password_hash, 'HR_MANAGER' FROM users WHERE role='ADMIN' LIMIT 1").run();
    const t = await login('admin'), hr = user("email='testhr'"), cfo = user("role='CFO'"), admin = user("role='ADMIN'");
    assert.equal((await call(await login('testhr'), 'GET', '/api/hr/payroll')).status, 200, 'HR itself reads the payroll');
    for (const u of [hr, cfo]) {
      assert.equal((await call(t, 'POST', '/api/view-as', { user_id: u.id })).status, 200);
      for (const p of ['/api/hr/payroll', '/api/hr/eosb', '/api/hr/advances', '/api/hr/reports/payroll']) {
        const r = await call(t, 'GET', p);
        assert.equal(r.status, 403, p); assert.match(r.body.error, /stay closed/);
      }
      assert.equal((await call(t, 'GET', '/api/hr/people')).status, 200, 'the staff list as the administrator may read it');
      const m = await call(t, 'GET', '/api/mail/accounts');
      assert.equal(m.status, 403); assert.match(m.body.error, /Email is private/);
      await call(t, 'POST', '/api/view-as/stop');
    }
    // a notification of the CFO is not shown to the administrator while viewing
    db.prepare("INSERT INTO notifications (user_id, kind, title, created_at) VALUES (?, 'TEST', 'TEST only for the CFO', ?)").run(cfo.id, new Date().toISOString());
    await call(t, 'POST', '/api/view-as', { user_id: cfo.id });
    assert.doesNotMatch(JSON.stringify((await call(t, 'GET', '/api/notifications')).body), /only for the CFO/);
    assert.equal(admin.role, 'ADMIN');
  } finally { server.close(); }
});

test('view as: who may start it, whom it may show, and it ends when that login is switched off', async () => {
  const { server, db, login, call, user } = await start();
  try {
    const t = await login('admin'), wh = await login('warehouse'), branch = user("role='BRANCH' AND active=1"), admin = user("role='ADMIN'");
    assert.equal((await call(wh, 'POST', '/api/view-as', { user_id: branch.id })).status, 403);
    assert.equal((await call(t, 'POST', '/api/view-as', { user_id: admin.id })).status, 400);
    assert.equal((await call(t, 'POST', '/api/view-as', { user_id: 999999 })).status, 404);
    // a mark on somebody else's sign-in does nothing
    db.prepare("UPDATE sessions SET view_user_id=? WHERE user_id=(SELECT id FROM users WHERE email='warehouse')").run(admin.id);
    assert.equal((await call(wh, 'GET', '/api/me')).body.role, 'WAREHOUSE_MANAGER');
    await call(t, 'POST', '/api/view-as', { user_id: branch.id });
    db.prepare('UPDATE users SET active=0 WHERE id=?').run(branch.id);
    assert.equal((await call(t, 'GET', '/api/me')).body.role, 'ADMIN');
    assert.equal((await call(t, 'POST', '/api/view-as', { user_id: branch.id })).status, 400);
  } finally { server.close(); }
});

test('view as: what a screen writes while it opens is taken back; its change log lines stay, under the administrator', () => {
  const { openDb } = require('../src/db');
  const VA = require('../src/viewas'), S = require('../src/services');
  const { db } = openDb(':memory:');
  const admin = db.prepare("SELECT * FROM users WHERE role='ADMIN'").get(), cfo = db.prepare("SELECT * FROM users WHERE role='CFO'").get();
  const name = cfo.name;
  const out = VA.readOnly(db, admin, cfo, () => {
    db.prepare("UPDATE users SET name='TEST changed' WHERE id=?").run(cfo.id);
    S.audit(db, cfo, 'TEST_READ', 'user', cfo.id, 'TEST exported the books', { n: 1 });
    return db.prepare('SELECT name FROM users WHERE id=?').get(cfo.id).name;
  });
  assert.equal(out, 'TEST changed');
  assert.equal(db.prepare('SELECT name FROM users WHERE id=?').get(cfo.id).name, name);
  const l = db.prepare("SELECT * FROM audit_log WHERE action='TEST_READ'").all();
  assert.deepEqual([l.length, l[0].user_id, l[0].summary, l[0].details], [1, admin.id, `TEST exported the books · while viewing as ${name}`, '{"n":1}']);
  // a line another server's request commits meanwhile (even by the viewed person) is not this read's: it is not copied
  VA.readOnly(db, admin, cfo, () => db.prepare("INSERT INTO audit_log (at, user_id, action, entity, summary) VALUES ('2026-12-24T10:00:00.000Z', ?, 'TEST_OTHER', 'user', 'TEST from another server')").run(cfo.id));
  assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='TEST_OTHER'").get().n, 0);
  assert.throws(() => VA.readOnly(db, admin, cfo, () => { throw new S.AppError(404, 'TEST'); }), /TEST/);
});

test('view as: complaints, links, campaigns, come-back messages and ratings can be read, and nothing is written, sent or unmasked', async () => {
  const { server, db, login, call, user } = await start();
  try {
    const admin = user("role='ADMIN'"), branch = user("role='BRANCH' AND active=1"), at = new Date().toISOString(), day = at.slice(0, 10), phone = '0551239876';
    db.prepare("INSERT INTO users (name, email, password_hash, role, must_change_password) SELECT 'TEST Marketing', 'testmkt', password_hash, 'MARKETING', 0 FROM users WHERE id=?").run(admin.id);
    const mkt = user("email='testmkt'"), t = await login('admin'), own = await login('testmkt');
    const cid = Number(db.prepare("INSERT INTO ig_comments (comment_text, comment_day, channel, topic, branch_id, status, created_at) VALUES ('TEST cold meal',?,'GOOGLE','QUALITY',?,'OPEN',?)").run(day, branch.branch_id, at).lastInsertRowid);
    db.prepare('INSERT INTO complaint_cases (comment_id, customer_phone, created_at, updated_at) VALUES (?,?,?,?)').run(cid, phone, at, at);
    const link = await call(own, 'POST', '/api/marketing/links', { code: 'test-link', name: 'TEST link', target: 'https://example.test/menu' });
    assert.equal(link.status, 200, JSON.stringify(link.body));
    const lid = db.prepare("SELECT id FROM mkt_links WHERE code='test-link'").get().id;
    db.prepare("INSERT INTO crm_campaigns (id, code, version, name, rule_key, params, split, freeze_day, status, created_by, created_at) VALUES (900,'AUTO-rating',1,'x','rating','{}','{}',?,'auto',?,?)").run(day, admin.id, at);
    db.prepare("INSERT INTO crm_ratings (token, campaign_id, level, phone_hash, order_ref, lw_branch, order_day, lang, asked_day, stars, rated_at) VALUES ('t1',900,1,'aaaaaaaaaaaa','R1','TB9',?,'en',?,2,?)").run(day, day, at);
    const rid = db.prepare("SELECT id FROM crm_ratings WHERE token='t1'").get().id;

    const TABLES = ['ig_comments', 'complaint_cases', 'mkt_links', 'mkt_link_days', 'crm_ratings', 'crm_auto', 'crm_auto_picks', 'crm_campaigns', 'crm_messages', 'crm_levels', 'crm_level_sends', 'crm_sends', 'crm_released',
      'crm_phones', 'crm_shared', 'crm_access', 'notifications', 'app_meta', 'audit_log', 'users'];
    const kept = () => JSON.stringify(TABLES.map((x) => db.prepare(`SELECT * FROM ${x}`).all().map((r) => JSON.stringify(r)).sort()));
    const MKT = ['/api/instagram/comments?complaints=1', '/api/instagram/comments?complaints=1&status=FOLLOW', '/api/complaints/owners', '/api/complaints/report', '/api/marketing/links', `/api/marketing/links/${lid}/days`,
      `/api/marketing/links/${lid}/qr`, '/api/crm/overview', '/api/crm/campaigns', '/api/crm/campaigns/900', '/api/ratings'];
    for (const [who, paths] of [[mkt, MKT], [user("role='CFO'"), ['/api/crm/overview', '/api/crm/campaigns', '/api/crm/campaigns/900', '/api/si/menu-profit']], [branch, ['/api/complaints']]]) {
      assert.equal((await call(t, 'POST', '/api/view-as', { user_id: who.id })).status, 200);
      const before = kept();
      for (const p of paths) {
        const r = await call(t, 'GET', p);
        assert.equal(r.status, 200, `${who.role} ${p} ${JSON.stringify(r.body)}`);
        assert.ok(!JSON.stringify(r.body).includes('551239876'), `${who.role} ${p} shows a full number`);
      }
      assert.equal(kept(), before, `a read as ${who.role} wrote something`);
      for (const [m, p] of [['PUT', `/api/complaints/${cid}`], ['POST', `/api/complaints/${cid}/answer`], ['POST', '/api/marketing/links'], ['PUT', `/api/marketing/links/${lid}`], ['POST', '/api/crm/reveal'], ['POST', '/api/crm/campaigns/900/levels/1/file'],
        ['POST', '/api/crm/campaigns/900/levels/1/send'], ['POST', '/api/crm/campaigns/900/test'], ['PUT', '/api/crm/sending'], ['PUT', '/api/crm/come-back/second'], ['POST', '/api/crm/come-back/second/test'], ['POST', '/api/crm/come-back/second/switch'],
        ['PUT', '/api/ratings/message'], ['POST', '/api/ratings/test'], ['POST', '/api/ratings/switch'], ['POST', `/api/ratings/${rid}/number`]]) {
        const r = await call(t, m, p, {});
        assert.equal(r.status, 403, `${who.role} ${m} ${p}`); assert.match(r.body.error, /nothing can be changed/);
      }
      assert.equal(kept(), before, `a refused change as ${who.role} wrote something`);
      await call(t, 'POST', '/api/view-as/stop');
    }
    // marketing's own sign-in still reads the number it typed; the view shows it masked
    const seen = async (token) => (await call(token, 'GET', '/api/instagram/comments?complaints=1')).body.comments.find((c) => c.id === cid).follow.customer_phone;
    assert.equal(await seen(own), phone);
    await call(t, 'POST', '/api/view-as', { user_id: mkt.id });
    assert.equal(await seen(t), '+966 5•• ••• 876');
  } finally { server.close(); }
});
