'use strict';
// Built-in email: mailboxes (personal and shared), who can open them, the password kept encrypted,
// reading, searching, writing, replying, drafts, moving and deleting. A pretend mail host stands in for the
// real one (test/fakemail.js); all addresses are made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const ML = require('../src/mail');
const { hashPassword } = require('../src/crypto');
const { fakeHost } = require('./fakemail');

const SETTINGS = { email: 'test.buyer@example.com', imap_host: 'imap.example.com', imap_port: 993, smtp_host: 'smtp.example.com', smtp_port: 465, password: 'secret' };

function setup() {
  const { db } = openDb(':memory:');
  const host = fakeHost();
  Object.assign(ML.internal.drivers, host.drivers);
  const user = (email) => db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const mk = (role, email) => { db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)').run(`TEST ${email}`, email, hashPassword('x'), role); return user(email); };
  return { db, host, admin: user('admin'), acc: user('accounts'), cfo: user('cfo'), mk, user };
}
const rejects = (p, re) => assert.rejects(p, (e) => (typeof re === 'number' ? e.status === re : re.test(e.message)));

test('personal mailbox: checked against the mail host, password stored encrypted, only its owner sees it', async () => {
  const c = setup();
  await rejects(ML.saveAccount(c.db, c.acc, { ...SETTINGS, password: 'wrong' }), /refused the user name or password/);
  await rejects(ML.saveAccount(c.db, c.acc, { ...SETTINGS, imap_host: 'localhost' }), /server name/);
  await rejects(ML.saveAccount(c.db, c.acc, { ...SETTINGS, imap_port: 22 }), /Incoming port/);
  const a = await ML.saveAccount(c.db, c.acc, { ...SETTINGS, signature: '<p>TEST Accounts</p>' });
  assert.equal(a.kind, 'PERSONAL');
  assert.equal(a.password, undefined);
  assert.equal(a.secret, undefined, 'the stored password is never sent to the screen');
  const row = c.db.prepare('SELECT * FROM mail_accounts WHERE id=?').get(a.id);
  assert.ok(!row.secret.includes('secret'), 'the password is encrypted');
  assert.equal(ML.internal.unseal(c.db, row.secret), 'secret');
  assert.equal(ML.myAccounts(c.db, c.acc).accounts.length, 1);
  assert.equal(ML.myAccounts(c.db, c.cfo).accounts.length, 0, 'someone else cannot see it');
  assert.equal(ML.myAccounts(c.db, c.admin).accounts.length, 0, 'not even the administrator');
  await rejects(ML.listMessages(c.db, c.cfo, a.id, {}), 404);
  // editing without a new password keeps the old one
  const b = await ML.saveAccount(c.db, c.acc, { ...SETTINGS, password: '', label: 'TEST mine' }, a.id);
  assert.equal(b.label, 'TEST mine');
  assert.equal(ML.internal.unseal(c.db, c.db.prepare('SELECT secret FROM mail_accounts WHERE id=?').get(a.id).secret), 'secret');
  assert.ok(c.db.prepare("SELECT 1 FROM audit_log WHERE action='MAILBOX_ADDED' AND entity_id=?").get(a.id));
  ML.removeAccount(c.db, c.acc, a.id);
  assert.equal(ML.myAccounts(c.db, c.acc).accounts.length, 0);
  assert.equal(c.db.prepare('SELECT secret FROM mail_accounts WHERE id=?').get(a.id).secret, '', 'a disconnected mailbox forgets its password');
});

