import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crDetail, equalSplit, freqText, occState, pct, periodText, rcBody, rcRoute, rcState, splitBody, splitFrom, splitSums, type Cr, type Rc } from '../src/lib/rc-core.ts';

const t = (p: string, v?: Record<string, string | number>) => (v ? p.replace(/\{(\w+)\}/g, (_, k) => String(v[k])) : p);
const sar = (h: number) => (h / 100).toFixed(2);

test('a recurring payment reads as the website shows it', () => {
  assert.deepEqual(rcState({ approval: 'PENDING', active: 0 }), ['Waiting for CFO approval', 'gold']);
  assert.deepEqual(rcState({ approval: 'REJECTED', active: 0 }), ['Not approved', 'bad']);
  assert.deepEqual(rcState({ approval: null, active: 1 }), ['Active', 'ok']);
  assert.deepEqual(rcState({ approval: null, active: 0 }), ['Switched off', 'plain']);
  assert.equal(freqText({ frequency: 'QUARTERLY', interval_count: null, interval_unit: null }, t), 'Every 3 months');
  assert.equal(freqText({ frequency: 'CUSTOM', interval_count: 10, interval_unit: 'day' }, t), 'Every 10 day(s)');
  assert.equal(periodText('2026-11', (k) => `M${k}`, (d) => `D${d}`), 'M2026-11');
  assert.equal(periodText('2026-11-05', (k) => `M${k}`, (d) => `D${d}`), 'D2026-11-05');
  assert.equal(periodText('W45', (k) => k, (d) => d), 'W45');
});

test('a period settled by a credit note says "Nothing to pay", not "Paid"', () => {
  assert.equal(occState({ status: 'PAID', paid_h: 0 })[0], 'Nothing to pay');
  assert.equal(occState({ status: 'PAID', paid_h: 100 })[0], 'Paid');
  assert.equal(occState({ status: 'OVERDUE', paid_h: 0 })[1], 'bad');
});

test('what a change request asks for', () => {
  const q = { type: 'ADJUSTMENT', amount_h: -12000 } as Cr;
  assert.equal(crDetail(q, t, sar, (d) => d), 'Reduce by SAR 120.00');
  const n = { type: 'RECURRING_NEW', proposal: { payment_type: 'FIXED', frequency: 'MONTHLY', interval_count: null, interval_unit: null, expected_amount_h: 220000, start_date: '2026-12-31' } } as Cr;
  assert.equal(crDetail(n, t, sar, (d) => d), 'Fixed · Monthly · SAR 2200.00 · from 2026-12-31');
  const e = { type: 'RECURRING_EDIT', changes: [{ k: 'expected_amount_h', before: 100000, after: 120000 }, { k: 'end_date', before: null, after: '2027-06-30' }] } as Cr;
  assert.equal(crDetail(e, t, sar, (d) => d), 'Amount (SAR): SAR 1000.00 → SAR 1200.00\nLast date: — → 2027-06-30');
  const s = { type: 'RECURRING_SPLIT', split: { before: [], after: [{ code: 'A', percent_bp: 6000 }, { code: 'B', percent_bp: 4000 }] } } as unknown as Cr;
  assert.equal(crDetail(s, t, sar, (d) => d), 'No split (one cost center) → A 60% · B 40%');
});

test('a split must add up before it is saved', () => {
  assert.equal(pct(3333), '33.33%');
  assert.equal(pct(5000), '50%');
  assert.deepEqual(splitSums([{ cc: '1', v: '60' }, { cc: '2', v: '40' }], 'PERCENT', 0), { ok: true, text: '100%', leftText: '', over: false });
  assert.deepEqual(splitSums([{ cc: '1', v: '60' }, { cc: '2', v: '50' }], 'PERCENT', 0), { ok: false, text: '110%', leftText: '10%', over: true });
  assert.deepEqual(splitSums([{ cc: '1', v: '1,000.00' }, { cc: '2', v: '' }], 'AMOUNT', 312000), { ok: false, text: '1000.00', leftText: '2120.00', over: false });
  // equal shares are exact: the remainder goes to the first rows
  assert.deepEqual(equalSplit(3, 'PERCENT', 0), ['33.34', '33.33', '33.33']);
  assert.deepEqual(equalSplit(3, 'AMOUNT', 100000), ['333.34', '333.33', '333.33']);
  assert.equal(splitSums(equalSplit(3, 'AMOUNT', 100000).map((v, i) => ({ cc: String(i), v })), 'AMOUNT', 100000).ok, true);
  assert.deepEqual(splitBody([{ cc: '4', v: ' 25 ' }], 'PERCENT'), [{ cost_center_id: 4, percent: '25' }]);
  assert.deepEqual(splitBody([{ cc: '4', v: '10.50' }], 'AMOUNT'), [{ cost_center_id: 4, amount: '10.50' }]);
  assert.deepEqual(splitFrom([{ cost_center_id: 4, percent_bp: 2500, amount_h: 78000, code: 'X', name: 'Y' }], 'PERCENT'), [{ cc: '4', v: '25' }]);
  assert.deepEqual(splitFrom([{ cost_center_id: 4, percent_bp: 2500, amount_h: 78000, code: 'X', name: 'Y' }], 'AMOUNT'), [{ cc: '4', v: '780.00' }]);
});

test('a payment with recorded payments keeps its schedule when it is changed', () => {
  const locked = { frequency: 'MONTHLY', interval_count: null, interval_unit: null, start_date: '2026-10-21' } as Rc;
  assert.deepEqual(rcBody({ name: 'x', frequency: 'WEEKLY', start_date: '2027-01-01', backfill: '' }, locked), { name: 'x', frequency: 'MONTHLY', interval_count: null, interval_unit: null, start_date: '2026-10-21', backfill: false });
  assert.equal(rcBody({ backfill: '1' }, null).backfill, true);
});

test('website links open the native recurring screens for accounts, the CFO and the administrator', () => {
  assert.deepEqual(rcRoute('#/recurring?status=approval', 'CFO'), { pathname: '/pay/recurring', params: { status: 'approval' } });
  assert.deepEqual(rcRoute('#/recurring/2', 'ADMIN'), { pathname: '/pay/recurring/[id]', params: { id: '2' } });
  assert.deepEqual(rcRoute('#/recurring/new', 'ACCOUNTANT'), { pathname: '/pay/recurring-form', params: {} });
  assert.deepEqual(rcRoute('#/recurring/2/edit', 'CFO'), { pathname: '/pay/recurring-form', params: { id: '2' } });
  assert.equal(rcRoute('#/recurring/new', 'ADMIN'), null);
  assert.deepEqual(rcRoute('#/due-payments/6', 'ACCOUNTANT'), { pathname: '/pay/due/[id]', params: { id: '6' } });
  assert.deepEqual(rcRoute('#/due-payments?view=OVERDUE', 'CFO'), { pathname: '/pay/due', params: { view: 'OVERDUE' } });
  assert.deepEqual(rcRoute('#/change-requests', 'CFO'), { pathname: '/pay/changes', params: {} });
  assert.equal(rcRoute('#/due-payments', 'BRANCH'), null);
  assert.equal(rcRoute('#/cost-centers', 'ADMIN'), null); // still the website until the next part
});
