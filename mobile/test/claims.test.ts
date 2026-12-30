import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { claimsRoute, EC_STAGE, EC_TABS, ecActions, ecIban, ecOpen, ecStage, ES_STATE, esSay, esState, HQ_ROLES, vatProblem } from '../src/lib/claims-core.ts';
import { hasArabic } from '../src/lib/i18n.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('staff purchases: website links open the native screens for the right roles', () => {
  for (const r of HQ_ROLES) assert.deepEqual(nativeRoute('#/my-purchases', r), { pathname: '/me/purchases', params: {} }, r);
  for (const r of ['ACCOUNTANT', 'CFO', 'ADMIN']) {
    assert.deepEqual(nativeRoute('#/staff-claims', r), { pathname: '/pay/claims', params: {} });
    assert.deepEqual(nativeRoute('#/staff-claims?tab=settle', r), { pathname: '/pay/claims', params: { tab: 'settle' } });
    assert.deepEqual(nativeRoute('#/staff-claims/7', r), { pathname: '/pay/claims/[id]', params: { id: '7' } });
  }
  for (const r of ['BRANCH', 'WAREHOUSE_MANAGER', 'DRIVER', 'TECHNICIAN', 'CASH_COLLECTOR', undefined]) assert.equal(claimsRoute('#/my-purchases', r), null);
  for (const r of ['HR_MANAGER', 'EMPLOYEE', 'MARKETING', 'BRANCH']) assert.equal(claimsRoute('#/staff-claims', r), null);
});

test('staff purchases: the words are those of the website, and every phrase of the screens is in Arabic', () => {
  const web = src('../../spicymeal-wms/public/claims.js');
  const table = (name: string) => new Function(`return ${web.match(new RegExp(`const ${name} = (\\{.*?\\});`, "s"))![1]}`)() as Record<string, string[]>;
  assert.deepEqual(Object.fromEntries(Object.entries(EC_STAGE).map(([k, v]) => [k, v[0]])), Object.fromEntries(Object.entries(table('EC_STAGE')).map(([k, v]) => [k, v[0]])));
  assert.deepEqual(Object.fromEntries(Object.entries(ES_STATE).map(([k, v]) => [k, v[0]])), Object.fromEntries(Object.entries(table('ES_STATE')).map(([k, v]) => [k, v[0]])));
  assert.deepEqual(EC_TABS, new Function(`return ${web.match(/const EC_TABS = (\[.*?\]);/)![1]}`)());
  const files = ['../src/lib/claims-core.ts', '../src/app/(app)/me/purchases.tsx', '../src/app/(app)/pay/claims.tsx', '../src/app/(app)/pay/claims/[id].tsx'];
  const phrases = files.flatMap((f) => [...src(f).matchAll(/'((?:\\.|[^'\\\n])*)'/g)].map((m) => m[1].replace(/\\'/g, "'"))).filter((p) => /[A-Z][a-z]/.test(p) && / /.test(p) && !/^[A-Z_]+$/.test(p));
  assert.ok(phrases.length > 60);
  assert.deepEqual([...new Set(phrases)].filter((p) => !hasArabic(p)), []);
});

test('staff purchases: who may do what, as on the website', () => {
  assert.deepEqual(ecActions({ stage: 'WITH_ACCOUNTS', can_check: true }, 'ACCOUNTANT'), { accept: true, back: true, cancel: true, other: false });
  // their own purchase: another person checks it; the CFO checks an accountant's when the server says so
  assert.deepEqual(ecActions({ stage: 'WITH_ACCOUNTS', can_check: false }, 'ACCOUNTANT'), { accept: false, back: false, cancel: true, other: true });
  assert.deepEqual(ecActions({ stage: 'WITH_ACCOUNTS', can_check: true }, 'CFO'), { accept: true, back: true, cancel: false, other: false });
  assert.deepEqual(ecActions({ stage: 'RETURNED', can_check: true }, 'ACCOUNTANT'), { accept: true, back: false, cancel: true, other: false });
  assert.deepEqual(ecActions({ stage: 'ACCEPTED' }, 'ACCOUNTANT'), { accept: false, back: false, cancel: true, other: false });
  assert.deepEqual(ecActions({ stage: 'WITH_ACCOUNTS', can_check: false }, 'CFO'), { accept: false, back: false, cancel: false, other: false });
  const can = (approve: boolean) => ({ approve, reject: approve, pay: false, cancel: false, match: false, unmatch: false });
  assert.match(esSay({ status: 'SUBMITTED', bank_line_id: null, waits_admin: true, can: can(false) }, 'CFO'), /administrator approves it/);
  assert.equal(esSay({ status: 'SUBMITTED', bank_line_id: null, waits_admin: true, can: can(true) }, 'ADMIN'), 'Check the purchases below, then approve or return.');
  assert.deepEqual([ecStage('WITH_CFO', true)[0], ecStage('WITH_CFO')[0], esState('SUBMITTED', true)[0], esState('SUBMITTED')[0]], ['With the administrator', 'With the CFO', 'Waiting for the administrator', 'Waiting for CFO']);
  assert.equal(ecOpen('WITH_ACCOUNTS') && ecOpen('RETURNED') && !ecOpen('ACCEPTED') && !ecOpen('PAID'), true);
  assert.equal(esSay({ status: 'SUBMITTED', bank_line_id: null }, 'CFO'), 'Check the purchases below, then approve or return.');
  assert.equal(esSay({ status: 'PAID', bank_line_id: null }, 'ACCOUNTANT'), 'Paid. Tie it to its line on the bank statement when it arrives.');
  assert.equal(esSay({ status: 'PAID', bank_line_id: 3 }, 'ACCOUNTANT'), '');
});

test('staff purchases: VAT only on a tax invoice with the seller number, and a masked IBAN stays masked', () => {
  assert.equal(vatProblem({ vat: '3.00', tax_invoice: '0' })?.startsWith('VAT can only be claimed'), true);
  assert.equal(vatProblem({ vat: '3.00', tax_invoice: '1', shop_vat_no: '12345' }), "The seller's VAT number has 15 digits");
  assert.equal(vatProblem({ vat: '3.00', tax_invoice: '1', shop_vat_no: '300000000000003' }), null);
  assert.equal(vatProblem({ vat: '', tax_invoice: '0' }), null);
  assert.equal(ecIban('SA0380000000608010167519'), 'SA03 8000 0000 6080 1016 7519');
  assert.equal(ecIban('…7519'), '…7519');
  assert.equal(ecIban(null), '');
});