test('shared mailbox: only the administrator sets it up; people and roles given access can open it', async () => {
  const c = setup();
  const buyer = c.mk('WAREHOUSE_MANAGER', 'test.buyer');
  await rejects(ML.saveAccount(c.db, c.acc, { ...SETTINGS, kind: 'SHARED' }), 403);
  const a = await ML.saveAccount(c.db, c.admin, { ...SETTINGS, kind: 'SHARED', label: 'TEST Purchasing', access: [{ role: 'ACCOUNTANT' }, { user_id: buyer.id }] });
  assert.equal(a.kind, 'SHARED');
  assert.equal(a.access.length, 2);
  assert.ok(ML.myAccounts(c.db, c.acc).accounts.some((x) => x.id === a.id), 'accounts (by role) can open it');
  assert.ok(ML.myAccounts(c.db, buyer).accounts.some((x) => x.id === a.id), 'the named person can open it');
  assert.equal(ML.myAccounts(c.db, c.cfo).accounts.length, 0, 'others cannot');
  assert.equal(ML.myAccounts(c.db, c.acc).accounts[0].can_manage, false);
  await rejects(ML.saveAccount(c.db, c.acc, { ...SETTINGS }, a.id), 404);
  assert.throws(() => ML.sharedAccounts(c.db, c.acc), (e) => e.status === 403);
  assert.equal(ML.sharedAccounts(c.db, c.admin).accounts.length, 1);
  await ML.saveAccount(c.db, c.admin, { ...SETTINGS, password: '', label: 'TEST Purchasing', access: [{ user_id: buyer.id }] }, a.id);
  assert.equal(ML.myAccounts(c.db, c.acc).accounts.length, 0, 'taking the role off closes it for them');
});

test('reading: folders, newest first, search, opening marks it read, attachments download', async () => {
  const c = setup();
  const a = await ML.saveAccount(c.db, c.acc, SETTINGS);
  await c.host.deliver('INBOX', { from: 'TEST Supplier <test.supplier@example.test>', to: SETTINGS.email, subject: 'TEST price list', html: '<p>Prices <b>attached</b></p><script>alert(1)</script><img src="x" onerror="alert(2)"><img/onerror=alert(3) src=x><svg/onload=alert(4)>',
    attachments: [{ filename: 'prices.csv', content: 'item,price\nrice,10\n' }] });
  await c.host.deliver('INBOX', { from: 'test.other@example.test', to: SETTINGS.email, subject: 'TEST delivery tomorrow', text: 'Truck at 7' });
  const list = await ML.listMessages(c.db, c.acc, a.id, {});
  assert.equal(list.folder, 'INBOX');
  assert.deepEqual(list.folders.slice(0, 3).map((f) => f.path), ['INBOX', 'Drafts', 'Sent'], 'standard folders first');
  assert.equal(list.total, 2);
  assert.equal(list.messages[0].subject, 'TEST delivery tomorrow', 'newest first');
  assert.equal(list.messages[1].seen, false);
  const found = await ML.listMessages(c.db, c.acc, a.id, { search: 'price list' });
  assert.equal(found.total, 1);
  const m = await ML.getMessage(c.db, c.acc, a.id, { folder: 'INBOX', uid: list.messages[1].uid });
  assert.equal(m.subject, 'TEST price list');
  assert.equal(m.from[0].address, 'test.supplier@example.test');
  assert.ok(!/<script|onerror|onload/i.test(m.html), 'scripts and event handlers are removed, also when written without a space (<img/onerror=...>)');
  assert.equal(m.attachments.length, 1);
  assert.equal(m.attachments[0].name, 'prices.csv');
  assert.equal((await ML.listMessages(c.db, c.acc, a.id, {})).messages[1].seen, true, 'opening it marks it read');
  const file = await ML.getAttachment(c.db, c.acc, a.id, { folder: 'INBOX', uid: m.uid, index: m.attachments[0].index });
  assert.match(file.download.toString(), /rice,10/);
  await ML.setFlags(c.db, c.acc, a.id, { folder: 'INBOX', uid: m.uid, seen: false, flagged: true });
  const again = (await ML.listMessages(c.db, c.acc, a.id, {})).messages[1];
  assert.equal(again.seen, false); assert.equal(again.flagged, true);
});

