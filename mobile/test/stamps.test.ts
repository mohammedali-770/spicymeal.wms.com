import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeRoute } from '../src/lib/route-core.ts';
import { LC_CHECK, lcTab, lookFor, loyaltyRoute, posterHtml, rewardOf, rulesBody, rulesForm, runs, type Program } from '../src/lib/stamps-core.ts';

test('loyalty cards open natively: the branch, marketing and the administrator', () => {
  assert.deepEqual(nativeRoute('#/loyalty-cards', 'BRANCH'), { pathname: '/loyalty/branch' });
  assert.deepEqual(nativeRoute('#/loyalty-cards?tab=rules', 'MARKETING'), { pathname: '/loyalty', params: { tab: 'rules' } });
  assert.deepEqual(loyaltyRoute('#/loyalty-cards?tab=none', 'ADMIN'), { pathname: '/loyalty', params: {} });
  assert.deepEqual(loyaltyRoute('#/loyalty-cards/12', 'ADMIN'), { pathname: '/loyalty/[id]', params: { id: '12' } });
  assert.equal(loyaltyRoute('#/loyalty-cards/12', 'BRANCH'), null);
  for (const role of ['CFO', 'ACCOUNTANT', 'EMPLOYEE', undefined]) assert.equal(loyaltyRoute('#/loyalty-cards', role), null);
  assert.equal(lcTab(undefined, false), 'rules');
});

test('a mobile number is told from a card code', () => {
  assert.deepEqual(lookFor(' 0551234560 '), { phone: '0551234560' });
  assert.deepEqual(lookFor('٠٥٥١٢٣٤٥٦٠'), { phone: '٠٥٥١٢٣٤٥٦٠' });
  assert.deepEqual(lookFor('+966 55 123 4560'), { phone: '+966 55 123 4560' });
  for (const c of ['UDWFV-TQT2J', '23456-7892X']) assert.deepEqual(lookFor(c), { code: c });
  assert.deepEqual(lookFor('05518734'), { phone: '05518734' });   // too short: the server says how to type a number
});

test('the code is drawn as runs of dark squares', () => {
  assert.deepEqual(runs('1110010011'), [[0, 3], [5, 1], [8, 2]]);
  assert.deepEqual(runs('0000'), []);
});

const p: Program = { name_en: 'TEST <card>', name_ar: 'بطاقة تجربة', need: 12, reward_en: 'TEST meal', reward_ar: 'وجبة تجربة', cost_h: 1250, min_h: 2000, day_max: 1, valid_days: 60, active: 1, auto_on: 0 };
test('the rules go to the server as typed, and the counter sheet is safe and in both languages', () => {
  assert.deepEqual(rulesBody({ ...rulesForm(p), need: ' 8 ' }, true), { name_ar: 'بطاقة تجربة', name_en: 'TEST <card>', reward_ar: 'وجبة تجربة', reward_en: 'TEST meal', need: '8', min: '20.00', day_max: '1', valid_days: '60', cost: '12.50', auto_on: true });
  const html = posterHtml({ ...p, branch_name: 'TEST & branch', qr: 'data:image/svg+xml;base64,AA' });
  assert.ok(html.includes('TEST &#60;card&#62;') && html.includes('TEST &#38; branch') && html.includes('كل <b>12</b> ختمًا') && html.includes('20 riyals'));
  assert.ok(posterHtml({ ...p, need: 2, min_h: 0, branch_name: null, qr: '' }).includes('كل ختمين'));
  assert.equal(rewardOf(p, 'ar'), 'وجبة تجربة');
  assert.equal(LC_CHECK.MISSING[1], 'bad');
});
