'use strict';
// The app's legal pages in the ERP: both languages required, every save confirmed, hiding confirmed again,
// and the text as it was before each save kept in the ERP log so it can be put back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const L = require('../src/smalegal');

const ID = '11111111-2222-3333-4444-555555555555';
const admin = (db) => db.prepare("SELECT * FROM users WHERE email='admin'").get();
const fake = () => {
  const row = { id: ID, document_type: 'privacy_policy', title_en: 'Privacy Policy', title_ar: 'سياسة الخصوصية', content_en: 'Old text', content_ar: 'نص قديم',
    version: '2.1', effective_date: '2026-09-09', is_active: true, requires_acceptance: false, updated_at: '2026-12-01T10:00:00Z' };
  const calls = [];
  return { row, calls, select: async () => [{ ...row }],
    rest: async (m, t, o) => {
      calls.push([m, t, o]);
      if (m === 'PATCH') {
        if (o.query.updated_at !== `eq.${row.updated_at}`) return [];
        Object.assign(row, o.body, { updated_at: '2026-12-24T10:00:00Z' });
      }
      return [{ ...row }];
    } };
};

test('legal: both languages required, saves and hiding are confirmed, unchanged saves write nothing', async () => {
  const { db } = openDb(':memory:');
  const s = fake();
  const base = { title_en: 'Privacy Policy', title_ar: 'سياسة الخصوصية', content_en: 'Old text', content_ar: 'نص قديم', version: '2.1', effective_date: '2026-09-09', is_active: true, requires_acceptance: false, updated_at: '2026-12-01T10:00:00Z' };
  await assert.rejects(L.save(db, admin(db), 'x', base, s), (e) => e.status === 404);
  await assert.rejects(L.save(db, admin(db), ID, { ...base, content_ar: '  ' }, s), (e) => e.status === 400);
  await assert.rejects(L.save(db, admin(db), ID, { ...base, version: '2 1' }, s), (e) => e.status === 400);
  const same = await L.save(db, admin(db), ID, base, s);
  assert.equal(same.unchanged, true);
  await assert.rejects(L.save(db, admin(db), ID, { ...base, version: '2.2' }, s), (e) => e.status === 409);
  await assert.rejects(L.save(db, admin(db), ID, { ...base, is_active: false, confirm: true }, s), (e) => e.status === 409 && /off/.test(e.message));
  await assert.rejects(L.save(db, admin(db), ID, { ...base, version: '2.2', confirm: true, updated_at: 'old' }, s), (e) => e.status === 409);
  assert.equal(s.calls.filter((c) => c[0] === 'PATCH').length, 0);
  await L.save(db, admin(db), ID, { ...base, version: '2.2', content_en: 'New text\r\nline 2', confirm: true }, s);
  const patch = s.calls.find((c) => c[0] === 'PATCH');
  assert.deepEqual(patch[2].body, { content_en: 'New text\nline 2', version: '2.2' });
  const g = await L.get(db, ID, s);
  assert.equal(g.history.length, 1);
  assert.equal(g.history[0].before.content_en, 'Old text');
  assert.equal(g.history[0].before.version, '2.1');
  const other = await L.get(db, '99999999-2222-3333-4444-555555555555', s);
  assert.equal(other.history.length, 0);
});

test('legal: reading needs no ERP account, and a save that lost a race overwrites nothing', async () => {
  const { db } = openDb(':memory:');
  const s = fake();
  const noAccount = { select: s.select };
  assert.equal((await L.list(noAccount)).pages.length, 1);
  assert.equal((await L.get(db, ID, noAccount)).page.content_en, 'Old text');
  const base = { title_en: 'Privacy Policy', title_ar: 'سياسة الخصوصية', content_en: 'Mine', content_ar: 'نص قديم', version: '2.1', effective_date: '2026-09-09', is_active: true, requires_acceptance: false, updated_at: '2026-12-01T10:00:00Z', confirm: true };
  const rest = s.rest;
  s.rest = async (m, t, o) => { if (m === 'PATCH') { s.row.content_en = 'Theirs'; s.row.updated_at = '2026-12-24T09:00:00Z'; } return rest(m, t, o); };
  await assert.rejects(L.save(db, admin(db), ID, base, s), (e) => e.status === 409);
  assert.equal(s.row.content_en, 'Theirs');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='sma.legal_save'").get().n, 0);
});
