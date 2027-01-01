// The TV app keeps itself up to date from the ERP (src/lib/tv-update.ts): when it downloads, when it installs, and what a
// person at the TV can do. The network, the files and Android are stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TvError } from '../src/lib/tv-core.ts';
import { TvUpdater, checkOffer, type TvAppInfo, type TvUpdateSaved, type TvUpdateView } from '../src/lib/tv-update.ts';

const at = (riyadh: string) => Date.parse(`${riyadh}:00+03:00`);
const NOON = at('2026-12-30T12:00'); const NIGHT = at('2026-12-31T04:10');
const HOUR = 3600e3;
const news = (code = 5) => ({ code, version: '1.1.0' });

function rig(info: Partial<TvAppInfo> | null = {}, saved: TvUpdateSaved | null = null) {
  const calls: string[] = [];
  const st = { info: info && { code: 4, can: true, silent: true, last: null, ...info } as TvAppInfo | null, open: true, now: 0, disk: null as string | null,
    code: 5, none: false, fails: null as Error | null, offerFails: null as Error | null, saved, hold: null as Promise<void> | null, installFails: false };
  const offer = () => (st.none ? { app: null } : { app: { code: st.code, version: '1.1.0', key: 'ab'.repeat(16), size: 7, parts: 3, part_size: 3, sums: Array(3).fill('0'.repeat(64)) }, urls: ['a', 'b', 'c'], expires_in: 9 });
  const up = new TvUpdater({
    now: () => st.now, info: async () => st.info, mayOpen: async () => st.open,
    offer: async (token) => { calls.push(`offer ${token}`); if (st.offerFails) throw st.offerFails; return offer(); },
    files: {
      have: async () => st.disk,
      fetch: async (_a, _u, go) => {
        calls.push('fetch');
        for (let n = 0; n < 3; n += 1) { if (!go(n)) throw new TvError(0, 'Stopped'); await st.hold; }
        if (st.fails) throw st.fails;
        return (st.disk = 'file:///app.apk');
      },
      clear: async () => { calls.push('clear'); st.disk = null; },
    },
    install: async (uri, byHand) => { calls.push(`install ${byHand}`); assert.equal(uri, 'file:///app.apk'); if (st.installFails) throw new Error('x'); },
    store: { load: async () => st.saved, save: async (s) => { st.saved = { ...s }; } },
  });
  const views: TvUpdateView[] = [];
  up.subscribe(() => views.push(up.view));
  st.now = HOUR;   // the app has been running for an hour
  return { up, st, calls, views, take: () => calls.splice(0) };
}

test('tv update: a build that may not install updates leaves it to Google Play and shows nothing', async () => {
  const r = rig({ can: false });
  await r.up.start();
  assert.equal(r.up.says, 'PLAY');
  await r.up.heard(news(), 't', NIGHT, false);
  await r.up.search('t');
  assert.deepEqual([r.up.view.kind, r.calls], ['none', []]);
  const phone = rig(null);
  await phone.up.start(); await phone.up.heard(news(), 't', NIGHT, false);
  assert.deepEqual([phone.up.says, phone.up.view.kind, phone.calls], [null, 'none', []]);
});

test('tv update: during the day it only says so; at night it downloads and installs by itself', async () => {
  const r = rig();
  await r.up.start();
  assert.deepEqual([r.up.view.kind, r.up.says], ['idle', 'AUTO'], 'known before the first report');
  await r.up.heard(news(), 't', NOON, false);
  assert.deepEqual(r.take(), []);
  assert.deepEqual(r.up.view, { kind: 'found', version: '1.1.0 (5)', auto: true });
  assert.equal(r.up.says, 'AUTO');
  await r.up.heard(news(), 't', at('2026-12-31T03:59'), false); assert.deepEqual(r.take(), []);
  await r.up.heard(news(), 't', NIGHT, false);
  assert.deepEqual(r.take(), ['offer t', 'fetch', 'install false']);
  // the new app starts: it is the newest, and the file goes
  r.st.info!.code = 5;
  await r.up.heard(news(), 't', NIGHT, false);
  assert.deepEqual(r.take(), ['clear']); assert.equal(r.up.view.kind, 'idle');
});

test('tv update: the closed hours of the screen are as good as the night', async () => {
  const r = rig();
  await r.up.heard(news(), 't', NOON, true);
  assert.deepEqual(r.take(), ['offer t', 'fetch', 'install false']);
});

test('tv update: a TV that is off at night downloads after a day, and installs when it is next switched on', async () => {
  const r = rig();
  await r.up.heard(news(), 't', NOON, false);
  await r.up.heard(news(), 't', NOON + 23 * HOUR, false); assert.deepEqual(r.take(), []);
  await r.up.heard(news(), 't', NOON + 25 * HOUR, false);
  assert.deepEqual(r.take(), ['offer t', 'fetch'], 'not installed in the middle of the day');
  const next = rig({}, r.st.saved);
  next.st.disk = r.st.disk; next.st.now = 60e3;
  await next.up.heard(news(), 't', NOON + 44 * HOUR, false);
  assert.deepEqual(next.take(), ['offer t', 'install false']);
  // switched on with nothing downloaded yet, and within the first day: no large download while customers look
  const cold = rig(); cold.st.now = 60e3;
  await cold.up.heard(news(), 't', NOON, false);
  assert.deepEqual(cold.take(), ['offer t']);
});

