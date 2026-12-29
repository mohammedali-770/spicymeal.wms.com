'use strict';
// The delivery map of the Spicy Meal App (public/smamap.js): what is saved, what is refused, who gets a customer, and
// which streets nobody covers. And the new-order alert (public/sma.js). No browser, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PUB = path.join(__dirname, '..', 'public');
const src = fs.readFileSync(path.join(PUB, 'smamap.js'), 'utf8');
const M = vm.runInNewContext(`${src.slice(0, src.indexOf('// ───────────── the map itself'))}\n;({ smapAreas, smapGeometry, smapChanged, smapNextCuts, smapSelfCuts, smapOverlap, smapJoin, smapIn, smapBack, smapSize, smapWho, smapCells, smapCoverage, smapKm })`);
const plain = (x) => JSON.parse(JSON.stringify(x));
const sq = (x, y, s = 1) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const area = (branch, ring, ...holes) => ({ id: branch + ring[0], branch, rings: [ring, ...holes] });

test('delivery map: a zone read and saved again is the same shape, and only changed branches are written', () => {
  const close = (r) => [...r, r[0]];
  const one = { type: 'Polygon', coordinates: [close(sq(0, 0, 4)), close(sq(1, 1))] }, two = { type: 'MultiPolygon', coordinates: [[close(sq(10, 0))], [close(sq(12, 0))]] };
  const areas = M.smapAreas([{ branch_id: 'a', zone_geojson: one }, { branch_id: 'b', zone_geojson: two }]);
  assert.equal(areas.length, 3);
  assert.deepEqual(plain(M.smapGeometry(areas, 'a')), one);
  assert.deepEqual(plain(M.smapGeometry(areas, 'b')), two);
  assert.equal(M.smapGeometry(areas, 'c'), null);
  assert.deepEqual(plain(M.smapChanged(areas, areas)), []);
  assert.deepEqual(plain(M.smapChanged(areas, areas.slice(0, 2))), ['b'], 'an area taken away');
  assert.deepEqual(plain(M.smapChanged(areas, areas.map((a, i) => (i ? a : { ...a, branch: 'b' })))).sort(), ['a', 'b'], 'an area given to another branch changes both');
});

test('delivery map: a border may not cut itself, and areas that share ground are noticed', () => {
  assert.equal(M.smapSelfCuts(sq(0, 0)), false);
  assert.equal(M.smapSelfCuts([[0, 0], [1, 1], [1, 0], [0, 1]]), true);
  assert.equal(M.smapNextCuts([[0, 0], [2, 0], [2, 2]], [1, -1]), true);
  assert.equal(M.smapNextCuts([[0, 0], [2, 0], [2, 2]], [0, 2]), false);
  const a = area('a', sq(0, 0, 4));
  assert.equal(M.smapOverlap(a, area('a', sq(3, 3, 4))), true, 'corners over each other');
  assert.equal(M.smapOverlap(a, area('a', sq(1, 1))), true, 'one inside the other');
  assert.equal(M.smapOverlap(area('a', sq(1, 1)), a), true);
  assert.equal(M.smapOverlap(a, area('a', sq(0, 0, 4))), true, 'the same area twice');
  assert.equal(M.smapOverlap(a, area('a', sq(6, 0))), false);
  assert.ok(Math.abs(M.smapSize([sq(50, 26, 0.01)]) - 1.111) < 0.01, 'square kilometres');
});

test('delivery map: overlapping areas of one branch become one area, and nothing else moves', () => {
  const lib = require('../public/vendor/polygon-clipping/polygon-clipping.umd.min.js');
  const far = area('a', sq(10, 0)), other = area('b', sq(1, 1)), list = [area('a', sq(0, 0, 4)), area('a', sq(3, 3, 4)), far, other];
  const out = M.smapJoin(list, 'a', lib), own = out.filter((a) => a.branch === 'a');
  assert.equal(own.length, 2);
  assert.ok(out.includes(far) && out.includes(other), 'an area that touches nothing, and another branch, stay as they are');
  const joined = own.find((a) => a !== far);
  for (const p of [[1, 1], [3.5, 3.5], [6, 6]]) assert.equal(M.smapIn(p, joined), true, `${p} is still covered, the shared part too`);
  assert.equal(M.smapIn([6, 1], joined), false);
  assert.notDeepEqual(plain(joined.rings[0][0]), plain(joined.rings[0].at(-1)), 'the ring is kept open');
  const apart = [far, other];
  assert.equal(M.smapJoin(apart, 'a', undefined), apart, 'nothing to join needs no library');
  assert.throws(() => M.smapJoin(list, 'a', undefined), 'never saved unjoined');
});

