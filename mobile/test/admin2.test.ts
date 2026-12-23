import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTION_NAME, actionName, admin2Route, auditLink, auditQuery, changeLines, companyBody, companyForm, personFind, supplierBody, teamBody, teamForm, waBody } from '../src/lib/admin2-core.ts';

test('administration part 2: website links open the native screens for the right roles', () => {
  assert.deepEqual(admin2Route('#/teams', 'ADMIN'), { pathname: '/admin/teams', params: {} });
  assert.deepEqual(admin2Route('#/whatsapp', 'ADMIN'), { pathname: '/admin/whatsapp', params: {} });
  assert.equal(admin2Route('#/teams', 'CFO'), null);
  assert.deepEqual(admin2Route('#/audit?from=2026-12-01&x=1', 'ACCOUNTANT'), { pathname: '/office/audit', params: { from: '2026-12-01' } });
  assert.deepEqual(admin2Route('#/settings', 'CFO'), { pathname: '/office/company', params: {} });
  assert.equal(admin2Route('#/settings', 'ADMIN'), null); // the administrator's Settings is its own screen
  assert.equal(admin2Route('#/audit', 'BRANCH'), null);
});

test('administration part 2: teams and WhatsApp', () => {
  const tm = { id: 1, name: 'Procurement', note: null, active: false, members: [{ user_id: 3, name: 'A' }, { user_id: 5, name: 'B' }] };
  assert.deepEqual(teamForm(tm), { name: 'Procurement', note: '', active: false, members: [3, 5] });
  assert.deepEqual(teamForm(null), { name: '', note: '', active: true, members: [] });
  assert.deepEqual(teamBody({ name: ' IT ', note: ' x ', active: true, members: [2, 2, 4] }), { name: 'IT', note: 'x', members: [2, 4], active: true });
  assert.ok(personFind({ id: 1, name: 'Ali', role: 'BRANCH', job: 'Branch', branch_name: 'Awjam' }, 'awj'));
  assert.ok(!personFind({ id: 1, name: 'Ali', role: 'BRANCH', job: 'Branch' }, 'zz'));
  assert.deepEqual(waBody({ enabled: true, template: ' wms_note ', lang: 'ar', digest_hour: '08:00' }), { enabled: true, template: 'wms_note', lang: 'ar', digest_hour: '08:00' });
});

test('administration part 2: change log and company', () => {
  assert.equal(Object.keys(ACTION_NAME).length > 100, true);
  assert.deepEqual(actionName('SETTINGS_CHANGED'), { known: true, text: 'Settings changed' });
  assert.deepEqual(actionName('SOME_NEW_THING'), { known: false, text: 'Some new thing' });
  assert.deepEqual(changeLines(JSON.stringify({ changes: [{ field: 'iban', label: 'IBAN', from: null, to: 'SA1' }, { field: 'bank_accounts', from: [{ bank: 'X', iban: 'SA2' }], to: [] }] })),
    [{ label: 'IBAN', from: '—', to: 'SA1' }, { label: 'bank_accounts', from: 'X SA2', to: '—' }]);
  assert.deepEqual(changeLines('not json'), []);
  assert.equal(auditLink({ entity: 'order', entity_id: 4 }), '#/orders/4');
  assert.equal(auditLink({ entity: 'user', entity_id: 4 }), null);
  assert.equal(auditQuery({ from: '2026-12-01', to: '', action: 'A', user_id: '', q: 'x y' }), 'from=2026-12-01&action=A&q=x+y');
  const f = companyForm({ company_name: 'SM', vat_rate_bp: 1500, bank_accounts: [{ bank: 'Rajhi', iban: null }] });
  assert.equal(f.vat, '15'); assert.equal(f.fields.company_name, 'SM'); assert.equal(f.fields.email, '');
  const b = companyBody({ ...f, banks: [...f.banks, { bank: ' ', iban: '' }] });
  assert.equal(b.vat_rate_bp, '15'); assert.deepEqual(b.bank_accounts, [{ bank: 'Rajhi', iban: '' }]);
  assert.equal(supplierBody({ supplier_name: ' X ', payment_terms_days: '' }, true).payment_terms_days, null);
  assert.equal(supplierBody({ supplier_name: 'X', payment_terms_days: '30', active: '0' }, false).active, false);
});