test('tv update: an older TV, or one that may not open the app again, downloads but waits for a person', async () => {
  for (const change of [{ info: { silent: false } }, { open: false }, { info: { last: { code: 5, how: 'ASK' as const } } }]) {
    const r = rig(change.info ?? {}); if (change.open === false) r.st.open = false;
    await r.up.heard(news(), 't', NIGHT, false);
    assert.equal(r.up.says, 'HAND');
    assert.deepEqual(r.take(), ['offer t', 'fetch']);
    assert.deepEqual(r.up.view, { kind: 'found', version: '1.1.0 (5)', auto: false });
    // the person at the TV: the file is there already
    await r.up.update('t');
    assert.deepEqual(r.take(), ['offer t', 'install true']);
    assert.equal(r.up.view.kind, 'installing');
  }
  // an OK that an older version needed says nothing about this one
  const r = rig({ last: { code: 3, how: 'ASK' } });
  await r.up.heard(news(), 't', NOON, false);
  assert.equal(r.up.says, 'AUTO');
});

test('tv update: it gives up after three tries, and starts fresh with the next version', async () => {
  const r = rig({ last: { code: 5, how: 'FAILED' } });
  for (let n = 0; n < 6; n += 1) await r.up.heard(news(), 't', NIGHT + n * 300e3, false);
  assert.equal(r.take().filter((c) => c.startsWith('install')).length, 3);
  assert.equal(r.up.says, 'FAILED');
  r.st.code = 6;
  await r.up.heard(news(6), 't', NIGHT + HOUR, false);
  assert.equal(r.up.says, 'AUTO');
  assert.ok(r.take().includes('install false'));
});

test('tv update: a lost connection does not count as a try; a damaged file or a full TV does', async () => {
  const r = rig();
  r.st.fails = new TvError(0, 'offline');
  for (let n = 0; n < 5; n += 1) await r.up.heard(news(), 't', NIGHT + n * 60e3, false);
  assert.equal(r.st.saved!.tries, 0);
  for (const status of [422, 507, 422, 422]) { r.st.fails = new TvError(status, 'x'); await r.up.heard(news(), 't', NIGHT, false); }
  assert.equal(r.st.saved!.tries, 3);
  assert.ok(!r.take().some((c) => c.startsWith('install')));
});

test('tv update: a person searches, downloads with progress, and installs', async () => {
  const r = rig();
  await r.up.search('t'); assert.deepEqual(r.take(), [], 'not before Android was asked');
  await r.up.start();
  r.st.none = true; await r.up.search('t'); assert.equal(r.up.view.kind, 'newest');
  r.st.none = false; r.st.code = 4; await r.up.search('t'); assert.equal(r.up.view.kind, 'newest');
  r.st.offerFails = new TvError(0, 'offline'); await r.up.search('t'); assert.deepEqual(r.up.view, { kind: 'failed', why: 'offline' });
  r.st.offerFails = null; r.st.code = 5; await r.up.search('t'); assert.equal(r.up.view.kind, 'found');
  r.views.length = 0; r.take();
  await r.up.update('t');
  assert.deepEqual(r.take(), ['offer t', 'fetch', 'install true']);
  assert.deepEqual(r.views.filter((v) => v.kind === 'getting').map((v) => v.kind === 'getting' && v.percent), [0, 0, 33, 66]);
  // Android asked, and the person said no: the version is still offered
  r.st.info!.last = { code: 5, how: 'ASK' };
  await r.up.back(); assert.equal(r.up.view.kind, 'found');
  await r.up.update('t'); r.st.info!.last = { code: 5, how: 'FAILED' };
  await r.up.back(); assert.deepEqual(r.up.view, { kind: 'failed', why: 'other' });
  await r.up.search('t'); r.st.disk = null; r.st.fails = new TvError(507, 'x');
  await r.up.update('t'); assert.deepEqual(r.up.view, { kind: 'failed', why: 'room' });
});

test('tv update: a person who presses Update now during the download at night joins it', async () => {
  const r = rig();
  await r.up.start();
  let go = () => {}; r.st.hold = new Promise((ok) => { go = ok; });
  const night = r.up.heard(news(), 't', NIGHT, false);
  await new Promise((ok) => setImmediate(ok));
  const hand = r.up.update('t');
  await new Promise((ok) => setImmediate(ok));
  go(); await Promise.all([night, hand]);
  assert.deepEqual(r.take(), ['offer t', 'fetch', 'offer t', 'install true'], 'one download, one installation');
});

test('tv update: an unlinked TV stops the download, installs nothing and deletes the file', async () => {
  const r = rig();
  let go = () => {}; r.st.hold = new Promise((ok) => { go = ok; });
  const night = r.up.heard(news(), 't', NIGHT, false);
  await new Promise((ok) => setImmediate(ok));
  const cleared = r.up.clear();
  go(); await Promise.all([night, cleared]);
  assert.deepEqual(r.take(), ['offer t', 'fetch', 'clear']);
});

test('tv update: an answer with the wrong shape is no update', () => {
  const app = { code: 5, version: '1.1.0', key: 'ab'.repeat(16), size: 7, parts: 3, part_size: 3, sums: Array(3).fill('0'.repeat(64)) }; const urls = ['a', 'b', 'c'];
  assert.ok(checkOffer({ app, urls }).app);
  for (const bad of [{ key: '../../x' }, { parts: 2 }, { sums: [] }, { sums: ['', '', ''] }, { code: 0 }, { size: 0 }]) assert.equal(checkOffer({ app: { ...app, ...bad }, urls }).app, null);
  assert.equal(checkOffer({ app, urls: ['a'] }).app, null);
  assert.equal(checkOffer(null).app, null);
});
