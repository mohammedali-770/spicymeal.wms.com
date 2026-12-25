import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MKT_TABS, mktRoute } from '../src/lib/mkt-core.ts';
import { rtAvg, rtLine, rtQs, rtStars } from '../src/lib/ratings-core.ts';

test('ratings: the tab opens from its link, and the numbers read as on the website', () => {
  assert.ok(MKT_TABS.some(([k]) => k === 'ratings'));
  assert.deepEqual(mktRoute('#/instagram?tab=ratings', 'MARKETING'), { pathname: '/mkt', params: { tab: 'ratings' } });
  assert.equal(mktRoute('#/instagram?tab=ratings', 'BRANCH'), null);
  assert.equal(rtAvg(4), '4.0'); assert.equal(rtAvg(null), '—');
  assert.equal(rtStars(2), '★★☆☆☆');
  assert.equal(rtQs('90', true), 'days=90&low=1'); assert.equal(rtQs('5', false), 'days=30');
  assert.equal(rtLine({ lw_branch: 'x', branch_name: 'A', asked: 9, rated: 3, low: 1, average: 4 }, (s) => s), 'Ratings received: 3 · 3 stars or less: 1 · Customers asked: 9');
});