test('writing: send with attachment, copy in Sent, reply threads and marks answered, drafts replace each other', async () => {
  const c = setup();
  const a = await ML.saveAccount(c.db, c.acc, { ...SETTINGS, from_name: 'TEST Accounts' });
  await c.host.deliver('INBOX', { from: 'test.supplier@example.test', to: SETTINGS.email, subject: 'TEST invoice 55', text: 'See invoice', messageId: '<inv55@example.test>' });
  const uid = c.host.folders.INBOX.msgs[0].uid;
  await rejects(ML.send(c.db, c.acc, a.id, { subject: 'x', html: 'y' }), /at least one recipient/);
  await rejects(ML.send(c.db, c.acc, a.id, { to: 'not an address', subject: 'x' }), /not an email address/);
  await rejects(ML.send(c.db, c.acc, a.id, { to: 'a@example.test', attachments: [{ name: 'big.bin', data: Buffer.alloc(3.2 * 1024 * 1024).toString('base64') }] }), /too large/);
  // a draft first, saved twice: only the latest copy stays
  const d1 = await ML.saveDraft(c.db, c.acc, a.id, { to: 'test.supplier@example.test', subject: 'Re: TEST invoice 55', html: '<p>First</p>' });
  const d2 = await ML.saveDraft(c.db, c.acc, a.id, { to: 'test.supplier@example.test', subject: 'Re: TEST invoice 55', html: '<p>Second</p>', draft_uid: d1.uid });
  assert.equal(c.host.folders.Drafts.msgs.length, 1);
  assert.equal(c.host.folders.Drafts.msgs[0].uid, d2.uid);
  const r = await ML.send(c.db, c.acc, a.id, { to: '"TEST Supplier" <test.supplier@example.test>', cc: 'test.cc@example.test', bcc: 'test.bcc@example.test', subject: 'Re: TEST invoice 55',
    html: '<p>Paid <b>today</b></p>', in_reply_to: '<inv55@example.test>', references: [], reply_uid: uid, reply_folder: 'INBOX', draft_uid: d2.uid,
    attachments: [{ name: 'receipt.txt', type: 'text/plain', data: Buffer.from('TEST paid').toString('base64') }] });
  assert.equal(r.ok, true);
  assert.equal(r.saved, true);
  const out = c.host.sent[0];
  assert.equal(out.from.address, SETTINGS.email);
  assert.equal(out.from.name, 'TEST Accounts');
  assert.equal(out.to[0].name, 'TEST Supplier');
  assert.equal(out.inReplyTo, '<inv55@example.test>');
  assert.match(out.text, /Paid today/);
  assert.equal(out.attachments[0].filename, 'receipt.txt');
  assert.equal(c.host.folders.Sent.msgs.length, 1, 'a copy is kept in Sent');
  assert.match(c.host.folders.Sent.msgs[0].source.toString(), /test\.bcc@example\.test/, 'the Sent copy remembers Bcc');
  assert.equal(c.host.folders.Drafts.msgs.length, 0, 'the draft it came from is removed');
  assert.ok(c.host.folders.INBOX.msgs[0].flags.has('\\Answered'));
  // a host that keeps its own copy: turn Sent copies off
  await ML.saveAccount(c.db, c.acc, { ...SETTINGS, password: '', save_sent: false }, a.id);
  await ML.send(c.db, c.acc, a.id, { to: 'test.supplier@example.test', subject: 'TEST again', html: 'x' });
  assert.equal(c.host.folders.Sent.msgs.length, 1);
});

test('delete moves to Trash, and from Trash deletes for good; moving to a folder', async () => {
  const c = setup();
  const a = await ML.saveAccount(c.db, c.acc, SETTINGS);
  await c.host.deliver('INBOX', { from: 'test.x@example.test', to: SETTINGS.email, subject: 'TEST one', text: '1' });
  await c.host.deliver('INBOX', { from: 'test.x@example.test', to: SETTINGS.email, subject: 'TEST two', text: '2' });
  const [one, two] = c.host.folders.INBOX.msgs.map((m) => m.uid);
  await ML.moveMessages(c.db, c.acc, a.id, { folder: 'INBOX', uids: [one], to: 'Suppliers' });
  assert.equal(c.host.folders.Suppliers.msgs.length, 1);
  const r = await ML.moveMessages(c.db, c.acc, a.id, { folder: 'INBOX', uid: two, delete: true });
  assert.equal(r.moved_to, 'Trash');
  assert.equal(c.host.folders.Trash.msgs.length, 1);
  const r2 = await ML.moveMessages(c.db, c.acc, a.id, { folder: 'Trash', uid: two, delete: true });
  assert.equal(r2.deleted, true);
  assert.equal(c.host.folders.Trash.msgs.length, 0);
  await rejects(ML.moveMessages(c.db, c.acc, a.id, { folder: 'INBOX', uid: one, to: 'Nowhere' }), 404);
});

