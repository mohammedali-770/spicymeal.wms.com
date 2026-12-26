import assert from 'node:assert/strict';
import test from 'node:test';
import { captionText, commentsQs, igNum, lkSum, lkUrl, mkMoney, mkPct, mktRoute, offerBranches, phoneGrid, qrRuns, share, type MkLink } from '../src/lib/mkt-core.ts';

test('marketing: website links open the native screen for the administrator and marketing only', () => {
  assert.deepEqual(mktRoute('#/instagram?tab=comments&status=ALL', 'MARKETING'), { pathname: '/mkt', params: { tab: 'comments', status: 'ALL' } });
  assert.deepEqual(mktRoute('#/instagram', 'ADMIN'), { pathname: '/mkt', params: {} });
  assert.equal(mktRoute('#/instagram', 'CFO'), null);
  assert.equal(mktRoute('#/customers', 'MARKETING'), null);
});

test('marketing: the comments list asks the server like the website', () => {
  assert.equal(commentsQs(false, ''), 'channel=INSTAGRAM&status=OPEN');
  assert.equal(commentsQs(false, 'ALL'), 'channel=INSTAGRAM');
  assert.equal(commentsQs(true, 'OPEN'), 'complaints=1&status=OPEN');
});

test('marketing: figures, captions and the phone grid', () => {
  assert.equal(igNum(12345), '12,345');
  assert.equal(igNum(null), '—');
  assert.equal(igNum(''), '—');
  assert.equal(mkMoney(1286500), '12,865');
  assert.equal(mkPct(0.0847), '+8.5%');
  assert.equal(mkPct(-0.041), '-4.1%');
  assert.equal(mkPct(null), '—');
  assert.equal(share(0.185), '19%');
  assert.equal(captionText({ caption_ar: 'نص', hashtags: '#سبايسي' }), 'نص\n\n#سبايسي');
  assert.equal(captionText({ caption_ar: 'نص', hashtags: null }), 'نص');
  assert.deepEqual(offerBranches({ lw_branches: '["LW-SAIF","LW-JISH"]' }), ['LW-SAIF', 'LW-JISH']);
  assert.deepEqual(offerBranches({ lw_branches: null }), []);
  const g = phoneGrid([{ weekday: 6, hour: 10, avg_n: 3 }, { weekday: 0, hour: 9, avg_n: 2 }]);
  assert.equal(g.length, 7);
  assert.equal(g[0][0], 3);    // Sunday, 10 AM comes first
  assert.equal(g[1][23], 2);   // Monday, 9 AM comes last
  assert.equal(g[2][0], null);
});

test('marketing: short links add up their visits, and a QR row becomes a few strips', () => {
  const v = (visits: number, scans: number) => ({ visits, scans });
  const links = [{ week: v(3, 1), month: v(10, 4) }, { week: v(2, 0), month: v(5, 0) }] as MkLink[];
  assert.equal(lkSum(links, 'week', 'visits'), 5);
  assert.equal(lkSum(links, 'month', 'scans'), 4);
  assert.equal(lkSum([], 'month', 'visits'), 0);
  assert.equal(lkUrl('https://erp.example', 'menu'), 'https://erp.example/go/menu');
  assert.deepEqual(qrRuns('1110010'), [[true, 3], [false, 2], [true, 1], [false, 1]]);
  assert.deepEqual(qrRuns(''), []);
});
