import assert from 'node:assert/strict';
import test from 'node:test';
import { discountBody, discountForm, discountProblem, discountValue, groupBody, groupForm, groupProblem, letterProblem, menuFind, pickRule, sarIn, tillBody, tillLink,
  zatcaCertSoon, zatcaForm, zatcaNext, zatcaProblem, zatcaUnlinks } from '../src/lib/posoffice2-core.ts';

test('office POS part 2: tills, PIN words and money typed in', () => {
  assert.equal(letterProblem('b'), null);
  assert.ok(letterProblem('AB'));
  assert.ok(letterProblem('1'));
  assert.deepEqual(tillBody({ branch_id: '3', letter: ' c ', name: ' iPad 2 ', training: '1' }), { branch_id: '3', letter: 'C', name: 'iPad 2', training: '1' });
  const till = { id: 1, branch_name: 'A', letter: 'A', name: 'x', training: 0, paired: 0, paired_at: null, code_waiting: 1, last_seen_at: null, active: 1 };
  assert.deepEqual(tillLink(till), ['Code waiting', 'warn']);
  assert.deepEqual(tillLink({ ...till, paired: 1 }), ['Linked', 'ok']);
  assert.deepEqual([sarIn('1,234.5'), sarIn(''), sarIn('2'), Number.isNaN(sarIn('2.345')), Number.isNaN(sarIn('abc'))], [123450, 0, 200, true, true]);
});

test('office POS part 2: add-on groups', () => {
  assert.deepEqual(pickRule({ min_pick: 1, max_pick: 1 }), [{ phrase: 'Pick {n}', vars: { n: 1 } }]);
  assert.deepEqual(pickRule({ min_pick: 0, max_pick: 3 }), [{ phrase: 'Optional', vars: {} }, { phrase: 'at most {n}', vars: { n: 3 } }]);
  const g = { id: 4, name_en: 'Sauce', name_ar: null, min_pick: 1, max_pick: 2, active: 1, items: ['m1'],
    addons: [{ id: 1, name_en: 'Garlic', name_ar: 'ثوم', price_h: 200, active: 1 }, { id: 2, name_en: 'Old', name_ar: null, price_h: 0, active: 0 }] };
  const f = groupForm(g);
  assert.deepEqual(f.addons.map((a) => [a.id, a.name_en, a.price]), [[1, 'Garlic', '2.00']]); // switched-off add-ons are left out, as on the website
  assert.equal(groupProblem(f), null);
  assert.equal(groupProblem({ ...f, min_pick: '3', max_pick: '2' }), 'The least to pick is more than the most');
  assert.equal(groupProblem({ ...f, min_pick: '2', max_pick: '0' }), 'The group has fewer add-ons than the cashier must pick');
  assert.equal(groupProblem({ ...f, addons: [...f.addons, { key: 'n', id: null, name_en: 'garlic', name_ar: '', price: '1' }] }), 'Two add-ons in the group have the same name');
  assert.equal(groupProblem({ ...f, addons: [{ ...f.addons[0], price: '2.555' }] }), 'Write each price in riyals, for example 2.50');
  const body = groupBody({ ...f, addons: [...f.addons, { key: 'n', id: null, name_en: '', name_ar: '', price: '' }], items: ['m1', 'm1', 'm2'] });
  assert.deepEqual(body, { name_en: 'Sauce', name_ar: '', min_pick: 1, max_pick: 2, active: true, addons: [{ id: 1, name_en: 'Garlic', name_ar: 'ثوم', price_h: 200 }], items: ['m1', 'm2'] });
  assert.ok(menuFind({ menu_item_id: 'x', name_en: 'Hummus', name_ar: null, category_en: 'Starters' }, 'start'));
});

test('office POS part 2: discounts and ZATCA details', () => {
  const d = { id: 1, name_en: '10 off', name_ar: null, kind: 'PERCENT' as const, percent_bp: 1250, amount_h: null, min_spend_h: 5000, valid_from: null, valid_to: null, branch_ids: [2], active: 1 };
  assert.equal(discountValue(d), '12.5%');
  assert.equal(discountValue({ kind: 'AMOUNT', percent_bp: null, amount_h: 575 }), '5.75');
  const f = discountForm(d);
  assert.deepEqual([f.value, f.min_spend, f.branch_ids], ['12.5', '50.00', [2]]);
  assert.deepEqual(discountBody(f), { name_en: '10 off', name_ar: '', kind: 'PERCENT', percent_bp: 1250, amount_h: null, min_spend_h: 5000, valid_from: '', valid_to: '', active: true, branch_ids: [2] });
  assert.equal(discountProblem({ ...f, value: '120' }), 'A discount cannot be more than 100%');
  assert.equal(discountProblem({ ...f, valid_from: '2026-12-10', valid_to: '2026-12-01' }), 'The last day is before the first day');
  assert.deepEqual(discountBody({ ...f, kind: 'AMOUNT', value: '5' }).amount_h, 500);
  const z = zatcaForm({ env: 'sandbox', vat_number: '300000000000003', crn: '1010010000', name: 'شركة تجريبية', street: 'شارع', building: '1234', district: 'حي', city: 'الرياض', postal_code: '12345' });
  assert.equal(z.industry, 'Restaurant');
  assert.equal(zatcaProblem(z), null);
  assert.deepEqual(zatcaProblem({ ...z, vat_number: '123' }), { field: 'vat_number', phrase: 'VAT number' });
  assert.deepEqual(zatcaProblem({ ...z, crn: '1' }), { field: 'crn', phrase: 'Commercial registration number' });
  assert.deepEqual(zatcaProblem({ ...z, name: 'Co' }), { field: 'name', phrase: 'Registered name' });
  assert.deepEqual(zatcaProblem({ ...z, city: ' ' }), { field: 'city', phrase: 'City' });
  assert.equal(zatcaUnlinks({ env: 'sandbox', vat_number: '300000000000003' }, z), false);
  assert.equal(zatcaUnlinks({ env: 'sandbox', vat_number: '300000000000003' }, { ...z, env: 'simulation' }), true);
  assert.equal(zatcaUnlinks({}, z), false); // nothing linked before
});

test('office POS part 2: what can be done with a ZATCA invoice, and a certificate about to end', () => {
  const x = (v: object) => zatcaNext({ status: 'REJECTED', ...v } as never);
  assert.deepEqual([x({}), x({ reissue_at: 'x' }), x({ reissue_at: 'x', replaced_by_number: 'A1-C' }), x({ status: 'FAILED' }), x({ status: 'REPORTED' }), x({ old_env: true }), x({ old_env: true, status: 'REPORTED' })], ['reissue', 'asked', 'replaced', 'retry', null, 'old', null]);
  const now = Date.parse('2026-12-27T00:00:00Z');
  assert.deepEqual([zatcaCertSoon('2027-01-10T00:00:00Z', now), zatcaCertSoon('2027-06-01T00:00:00Z', now), zatcaCertSoon(null, now)], [true, false, false]);
});