test('drivers and employees have no personal email; the hosted system needs MAIL_KEY', async () => {
  const c = setup();
  const emp = c.mk('EMPLOYEE', 'test.emp');
  await rejects(ML.saveAccount(c.db, emp, SETTINGS), 403);
  assert.equal(ML.myAccounts(c.db, emp).can_add_personal, false);
  const was = process.env.VERCEL;
  process.env.VERCEL = '1';
  try { await rejects(ML.saveAccount(c.db, c.acc, SETTINGS), /MAIL_KEY/); } finally { if (was === undefined) delete process.env.VERCEL; else process.env.VERCEL = was; }
  process.env.MAIL_KEY = 'TEST key';
  try {
    const a = await ML.saveAccount(c.db, c.acc, SETTINGS);
    assert.equal(ML.internal.unseal(c.db, c.db.prepare('SELECT secret FROM mail_accounts WHERE id=?').get(a.id).secret), 'secret');
    process.env.MAIL_KEY = 'TEST other key';
    await rejects(ML.listMessages(c.db, c.acc, a.id, {}), /Enter the password again/);
  } finally { delete process.env.MAIL_KEY; }
});

test('forwarding takes the attachments of the original email along', async () => {
  const c = setup();
  const a = await ML.saveAccount(c.db, c.acc, SETTINGS);
  await c.host.deliver('INBOX', { from: 'test.supplier@example.test', to: SETTINGS.email, subject: 'TEST statement', text: 'attached', attachments: [{ filename: 'statement.csv', content: 'TEST,1' }] });
  const uid = c.host.folders.INBOX.msgs[0].uid;
  await ML.send(c.db, c.acc, a.id, { to: 'test.cfo@example.test', subject: 'Fwd: TEST statement', html: '<p>FYI</p>', forward_uid: uid, forward_folder: 'INBOX' });
  assert.deepEqual(c.host.sent[0].attachments.map((x) => x.filename), ['statement.csv']);
  assert.equal(c.host.sent[0].attachments[0].content.toString(), 'TEST,1');
});

test('review fixes: quoted names with commas, Bcc and attachments kept when a draft is opened again', async () => {
  const c = setup();
  assert.deepEqual(ML.internal.parseAddresses('"Smith, John" <john@example.test>; b@example.test', 'To').map((x) => x.address), ['john@example.test', 'b@example.test']);
  const a = await ML.saveAccount(c.db, c.acc, SETTINGS);
  const d1 = await ML.saveDraft(c.db, c.acc, a.id, { to: '"Smith, John" <john@example.test>', bcc: 'test.hidden@example.test', subject: 'TEST draft', html: '<p>x</p>',
    attachments: [{ name: 'a.txt', type: 'text/plain', data: Buffer.from('TEST A').toString('base64') }, { name: 'b.txt', type: 'text/plain', data: Buffer.from('TEST B').toString('base64') }] });
  const m = await ML.getMessage(c.db, c.acc, a.id, { folder: 'Drafts', uid: d1.uid });
  assert.equal(m.bcc[0].address, 'test.hidden@example.test');
  assert.deepEqual(m.attachments.map((x) => x.name), ['a.txt', 'b.txt']);
  // the writer removed b.txt and sends: a.txt goes from the saved draft
  await ML.send(c.db, c.acc, a.id, { to: '"Smith, John" <john@example.test>', subject: 'TEST draft', html: '<p>x</p>', draft_uid: d1.uid, draft_keep: [m.attachments[0].index] });
  assert.deepEqual(c.host.sent[0].attachments.map((x) => x.filename), ['a.txt']);
  assert.equal(c.host.sent[0].attachments[0].content.toString(), 'TEST A');
  assert.equal(c.host.folders.Drafts.msgs.length, 0);
});