test('delivery map: a hole is drawn the other way round from its border, and only when it is not already', () => {
  const border = sq(0, 0, 9), hole = sq(2, 2, 2), turned = [...hole].reverse();
  assert.deepEqual(plain(M.smapBack([border, hole, turned])), [false, true, false]);
  assert.deepEqual(plain(M.smapBack([[...border].reverse(), hole, turned])), [false, false, true]);
});

test('delivery map: the nearest open branch that covers the customer gets the order', () => {
  const b = (id, lng, over) => ({ id, longitude: lng, latitude: 26, is_active: true, delivery_enabled: true, delivery_temporarily_closed: false, ...over });
  const areas = ['near', 'mid', 'far'].map((k) => area(k, sq(49, 25, 3)));
  const list = [b('far', 50.3), b('near', 50.01), b('mid', 50.1), b('outside', 50.001)];
  const why = (l) => Object.fromEntries(M.smapWho([50, 26], l, areas).map((r) => [r.id, r.why]));
  assert.deepEqual(why(list), { near: 'serves', mid: 'farther', far: 'farther' });
  assert.deepEqual(why(list.map((x) => (x.id === 'near' ? { ...x, is_active: false } : x))), { near: 'closed', mid: 'serves', far: 'farther' });
  assert.deepEqual(why(list.map((x) => ({ ...x, delivery_temporarily_closed: true }))), { near: 'paused', mid: 'paused', far: 'paused' });
  assert.equal(M.smapWho([10, 10], list, areas).length, 0);
});

test('delivery map: the street data reads, and an uncovered neighbourhood is named', () => {
  const d = JSON.parse(fs.readFileSync(path.join(PUB, 'sma-streets.json'), 'utf8')), cells = M.smapCells(d);
  assert.ok(cells.length > 5000 && d.neighbourhoods.length > 100);
  const none = M.smapCoverage(d, cells, []);
  assert.equal(none.percent, 0); assert.ok(none.gaps.length > 50);
  const full = M.smapCoverage(d, cells, [area('a', sq(40, 20, 20))]);
  assert.equal(full.percent, 100); assert.equal(full.gaps.length, 0); assert.equal(full.open.length, 0);
});

test('new-order alert: the first list only is remembered, then each order rings once, whatever its time', () => {
  const s = fs.readFileSync(path.join(PUB, 'sma.js'), 'utf8');
  const N = vm.runInNewContext(`${s.slice(s.indexOf('const smaNew = {'), s.indexOf('const smaSoundOn'))}\n${s.slice(s.indexOf('function smaUnseen('), s.indexOf('function smaNotice('))}\n;smaUnseen`);
  const o = (...ids) => ids.map((id) => ({ id }));
  assert.equal(N(o('b', 'a')).length, 0);
  assert.equal(N(o('b', 'a')).length, 0);
  assert.deepEqual(plain(N(o('d', 'c', 'b', 'a'))), [{ id: 'd' }, { id: 'c' }]);
  assert.equal(N(o('d', 'c', 'b', 'a')).length, 0);
  const app = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
  assert.match(app, /if \(state\.me\) smaNotice\(j\.newest\)/);
});

test('delivery map: Google Maps is the only outside address allowed, the same on both hosts', () => {
  const read = (f, re) => fs.readFileSync(path.join(__dirname, f), 'utf8').match(re)[1];
  const v = read('../vercel.json', /"(default-src [^"]+)"/), local = read('../src/server.js', /"(default-src [^"]+)"/);
  assert.equal(v, local);
  const outside = [...new Set(v.match(/https:\/\/[^\s;]+/g))];
  assert.ok(outside.length && outside.every((a) => /^https:\/\/(\*|[a-z]+)\.(googleapis|gstatic)\.com$/.test(a)), outside.join(' '));
  assert.match(v, /script-src 'self' https:\/\/maps\.googleapis\.com;/, 'no other script, no eval, no inline script');
  assert.match(v, /connect-src 'self' https:\/\/maps\.googleapis\.com https:\/\/places\.googleapis\.com /);
});

test('delivery map: the Google key comes from the server’s settings, or the page is told there is none', async (t) => {
  const { deliveryMap } = require('../src/sma'), c = { select: async () => [] }, had = process.env.GOOGLE_MAPS_KEY;
  t.after(() => { if (had === undefined) delete process.env.GOOGLE_MAPS_KEY; else process.env.GOOGLE_MAPS_KEY = had; });
  delete process.env.GOOGLE_MAPS_KEY;
  assert.equal((await deliveryMap(c)).google_key, null);
  process.env.GOOGLE_MAPS_KEY = 'browser-key';
  assert.equal((await deliveryMap(c)).google_key, 'browser-key');
});
