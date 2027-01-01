'use strict';
// Changing the number in an address must never open or change another branch's, person's, driver's or store's record.
// Every address with an id that a role below head office can reach is either tried here with somebody else's record, or
// listed with the reason why it has no owner to protect. A new address that is in neither list fails the last test.
// All data is made up and marked TEST.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, internal } = require('../src/server');
const S = require('../src/services');
const ST = require('../src/staff');
const H = require('../src/hr');
const { hashPassword } = require('../src/crypto');

const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]).toString('base64')}`;
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]).toString('base64');
// the columns of a table, read from an empty SQLite copy, so the test also runs on Postgres
const mem = (() => { const was = process.env.TEST_DATABASE_URL; delete process.env.TEST_DATABASE_URL; try { return require('../src/db').openDb(':memory:').db; } finally { if (was) process.env.TEST_DATABASE_URL = was; } })();
const { db } = createServer({ dbFile: ':memory:', timers: false });
if (!db.isPostgres) db.uploadsDir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'other-'));
const find = (method, path) => { for (const r of internal.routes) { if (r.method !== method) continue; const m = r.re.exec(path); if (m) return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]])) }; } };
const tried = new Set();
// the answer of one address for one login: { status, body }
async function call(user, method, url, body = {}) {
  const [path, q] = url.split('?'), { r, params } = find(method, path) || assert.fail(`no route ${method} ${path}`);
  if (r.roles?.length && !r.roles.includes(user.role)) return { status: 403, body: null, role: true };
  try { return { status: 200, body: await r.handler({ db, user, params, body, query: Object.fromEntries(new URLSearchParams(q)), req: { headers: {}, socket: {} }, res: { setHeader() {}, writeHead() {}, end() {} } }), r }; } catch (e) { if (!e.status || e.status >= 500) throw e; return { status: e.status, body: e.message, r }; }
}
const login = (sql, ...a) => db.prepare(`SELECT u.*, w.code AS warehouse_code FROM users u LEFT JOIN warehouses w ON w.id=u.warehouse_id WHERE ${sql}`).get(...a);
const mk = (role, email, extra = {}) => { const c = { name: `TEST ${email}`, email, password_hash: hashPassword('x'), role, ...extra }; db.prepare(`INSERT INTO users (${Object.keys(c).join(',')}) VALUES (${Object.keys(c).map(() => '?').join(',')})`).run(...Object.values(c)); return login('u.email=?', email); };
const ok = async (...a) => { const x = await call(...a); assert.equal(x.status, 200, `${a[1]} ${a[2]}: ${JSON.stringify(x.body)?.slice(0, 200)}`); return x.body; };

const ins = (table, o) => Number(db.prepare(`INSERT INTO ${table} (${Object.keys(o).join(',')}) VALUES (${Object.keys(o).map(() => '?').join(',')})`).run(...Object.values(o)).lastInsertRowid);
const need = (table) => mem.prepare(`PRAGMA table_info(${table})`).all().filter((c) => c.notnull && c.dflt_value == null && !c.pk).map((c) => c.name); // the columns that must be filled
const D = S.today();
const branches = db.prepare("SELECT * FROM users WHERE role='BRANCH' AND branch_id IS NOT NULL ORDER BY id").all();
const [a, b] = branches, admin = login("u.email='admin'"), wh = login("u.email='warehouse'"), fac = login("u.email='factory'"), hr = mk('HR_MANAGER', 'test.hr');
const items = db.prepare('SELECT id, warehouse_id FROM items WHERE active=1 ORDER BY id').all(), W = items.find((i) => i.warehouse_id === wh.warehouse_id).id, F = items.find((i) => i.warehouse_id === fac.warehouse_id).id;
const refuse = async (user, method, url, body, name) => {
  const x = await call(user, method, url, body);
  assert.ok(x.status === 404 || x.status === 403, `${name || user.email} got ${x.status} from ${method} ${url}: ${JSON.stringify(x.body)?.slice(0, 200)}`);
  tried.add(`${method} ${(x.r || find(method, url.split('?')[0]).r).pattern}`);
};
const person = (no, branch, extra = {}) => ST.createStaff(db, admin, { staff_no: no, name: `TEST ${no}`, job_title: 'Cashier', department: 'Restaurants', branch_id: branch, ...extra }).id;
const own = (sid) => login('u.id=?', H.linkLogin(db, hr, sid, {}).user_id);

test('branches: orders, counts, waste, photos, transfers, requests, checklists and complaints of another branch', async () => {
  S.confirmStockCount(db, wh, { date: D, reason: 'TEST', lines: [{ item_id: W, physical_quantity: 100 }] });
  const o = S.saveBranchOrder(db, a, { date: D, submit: true, lines: [{ item_id: W, quantity: 5 }] });
  assert.equal((await ok(a, 'GET', `/api/orders/${o.id}`)).id, o.id, 'its own branch opens it');
  await refuse(b, 'GET', `/api/orders/${o.id}`);
  await refuse(fac, 'GET', `/api/orders/${o.id}`, {}, 'the factory');
  assert.ok((await ok(a, 'GET', `/api/history/order/${o.id}`)).lines.some((l) => l.action === 'ORDER_SENT'), 'its own branch reads the history');
  await refuse(b, 'GET', `/api/history/order/${o.id}`);
  await refuse(fac, 'GET', `/api/history/order/${o.id}`, {}, 'the factory');
  await refuse(b, 'POST', `/api/branch/orders/${o.id}/receive`, { lines: [{ item_id: W, received_quantity: 5 }] });
  await refuse(b, 'POST', `/api/branch/orders/${o.id}/cancel-late`);
  await refuse(fac, 'POST', `/api/orders/${o.id}/accept`, { lines: [{ item_id: W, accepted_quantity: 5 }] });
  await refuse(fac, 'POST', `/api/orders/${o.id}/reject`, { reason: 'TEST' });
  await refuse(fac, 'POST', `/api/orders/${o.id}/assign`, { driver_id: db.prepare('SELECT id FROM drivers LIMIT 1').get().id });
  // a supplier invoice photographed at branch a (src/branchinvoices.js)
  const bsup = ins('suppliers', { supplier_name: 'TEST Branch supplier', active: 1 });
  const binv = require('../src/branchinvoices').addInvoice(db, a, { supplier_id: bsup, date: D, total: '10', photo: JPEG }).id;
  assert.equal((await ok(a, 'GET', `/api/branch-invoices/${binv}`)).id, binv, 'its own branch opens its invoice');
  await refuse(b, 'GET', `/api/branch-invoices/${binv}`);
  await refuse(b, 'GET', `/api/branch-invoices/${binv}/photo`);
  await refuse(b, 'POST', `/api/branch-invoices/${binv}/cancel`, { reason: 'TEST' });

  await ok(a, 'POST', '/api/branch-stock/counts', { date: D, lines: [{ item_id: W, quantity: 9 }] });
  const count = db.prepare('SELECT id FROM branch_counts ORDER BY id DESC LIMIT 1').get().id;
  await ok(a, 'GET', `/api/branch-stock/counts/${count}`);
  await refuse(b, 'GET', `/api/branch-stock/counts/${count}`);
  const w = await ok(a, 'POST', '/api/branch-stock/waste', { date: D, item_id: W, quantity: 1, reason: 'EXPIRED', note: 'TEST' });
  await refuse(b, 'POST', `/api/branch-stock/waste/${w.id}/cancel`, { reason: 'TEST' });
  const p = await ok(a, 'POST', '/api/photos', { kind: 'WASTE', ref_id: w.id, data: PNG });
  await ok(a, 'GET', `/api/photos/${p.id}`);
  await refuse(b, 'GET', `/api/photos/${p.id}`);
  const c = branches[2];
  require('../src/branchstock').internal.sendTransfer(db, a, { from: a.branch_id, to: c.branch_id, note: 'TEST', lines: new Map([[W, 1]]) });
  const t = db.prepare('SELECT id FROM branch_transfers ORDER BY id DESC LIMIT 1').get().id;
  for (const action of ['receive', 'refuse', 'cancel', 'settle']) await refuse(b, 'POST', `/api/branch-stock/transfers/${t}`, { action });
  const rq = require('../src/stockrequests').askForStock(db, a, { note: 'TEST', lines: [{ item_id: W, quantity: 1 }] });
  const rid = rq.id ?? db.prepare('SELECT id FROM stock_requests ORDER BY id DESC LIMIT 1').get().id;
  for (const action of ['cancel', 'send', 'approve']) await refuse(b, 'POST', `/api/branch-stock/requests/${rid}`, { action });

  const CK = require('../src/checklists');
  const tid = CK.saveTemplate(db, admin, null, { name: 'TEST list', kind: 'OPENING', all_branches: false, branch_ids: [a.branch_id], items: [{ text_en: 'TEST floor', needs_photo: true }] }).id;
  db.prepare("UPDATE chk_templates SET starts_on='2026-01-01' WHERE id=?").run(tid); db.prepare("UPDATE chk_template_periods SET from_day='2026-01-01' WHERE template_id=?").run(tid);
  const list = await ok(a, 'GET', `/api/checklists/today/${tid}`), line = db.prepare('SELECT id FROM chk_items WHERE template_id=?').get(tid).id;
  assert.ok(list);
  await ok(a, 'POST', `/api/checklists/today/${tid}/answer`, { item_id: line, result: 'OK' });
  const ans = db.prepare('SELECT * FROM chk_answers ORDER BY id DESC LIMIT 1').get();
  await ok(a, 'POST', `/api/checklists/answers/${ans.id}/photos`, { data: PNG });
  const ph = db.prepare('SELECT id FROM chk_photos ORDER BY id DESC LIMIT 1').get().id;
  await refuse(b, 'GET', `/api/checklists/runs/${ans.run_id}`);
  await refuse(b, 'GET', `/api/checklists/today/${tid}`);
  await refuse(b, 'POST', `/api/checklists/today/${tid}/answer`, { item_id: line, result: 'OK' });
  await refuse(b, 'POST', `/api/checklists/today/${tid}/finish`);
  await refuse(b, 'POST', `/api/checklists/answers/${ans.id}/photos`, { data: PNG });
  await refuse(b, 'GET', `/api/checklists/photos/${ph}`);
  await refuse(b, 'DELETE', `/api/checklists/photos/${ph}`);

  const cm = ins('ig_comments', { comment_text: 'TEST', topic: 'QUALITY', branch_id: a.branch_id, created_at: S.now() });
  await refuse(b, 'POST', `/api/complaints/${cm}/answer`, { note: 'TEST' });
  const po = ins('cc_orders', { uuid: 'TEST', content: 'TEST', branch_id: a.branch_id, kind: 'PICKUP', customer_key: 'TEST', phone_enc: 'TEST', items_h: 100, total_h: 100, created_by: admin.id, created_at: S.now(), sent_at: S.now() });
  await refuse(b, 'POST', `/api/phone-orders/${po}/till`, { till_no: '1' });
  await refuse(b, 'POST', `/api/phone-orders/${po}/refuse`, { reason: 'TEST' });

  // a short delivery and a return belong to the store that sent or receives the goods: the factory cannot answer the warehouse's
  ins('delivery_shortages', { order_id: o.id, item_id: W, branch_id: a.branch_id, warehouse_id: wh.warehouse_id, sent: 5, received: 3, reported_at: S.now() });
  await refuse(fac, 'PUT', `/api/short-deliveries/${o.id}`, { reasons: [{ item_id: W, reason: 'LOADING' }] }, 'the factory');
  const ret = ins('branch_returns', { branch_id: a.branch_id, warehouse_id: wh.warehouse_id, status: 'SENT', reason: 'DAMAGED', created_by: a.id, created_at: S.now() });
  await refuse(fac, 'POST', `/api/branch-stock/returns/${ret}`, { action: 'refuse', note: 'TEST' }, 'the factory');
});

test('stores: orders to suppliers, quotations, sales, stock cards and batches of the other store', async () => {
  const P = require('../src/purchasing');
  const po = P.savePO(db, wh, { supplier_name: 'TEST supplier', lines: [{ item_id: W, quantity: 3, unit_price: '10' }] }).id;
  await ok(wh, 'GET', `/api/po/${po}`);
  await refuse(fac, 'GET', `/api/po/${po}`);
  for (const x of ['sent', 'close', 'receive']) await refuse(fac, 'POST', `/api/po/${po}/${x}`, { reason: 'TEST', lines: [{ item_id: W, quantity: 1 }] });
  await refuse(fac, 'PUT', `/api/po/${po}`, { supplier_name: 'TEST supplier', lines: [{ item_id: F, quantity: 1, unit_price: '1' }] });
  await refuse(fac, 'GET', `/api/inventory/${W}`);
  await refuse(fac, 'PUT', `/api/items/${W}/reorder`, { reorder_level: 1 });
  await refuse(fac, 'PUT', `/api/items/${W}/unit`, { unit: 'BOX' });
  await refuse(fac, 'PUT', `/api/items/${W}/photo`, { data: PNG });
  await refuse(fac, 'DELETE', `/api/items/${W}/photo`);
  const sup = db.prepare('SELECT id FROM suppliers ORDER BY id DESC LIMIT 1').get().id;
  const q = ins('quote_requests', { ...Object.fromEntries(need('quote_requests').map((c) => [c, 'TEST'])), supplier_id: sup, warehouse_id: wh.warehouse_id, created_by: wh.id, created_at: S.now(), status: 'OPEN' });
  await refuse(fac, 'GET', `/api/quotes/${q}`);
  await refuse(fac, 'POST', `/api/quotes/${q}/sent`);
  await refuse(fac, 'POST', `/api/quotes/${q}/reply`, { body: 'TEST' });
  await refuse(fac, 'PUT', `/api/quotes/${q}/prices`, { lines: [] });
  await refuse(fac, 'POST', `/api/quotes/${q}/close`);
  await refuse(wh, 'GET', '/api/factory/batches/1');
  await refuse(wh, 'POST', '/api/production/1/cancel', { reason: 'TEST' });
});

test('drivers: deliveries and tasks of another driver', async () => {
  const [d1, d2] = db.prepare("SELECT * FROM users WHERE role='DRIVER' AND driver_id IS NOT NULL ORDER BY id").all();
  const t = S.createTask(db, wh, { driver_id: d1.driver_id, title: 'TEST' }).id;
  await refuse(d2, 'POST', `/api/driver/tasks/${t}/done`);
  const o = db.prepare('SELECT id FROM orders ORDER BY id DESC LIMIT 1').get().id;
  await refuse(d2, 'POST', `/api/driver/orders/${o}/delivered`);
  await ok(d1, 'POST', `/api/driver/tasks/${t}/done`);
});

test('maintenance: a job, its voice note, photos and the asset of another branch', async () => {
  const j = require('../src/maintenance').createJob(db, a, { category: 'HARDWARE', title: 'TEST fryer' }).id, tech = mk('TECHNICIAN', 'test.tech');
  await ok(a, 'GET', `/api/maint/jobs/${j}`);
  for (const [u, n] of [[b, 'another branch'], [tech, 'a technician it was not given to']]) {
    await refuse(u, 'GET', `/api/maint/jobs/${j}`, {}, n);
    await refuse(u, 'GET', `/api/maint/jobs/${j}/voice`, {}, n);
    await refuse(u, 'POST', `/api/maint/jobs/${j}/note`, { note: 'TEST' }, n);
    await refuse(u, 'POST', `/api/maint/jobs/${j}/media`, { mime: 'image/jpeg', size: 10 }, n);
    await refuse(u, 'POST', `/api/maint/jobs/${j}/cancel`, {}, n);
    await refuse(u, 'POST', `/api/maint/jobs/${j}/start`, {}, n);
    await refuse(u, 'POST', `/api/maint/jobs/${j}/done`, { work_note: 'TEST' }, n);
  }
  const m = (await ok(a, 'POST', `/api/maint/jobs/${j}/media`, { mime: 'image/png', size: 32 })).id ?? db.prepare('SELECT id FROM maint_media ORDER BY id DESC LIMIT 1').get().id;
  await refuse(b, 'POST', `/api/maint/media/${m}/parts/0`, { data: PNG });
  await ok(a, 'POST', `/api/maint/media/${m}/parts/0`, { data: PNG });
  await ok(a, 'GET', `/api/maint/media/${m}/0`);
  await refuse(b, 'GET', `/api/maint/media/${m}/0`);
  await refuse(b, 'POST', `/api/maint/media/${m}/remove`);
  const as = ins('maint_assets', { ...Object.fromEntries(need('maint_assets').map((c) => [c, 'TEST'])), kind: 'EQUIPMENT', location_type: 'BRANCH', branch_id: a.branch_id });
  await ok(a, 'GET', `/api/maint/assets/${as}`);
  await refuse(b, 'GET', `/api/maint/assets/${as}`);
});

test('people: files, requests, letters, reviews, warnings, clock-ins, swaps, messages, calendar and mail of somebody else', async () => {
  const one = person('T1', a.branch_id), two = person('T2', a.branch_id), u1 = own(one), u2 = own(two), t = S.now();
  const req = ins('hr_requests', { kind: 'LEAVE', staff_id: one, status: 'HR', data: JSON.stringify({ start_date: D, end_date: D, days: 1, doc: 'test-leave.jpg' }), created_by: u1.id, created_at: t, updated_at: t });
  const doc = H.addDocument(db, hr, one, { kind: 'IQAMA', number: '2000000001', expiry_date: S.addDays(D, 20), data: JPEG, file_name: 'x.jpg' }).id;
  const letter = ins('hr_letters', { staff_id: one, kind: 'SALARY', ref_no: 'TEST-1', body: 'TEST', issued_by: hr.id, issued_at: t });
  const review = ins('hr_reviews', { staff_id: one, period_from: D, period_to: D, overall_x10: 30, by_user: hr.id, created_at: t, updated_at: t });
  const warn = ins('hr_warnings', { staff_id: one, level: 'FIRST', reason_kind: 'LATE', incident_date: D, details: 'TEST', ref_no: 'TEST-W1', body: 'TEST', issued_by: hr.id, issued_at: t });
  const punch = ins('hr_punches', { staff_id: one, kind: 'IN', at: t, day: D, source: 'APP', selfie: 'test.jpg', created_by: u1.id, created_at: t });
  H.setPhoto(db, hr, one, { photo: JPEG });
  await ok(u1, 'GET', `/api/hr/documents/${doc}`);
  await ok(u1, 'GET', `/api/hr/letters/${letter}`);
  for (const [u, n] of [[u2, 'a colleague'], [b, 'a branch login'], [login("role='MARKETING'") || mk('MARKETING', 'test.mkt'), 'marketing']]) {
    await refuse(u, 'GET', `/api/hr/people/${one}`, {}, n);
    await refuse(u, 'GET', `/api/hr/people/${one}/photo`, {}, n);
    await refuse(u, 'POST', `/api/hr/people/${one}/documents`, { kind: 'IQAMA', data: JPEG }, n);
    await refuse(u, 'GET', `/api/hr/documents/${doc}`, {}, n);
    await refuse(u, 'GET', `/api/hr/requests/${req}`, {}, n);
    await refuse(u, 'POST', `/api/hr/requests/${req}/decide`, { approve: true }, n);
    await refuse(u, 'POST', `/api/hr/requests/${req}/cancel`, { reason: 'TEST' }, n);
    await refuse(u, 'GET', `/api/hr/leave/${req}/document`, {}, n);
    await refuse(u, 'GET', `/api/hr/letters/${letter}`, {}, n);
    await refuse(u, 'GET', `/api/hr/punches/${punch}/selfie`, {}, n);
    await refuse(u, 'GET', `/api/hr/reviews/person/${one}`, {}, n);
    await refuse(u, 'GET', `/api/hr/reviews/${review}`, {}, n);
    await refuse(u, 'PUT', `/api/hr/reviews/${review}`, { scores: {} }, n);
    await refuse(u, 'GET', `/api/hr/warnings/${warn}`, {}, n);
    await refuse(u, 'POST', `/api/hr/warnings/${warn}/read`, {}, n);
    await refuse(u, 'POST', `/api/hr/warnings/${warn}/withdraw`, { reason: 'TEST' }, n);
  }
  const sch = ins('schedules', { ...Object.fromEntries(need('schedules').map((c) => [c, 'TEST'])), kind: 'BRANCH', start_date: D, end_date: D, created_at: t, updated_at: t }), three = person('T3', a.branch_id), u3 = own(three);
  const sw = ins('shift_swaps', { schedule_id: sch, job: 'TEST', staff_id: one, with_staff_id: two, day: D, snapshot: '{}', created_by: u1.id, created_at: t, updated_at: t });
  for (const [x, body] of [['answer', { yes: true, accept: true }], ['decide', { approve: true }], ['cancel', {}]]) await refuse(u3, 'POST', `/api/hr/swaps/${sw}/${x}`, body);

  const th = require('../src/inbox').createThread(db, hr, { subject: 'TEST', body: 'TEST', kind: 'REQUEST', to: [{ user: u1.id }] });
  const tid = th.id ?? db.prepare('SELECT id FROM msg_threads ORDER BY id DESC LIMIT 1').get().id;
  await ok(u1, 'GET', `/api/inbox/${tid}`);
  await refuse(u2, 'GET', `/api/inbox/${tid}`);
  for (const [x, body] of [['reply', { body: 'TEST' }], ['forward', { to: [{ user: u2.id }], body: 'TEST' }], ['take', {}], ['status', { status: 'DONE' }], ['archive', { archived: true }]]) await refuse(u2, 'POST', `/api/inbox/${tid}/${x}`, body);
  const ev = require('../src/calendar').createEvent(db, u1, { title: 'TEST', starts_at: D, ends_at: D, all_day: true, visibility: 'PRIVATE' }).id;
  await refuse(u2, 'GET', `/api/calendar/${ev}`);
  await refuse(u2, 'PUT', `/api/calendar/${ev}`, { title: 'TEST' });
  await refuse(u2, 'POST', `/api/calendar/${ev}/delete`);
  await refuse(u2, 'POST', `/api/calendar/${ev}/respond`, { response: 'YES' });
  // a purchase paid from someone's own pocket, and its settlement, open only for that person and accounts (src/expenseclaims.js)
  const hq1 = person('T-HQ1', null), hq2 = person('T-HQ2', null), e1 = login('u.id=?', H.linkLogin(db, hr, hq1, {}).user_id), e2 = login('u.id=?', H.linkLogin(db, hr, hq2, {}).user_id);
  const acc = login("u.email='accounts'") || mk('ACCOUNTANT', 'test.acc');
  const cat = db.prepare('SELECT id FROM expense_categories WHERE active=1 ORDER BY id LIMIT 1').get()?.id ?? ins('expense_categories', { name_en: 'TEST', name_ar: 'TEST', active: 1, sort_order: 1 });
  const EC = require('../src/expenseclaims');
  const cl = EC.createClaim(db, e1, { purchase_date: D, amount: '23.00', what: 'TEST', why: 'TEST', category_id: cat, photos: [JPEG] }).id;
  const pid = db.prepare('SELECT id FROM ec_photos WHERE claim_id=?').get(cl).id;
  await ok(e1, 'GET', `/api/claims/${cl}`);
  await refuse(e2, 'GET', `/api/claims/${cl}`);
  await refuse(e2, 'PUT', `/api/claims/${cl}`, { what: 'TEST 2' });
  await refuse(e2, 'GET', `/api/claims/${cl}/files`);
  await refuse(e2, 'GET', `/api/claims/files/${pid}`);
  await refuse(e2, 'POST', `/api/claims/${cl}/files`, { data: JPEG });
  await refuse(e2, 'POST', `/api/claims/${cl}/cancel`, { reason: 'TEST' });
  EC.acceptClaim(db, acc, cl, {});
  const es = EC.createSettlement(db, acc, { staff_id: hq1 }).id;
  await ok(e1, 'GET', `/api/claims/settlements/${es}`);
  await refuse(e2, 'GET', `/api/claims/settlements/${es}`);
  // a document to sign opens only for the person who uploaded it and the people asked to sign it (src/esign.js)
  const sd = require('../src/esign').upload(db, u1, { data: PNG, title: 'TEST sign' }).id;
  await ok(u1, 'GET', `/api/sign/docs/${sd}`);
  await refuse(u2, 'GET', `/api/sign/docs/${sd}`);
  await refuse(u2, 'GET', `/api/sign/docs/${sd}/file`);
  await refuse(u2, 'PUT', `/api/sign/docs/${sd}/pages`, { pages: 1 });
  await refuse(u2, 'POST', `/api/sign/docs/${sd}/sign`, { marks: [] });
  await refuse(u2, 'POST', `/api/sign/docs/${sd}/ask`, { user_ids: [u2.id] });
  await refuse(u2, 'POST', `/api/sign/docs/${sd}/decline`, { reason: 'TEST' });
  await refuse(u2, 'POST', `/api/sign/docs/${sd}/finish`);
  await refuse(u2, 'POST', `/api/sign/docs/${sd}/cancel`, { reason: 'TEST' });
  const mk1 = ins('sign_marks', { doc_id: sd, user_id: u1.id, kind: 'SIGNATURE', page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.1, image_name: 'test.png', sha256: 'TEST', signed_at: t });
  await refuse(u2, 'GET', `/api/sign/marks/${mk1}/image`);
  // a company stamp is placed only by the people the administrator chose (the picture is fetched to place it)
  const stp = ins('sign_stamps', { name: 'TEST stamp', image_name: 'test-stamp.png', sha256: 'TEST', created_by: admin.id, created_at: t });
  ins('sign_stamp_users', { stamp_id: stp, user_id: u1.id, added_by: admin.id, added_at: t });
  await refuse(u2, 'GET', `/api/sign/stamps/${stp}/image`);
  const box = ins('mail_accounts', { kind: 'PERSONAL', owner_user_id: u1.id, label: 'TEST', email: 'test@example.com', imap_host: 'imap.example.com', imap_port: 993, smtp_host: 'smtp.example.com', smtp_port: 465, username: 'test', secret: 'TEST', created_by: u1.id, created_at: t, updated_at: t });
  for (const [m, x] of [['PUT', `accounts/${box}`], ['POST', `accounts/${box}/test`], ['POST', `accounts/${box}/remove`], ['GET', `${box}/messages`], ['GET', `${box}/message?uid=1`], ['GET', `${box}/attachment?uid=1&part=1`],
    ['POST', `${box}/flags`], ['POST', `${box}/move`], ['POST', `${box}/send`], ['POST', `${box}/draft`]]) await refuse(u2, m, `/api/mail/${x}`, { to: 'x@example.com', subject: 'TEST', text: 'TEST', uids: [1] });
});

// No single branch, person or store owns these: every login of the roles named on the route works on all of them.
const SHARED = [
  [/^\/api\/(menu-screens|crm|stamps\/(cards|marks)|instagram|ratings|marketing|price-check|social)\//, 'marketing works on all of it'],
  [/^\/api\/complaints\/:id$/, 'marketing works on all of it'],
  [/^\/api\/screen\/media\//, 'the file key is a secret given to the linked screen'],
  [/^\/api\/company-sales\//, 'one sales list for marketing and the stores'],
  [/^\/api\/direct-sales\//, 'checked against the store in directsales.test.js'],
  [/^\/api\/(gr|cash)\//, 'one officer or collector works for the whole company'],
  [/^\/api\/(calls|phone-orders)\/:id\/(note|back|move|cancel)$/, 'the call centre works on all calls and phone orders'],
  [/^\/api\/stamps\/branch\//, 'the card is held in front of the branch: its code is asked for (stamps.test.js)'],
  [/^\/api\/pos\/zatca\/sale\//, 'only from a linked till, and only a sale of its own branch (tilltax.test.js)'],
  [/^\/api\/handbook\//, 'staff read what is published; who may write is checked in handbook.test.js'],
  [/^\/api\/ai\/mail\//, 'opens the message through the mailbox rules (aimail.test.js)'],
  [/^\/api\/(item-suppliers|supplier-contacts|supplier-scores|quotes\/files|factory\/recipes|menu-recipes|drivers|tasks|branches|items)\//, 'shared by the stores: suppliers, recipes, drivers, routes, item pictures'],
  [/^\/api\/maint\/assets\/:id\/(scan|report)$/, 'anyone who scans the label may see the simple page and report a problem'],
  [/^\/api\/help\/videos\/:key\/file$/, 'the teaching videos are the same for everyone in the head office (helpvideos.test.js)'],
];
test('every address with an id that a role below head office can reach is tried above or explained', () => {
  const below = ['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER', 'TECHNICIAN', 'EMPLOYEE', 'CASH_COLLECTOR', 'MARKETING', 'CALL_CENTER', 'GR_OFFICER', 'SCREEN'];
  const open = internal.routes.filter((r) => r.keys.length && r.roles && (!r.roles.length || r.roles.some((x) => below.includes(x))));
  const missing = open.filter((r) => !tried.has(`${r.method} ${r.pattern}`) && !SHARED.some(([re]) => re.test(r.pattern))).map((r) => `${r.method} ${r.pattern}`);
  assert.deepEqual(missing, []);
  assert.ok(tried.size > 70, `${tried.size} tried`);
});
