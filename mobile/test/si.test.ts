import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketLabel, delta, exactName, filterOf, heat, hourGrid, money, num, pct, payShare, retention, scale, shareRows, siCsv, siQs, siRoute, toggleBranch, SI_GRAN_TABS, SI_TABS } from '../src/lib/si-core.ts';

test('Sales Intelligence opens natively for the CFO and the administrator only, keeping the link’s filters', () => {
  assert.deepEqual(siRoute('#/sales-intel', 'CFO'), { pathname: '/si', params: {} });
  assert.deepEqual(siRoute('#/sales-intel?tab=branches&focus=LW-1&preset=p_7', 'ADMIN'), { pathname: '/si', params: { tab: 'branches', focus: 'LW-1', preset: 'p_7' } });
  assert.deepEqual(siRoute('#/sales-intel', 'ACCOUNTANT'), { pathname: '/si', params: {} }, 'accounts open it too (27 Dec 2026)');
  assert.equal(siRoute('#/sales-intel', 'BRANCH'), null);
  assert.equal(siRoute('#/sales', 'CFO'), null);
  // the Losses tab sits after Discounts, as on the website, and takes the by day / week / month choice
  assert.deepEqual(siRoute('#/sales-intel?tab=losses&preset=p_30', 'CFO'), { pathname: '/si', params: { tab: 'losses', preset: 'p_30' } });
  assert.equal(SI_TABS.findIndex(([k]) => k === 'losses'), SI_TABS.findIndex(([k]) => k === 'discounts') + 1);
  assert.ok(SI_GRAN_TABS.includes('losses'));
  assert.deepEqual(siRoute('#/sales-intel?tab=menu_profit', 'ADMIN'), { pathname: '/si', params: { tab: 'menu_profit' } });
  assert.deepEqual(SI_TABS.map(([k]) => k).slice(3, 5), ['products', 'menu_profit']);
});

test('the query sends custom dates only with the custom preset, like the website', () => {
  const f = filterOf({ preset: 'p_7', from: '2026-12-01', to: '2026-12-05', compare: 'c_yoy', branches: 'A,B' });
  assert.equal(siQs(f), 'preset=p_7&compare=c_yoy&branches=A%2CB');
  assert.equal(siQs({ ...f, preset: 'p_custom' }, { focus: 'A' }), 'preset=p_custom&from=2026-12-01&to=2026-12-05&compare=c_yoy&branches=A%2CB&focus=A');
  assert.equal(toggleBranch('A,B', 'A'), 'B');
  assert.equal(toggleBranch('B', 'C'), 'B,C');
});

test('missing figures show as —, never as zero; changes are % or points, and a rise can be bad', () => {
  assert.equal(money(null), '—');
  assert.equal(money(123456), '1,235');
  assert.equal(money(-1550), '-15.50');
  assert.equal(pct(0.1234), '12.3%');
  assert.equal(pct(null), '—');
  assert.equal(num(1234.5, 1), '1,234.5');
  assert.deepEqual(delta(110, 100), { text: '+10.0%', tone: 'ok' });
  assert.deepEqual(delta(0.05, 0.03, { pp: true, invert: true }), { text: '+2.0 pp', tone: 'bad' });
  assert.equal(delta(5, null), null);
  assert.equal(delta(5, 0), null);
});

test('names keep their spaces: ␣ at the ends, ⎵ for a doubled space', () => {
  assert.equal(exactName(' Saeed '), '␣Saeed␣');
  assert.equal(exactName('Ali  Saleh'), 'Ali⎵⎵Saleh');
  assert.equal(exactName('Faisal'), 'Faisal');
});

test('charts: missing stays missing, heat follows the largest value, hours start at the cut-off', () => {
  assert.deepEqual(scale([[2, null], [4, 0]]), [[0.5, null], [1, 0]]);
  assert.deepEqual(heat([[1, 2], [null, 4]]), [[0.25, 0.5], [null, 1]]);
  assert.deepEqual(heat([[0.3]], 0.6), [[0.5]]);
  const g = hourGrid({ from: 'a', to: 'b', weekday_days: [1, 0, 1, 1, 1, 1, 1], cells: [{ weekday: 0, hour: 4, n: 3, avg_n: 3 }] }, 4);
  assert.equal(g.hours[0], 4);
  assert.equal(g.hours[23], 3);
  assert.equal(g.vals[0][0], 3);
  assert.equal(g.vals[0][1], 0, 'an hour with no orders on a weekday that occurred is 0');
  assert.equal(g.vals[1][0], null, 'a weekday that did not occur is missing');
  assert.deepEqual(bucketLabel({ key: '2026-12-05', from: '2026-12-05', to: '2026-12-05' }, 'day'), { short: '05', full: '5 Dec 2026' });
  assert.equal(bucketLabel({ key: '2026-11', from: '2026-11-01', to: '2026-11-30' }, 'month', 'ar').full, 'نوفمبر 2026');
});

test('channel share lists each group with its delivery apps under it, with the comparison share', () => {
  const g = (channel: string, v: number, apps: { channel: string; v: number }[] = []) => ({ channel, level: 'group' as const, n: 1, v, share_v: v / 100, share_n: null,
    apps: apps.map((a) => ({ ...a, level: 'app' as const, n: 1, share_v: a.v / 100, share_n: null })) });
  const rows = shareRows({ cur: { groups: [g('In-store POS', 40), g('Delivery apps', 60, [{ channel: 'Jahez', v: 60 }])] }, prev: { groups: [g('Delivery apps', 50, [{ channel: 'Jahez', v: 50 }])] } });
  assert.deepEqual(rows.map((r) => [r.channel, r.level, r.prev_share]), [['Delivery apps', 'group', 0.5], ['Jahez', 'app', 0.5], ['In-store POS', 'group', null]]);
});

test('retention: share of a month’s new customers who came back; months after the data are missing', () => {
  const r = retention([{ fm: '2026-10', m: '2026-10', n: 10 }, { fm: '2026-10', m: '2026-11', n: 4 }, { fm: '2026-11', m: '2026-11', n: 5 }], '2026-11');
  assert.deepEqual(r.months, ['2026-10', '2026-11']);
  assert.deepEqual(r.vals[0].slice(0, 3), [1, 0.4, null]);
  assert.deepEqual(r.vals[1].slice(0, 2), [1, null]);
});

test('payment shares and the CSV file (BOM, raw numbers, quoted text)', () => {
  assert.equal(payShare({ net_h: 0, paid_n: 0, gross_h: 0, pay_cash_h: 300, pay_card_h: 100, pay_online_h: 0, pay_coupon_h: 0 }, 'pay_cash_h'), 0.75);
  const csv = siCsv([['Driver (exact name)', (r) => String(r.n)], ['Sales (SAR)', (r) => Number(r.v) / 100]], [{ n: 'Saeed, Jr ', v: 1250 }]);
  assert.equal(csv, '\uFEFFDriver (exact name),Sales (SAR)\r\n"Saeed, Jr ",12.5');
});
