import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_SAVED, TvEngine, TvError, checkFeed, closedNow, downloadError, duePlaylist, fileName, fresh, noticeSize, problemOf, riyadhNow, screenLabel, showCode, slotMatches, tvModeOn, urgentNow, wordsLang } from '../src/lib/tv-core.ts';
import { MAX_SENT, PlayLog, type PlayLine } from '../src/lib/tv-plays.ts';
import type { TvDeps, TvFeed, TvMedia, TvSaved, TvView } from '../src/lib/tv-core.ts';

const media = (key: string, kind: 'IMAGE' | 'VIDEO' = 'IMAGE'): TvMedia => ({ kind, mime: kind === 'IMAGE' ? 'image/jpeg' : 'video/mp4', size: 10, parts: 1, key, sums: ['x'] });
const feedOf = (version: string, over: Partial<TvFeed> = {}): TvFeed => ({
  screen: { id: 1, slot: 1, name: 'Counter', branch_name: 'Alsaif', rotate: 0 }, playlist_id: 1, slots: [],
  playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 8 }, { media_id: 2, seconds: 8 }] } },
  media: { 1: media('aaaaaaaa1'), 2: media('bbbbbbbb2', 'VIDEO') }, version, ...over,
});
// Sunday 3 January 2027, 12:00 in Riyadh
const NOON = Date.parse('2027-01-03T09:00:00Z');

test('tv: Riyadh time, and which playlist is due', () => {
  assert.deepEqual(riyadhNow(Date.parse('2027-01-02T22:30:00Z')), { day: '2027-01-03', dow: 0, time: '01:30' });
  const slot = { id: 5, playlist_id: 2, days: '0', start_time: '11:00', end_time: '14:00', from_day: null, to_day: null };
  assert.equal(slotMatches(slot, riyadhNow(NOON)), true);
  assert.equal(slotMatches(slot, riyadhNow(NOON + 2 * 3600e3)), false); // 14:00 is the end
  assert.equal(slotMatches({ ...slot, days: '1' }, riyadhNow(NOON)), false);
  assert.equal(slotMatches({ ...slot, from_day: '2027-01-04' }, riyadhNow(NOON)), false);
  // past midnight: Saturday 22:00 to 02:00 still plays at 01:30 on Sunday
  const night = { ...slot, days: '6', start_time: '22:00', end_time: '02:00' };
  assert.equal(slotMatches(night, riyadhNow(Date.parse('2027-01-02T22:30:00Z'))), true);
  assert.equal(slotMatches(night, riyadhNow(Date.parse('2027-01-03T20:30:00Z'))), false); // Sunday 23:30
  const f = feedOf('v1', { slots: [slot, { ...slot, id: 9, playlist_id: 3 }], playlists: { 1: { name: 'Menu', items: [] }, 2: { name: 'Lunch', items: [] }, 3: { name: 'Offer', items: [] } } });
  assert.equal(duePlaylist(f, NOON), '3');            // the slot added last wins
  assert.equal(duePlaylist(f, NOON + 5 * 3600e3), '1'); // outside the slots: the usual playlist
  assert.equal(duePlaylist({ ...f, playlist_id: null }, NOON + 5 * 3600e3), null);
  assert.equal(duePlaylist(null, NOON), null);
});

test('tv: small helpers, and a broken feed is not played', () => {
  assert.equal(showCode('12345678'), '1234 5678');
  assert.equal(fileName(media('abcdefgh')), 'abcdefgh.jpg');
  assert.equal(fileName(media('abcdefgh', 'VIDEO')), 'abcdefgh.mp4');
  assert.equal(screenLabel({ id: 1, slot: 2, name: 'Drive', branch_name: 'Alsaif', rotate: 0 }), 'Alsaif · 2 · Drive');
  assert.equal(fresh('https://x/a.v?token=1', 5000), 'https://x/a.v?token=1&t=5');
  assert.equal(fresh('https://x/a.v', 5000), 'https://x/a.v?t=5');
  // a TV opens as a menu screen by itself; a phone or tablet only when somebody chose that; the choice is remembered
  assert.deepEqual([tvModeOn(null, true), tvModeOn(null, false), tvModeOn('0', true), tvModeOn('1', false)], [true, false, false, true]);
  assert.ok(checkFeed(feedOf('v1')));
  assert.equal(checkFeed(null), null);
  assert.equal(checkFeed({ ...feedOf('v1'), version: '' }), null);
  assert.equal(checkFeed({ ...feedOf('v1'), media: { 1: { ...media('../../etc') } } }), null); // a file name that could leave the TV's folder
  assert.equal(checkFeed({ ...feedOf('v1'), playlists: { 1: { name: 'x' } } }), null);
});

// ── a TV with a clock, a network and a disk the test controls ──
function rig(saved: TvSaved | null = null) {
  let now = NOON;
  let seq = 0;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  const calls: string[] = [];
  const beats: Record<string, string>[] = [];
  const disk = new Map<string, string>();
  const state = {
    saved: saved as TvSaved | null,
    serverFeed: feedOf('v1'),
    storage: false,               // the server has a file storage
    refuse: null as TvError | null,
    offline: false,
    linkAfter: 2,                 // pair checks until marketing has typed the code
    fetchFails: false,
    fetchError: null as TvError | null,   // a download that fails for a reason other than no internet
    freeMb: 5000 as number | null,
    asked: [] as { id: number; kind: string }[],   // what marketing asked this TV to do, not handed over yet
    plays: null as unknown,                        // the play log kept on the TV
    keepsPlays: true,                              // the ERP takes the play log
    cmdSeq: 0,                                     // the number in the version file
    canShoot: true, shotFails: false,
  };
  const logs: PlayLine[][] = [];                   // the play logs the ERP was sent
  const answers: { id: number; ok: boolean; note?: string; shot?: string }[] = [];
  let restarts = 0;
  const hand = () => ({ cmd_seq: state.cmdSeq, commands: state.asked.splice(0) as never });
  const guard = () => { if (state.offline) throw new TvError(0, 'offline'); if (state.refuse) throw state.refuse; };
  const deps: TvDeps = {
    now: () => now,
    later: (fn, ms) => { const t = { at: now + ms, fn, id: ++seq }; timers.push(t); return t; },
    cancel: (h) => { const i = timers.indexOf(h as typeof timers[0]); if (i >= 0) timers.splice(i, 1); },
    info: { model: 'TV', os: 'Android 12', app_version: '1.2.0' },
    get shot() { return state.canShoot ? async () => { calls.push('shot'); if (state.shotFails) throw new Error('no picture'); return 'SkZJRg=='; } : undefined; },
    log: { load: async () => state.plays, save: async (v) => { state.plays = JSON.parse(JSON.stringify(v)); } },
    restart: () => { restarts += 1; calls.push('restart'); },
    store: { load: async () => state.saved, save: async (s) => { state.saved = JSON.parse(JSON.stringify(s)); }, clear: async () => { state.saved = null; } },
    files: {
      have: async (m) => disk.get(m.key) ?? null,
      fetch: async (m, urls) => { calls.push(`fetch ${m.key} ${urls.length}`); if (state.fetchFails) throw new TvError(0, 'offline'); if (state.fetchError) throw state.fetchError; disk.set(m.key, `file:///tv/${m.key}`); return disk.get(m.key)!; },
      drop: async (m) => { calls.push(`drop ${m.key}`); disk.delete(m.key); },
      freeMb: () => state.freeMb,
      tidy: async (keep) => { calls.push(`tidy ${keep.length}`); for (const k of [...disk.keys()]) if (!keep.some((m) => m.key === k)) disk.delete(k); },
    },
    net: {
      pairStart: async () => { calls.push('pairStart'); if (state.offline) throw new TvError(0, 'offline'); return { code: '12345678', key: 'k'.repeat(64), expires_in: 900, check_seconds: 5 }; },
      pairCheck: async () => {
        calls.push('pairCheck'); guard();
        state.linkAfter -= 1;
        return state.linkAfter > 0 ? { waiting: true, expires_in: 800, check_seconds: 5 } : { linked: true, token: 't'.repeat(64), screen: state.serverFeed.screen };
      },
      beat: async (_t, q, plays) => {
        calls.push(`beat ${q.playing}|${q.version}`); beats.push({ ...q }); guard();
        if (plays) logs.push(JSON.parse(JSON.stringify(plays)));
        return { screen: state.serverFeed.screen, version: state.serverFeed.version, poll_seconds: 60, beat_seconds: 300,
          feed_url: state.storage ? 'https://store/feeds/k.json?token=a' : null, version_url: state.storage ? 'https://store/feeds/k.v?token=a' : null,
          server_time: new Date(now + 7000).toISOString(), ...hand(), ...(plays && state.keepsPlays ? { plays_ok: true } : {}) };
      },
      feed: async () => { calls.push('feed'); guard(); return state.storage ? state.serverFeed : { ...state.serverFeed, ...hand() }; },
      done: async (_t, id, r) => { calls.push(`done ${id}`); guard(); answers.push({ id, ...r }); return { ok: true }; },
      links: async (_t, keys) => { calls.push(`links ${keys.join(',')}`); guard(); return { links: Object.fromEntries(keys.map((k) => [k, [`/api/tv/media/${k}/0`]])), expires_in: 3600 }; },
      text: async (url) => { calls.push(`text ${url.split('?')[0]}`); if (state.offline) throw new TvError(0, 'offline'); return `${state.serverFeed.version} ${state.cmdSeq}`; },
      json: async (url) => { calls.push(`json ${url.split('?')[0]}`); if (state.offline) throw new TvError(0, 'offline'); return state.serverFeed; },
    },
  };
  const tv = new TvEngine(deps);
  const views: TvView[] = [];
  tv.subscribe((v) => views.push(v));
  const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise<void>((r) => setImmediate(r)); };
  // lets the clock run: every timer that falls due fires in order
  const run = async (ms: number) => {
    const until = now + ms;
    await settle();
    for (;;) {
      const due = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      now = Math.max(now, due.at);
      due.fn();
      await settle();
    }
    now = until;
  };
  return { deps, tv, state, calls, beats, logs, disk, views, run, settle, answers, get restarts() { return restarts; }, get now() { return now; } };
}
const playing = (v: TvView) => (v.kind === 'playing' ? v.media.key : v.kind === 'idle' ? v.why : v.kind === 'text' ? `text ${v.title}` : `pairing ${v.code}`);

test('tv: a new TV shows a code, is linked, downloads its files and plays', async () => {
  const r = rig();
  await r.tv.start(); await r.settle();
  assert.deepEqual(r.tv.view, { kind: 'pairing', code: '12345678', problem: null });
  assert.equal(r.state.saved?.pairKey, 'k'.repeat(64));
  await r.run(5000);  // first check: still waiting
  assert.equal(r.tv.view.kind, 'pairing');
  await r.run(5000);  // marketing typed the code
  assert.equal(r.state.saved?.token, 't'.repeat(64));
  assert.equal(r.state.saved?.pairKey, null);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  assert.deepEqual(r.calls.filter((c) => /^(links|fetch)/.test(c)), ['links aaaaaaaa1,bbbbbbbb2', 'fetch aaaaaaaa1 1', 'fetch bbbbbbbb2 1']);
  assert.equal(r.state.saved?.feed?.version, 'v1');
  assert.equal(r.state.saved?.clockOffset, 7000); // the TV's clock is 7 seconds behind the server
  // the picture stays 8 seconds, then the video plays until the screen says it has ended
  await r.run(8000);
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  const turn = r.tv.view.kind === 'playing' ? r.tv.view.turn : 0;
  await r.run(60e3);
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  r.tv.videoEnded(turn - 1); // an old report changes nothing
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  r.tv.videoEnded(turn);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.tv.stop();
});

test('tv: with no internet at start, a linked TV plays what it kept, and goes on', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1'); r.disk.set('bbbbbbbb2', 'file:///tv/bbbbbbbb2');
  r.state.offline = true;
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  await r.run(10 * 60e3);
  assert.equal(r.tv.view.kind, 'playing');
  assert.equal(r.calls.some((c) => c.startsWith('fetch')), false);
  assert.equal(r.state.saved?.token, 't'.repeat(64)); // being offline never unlinks a TV
  r.tv.stop();
});

test('tv: a change is picked up from the file storage, and plays only when its files are on the TV', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1'); r.disk.set('bbbbbbbb2', 'file:///tv/bbbbbbbb2');
  r.state.storage = true;
  await r.tv.start(); await r.settle();
  assert.equal(r.state.saved?.versionUrl, 'https://store/feeds/k.v?token=a');
  // marketing changes the playlist: one new picture, the video is gone
  r.state.serverFeed = feedOf('v2', { playlists: { 1: { name: 'Menu', items: [{ media_id: 3, seconds: 5 }] } }, media: { 3: media('cccccccc3') } });
  r.state.fetchFails = true;
  r.calls.length = 0;
  await r.run(60e3);
  assert.deepEqual(r.calls.filter((c) => /^(text|json|feed|beat)/.test(c)), ['text https://store/feeds/k.v', 'json https://store/feeds/k.json']); // no call to the ERP
  assert.equal(r.state.saved?.feed?.version, 'v1');  // the file did not arrive: the old content goes on
  assert.equal(r.tv.view.kind, 'playing');
  r.state.fetchFails = false;
  await r.run(60e3);
  assert.equal(r.state.saved?.feed?.version, 'v2');
  assert.equal(playing(r.tv.view), 'cccccccc3');
  assert.deepEqual([...r.disk.keys()], ['cccccccc3']); // what is no longer played is deleted
  // the report every 5 minutes says what is playing and which version the TV has
  r.calls.length = 0;
  await r.run(5 * 60e3);
  assert.ok(r.calls.includes('beat Menu|v2'));
  r.tv.stop();
});

test('tv: without a file storage the feed comes from the ERP every minute', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64) });
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.state.serverFeed = feedOf('v2', { playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 5 }] } }, media: { 1: media('aaaaaaaa1') } });
  r.calls.length = 0;
  await r.run(60e3);
  assert.ok(r.calls.includes('feed'));
  assert.equal(r.calls.some((c) => c.startsWith('fetch')), false); // the picture is already on the TV
  assert.equal(r.state.saved?.feed?.version, 'v2');
  r.tv.stop();
});

test('tv: a time slot switches the playlist on time, from the corrected clock, with no internet', async () => {
  const slot = { id: 5, playlist_id: 2, days: '0', start_time: '12:10', end_time: '12:20', from_day: null, to_day: null };
  const f = feedOf('v1', { slots: [slot], playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 3600 }] }, 2: { name: 'Lunch', items: [{ media_id: 2, seconds: 3600 }] } } });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: f, clockOffset: 5 * 60e3 }); // the TV's clock is 5 minutes slow
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1'); r.disk.set('bbbbbbbb2', 'file:///tv/bbbbbbbb2');
  r.state.offline = true;
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1'); // 12:05 real time
  await r.run(5 * 60e3 + 30e3);                  // 12:10:30
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  assert.equal(r.tv.playingLabel(), 'Lunch');
  await r.run(10 * 60e3);                        // 12:20:30
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.tv.stop();
});

test('tv: switched off, switched on again, and unlinked', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1'); r.disk.set('bbbbbbbb2', 'file:///tv/bbbbbbbb2');
  await r.tv.start(); await r.settle();
  assert.equal(r.tv.view.kind, 'playing');
  r.state.refuse = new TvError(403, 'This screen is switched off', 'OFF');
  await r.run(5 * 60e3);
  assert.deepEqual(playing(r.tv.view), 'off');
  assert.equal(r.state.saved?.token, 't'.repeat(64));
  r.state.refuse = null;
  await r.run(5 * 60e3);
  assert.equal(r.tv.view.kind, 'playing');
  // marketing unlinks the TV: it forgets its key and its files, and shows a new code
  r.state.refuse = new TvError(401, 'This TV is not linked', 'UNLINKED');
  r.state.linkAfter = 99;
  await r.run(5 * 60e3);
  assert.equal(r.tv.view.kind, 'pairing');
  assert.equal(r.state.saved?.token, null);
  assert.equal(r.disk.size, 0);
  r.tv.stop();
});

test('tv: a server fault or a lost connection never unlinks or stops a TV', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1'); r.disk.set('bbbbbbbb2', 'file:///tv/bbbbbbbb2');
  await r.tv.start(); await r.settle();
  r.state.refuse = new TvError(500, 'Server error');
  await r.run(10 * 60e3);
  assert.equal(r.tv.view.kind, 'playing');
  r.state.refuse = new TvError(401, 'Please sign in'); // a refusal that does not say the TV was unlinked
  await r.run(10 * 60e3);
  assert.equal(r.tv.view.kind, 'playing');
  assert.equal(r.state.saved?.token, 't'.repeat(64));
  r.tv.stop();
});

test('tv: no internet while pairing shows it and tries again; a picture that cannot be shown is skipped', async () => {
  const r = rig();
  r.state.offline = true;
  await r.tv.start(); await r.settle();
  assert.deepEqual(r.tv.view, { kind: 'pairing', code: null, problem: 'offline' });
  r.state.offline = false;
  await r.run(10e3);
  assert.deepEqual(r.tv.view, { kind: 'pairing', code: '12345678', problem: null });
  await r.run(10e3);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  const turn = r.tv.view.kind === 'playing' ? r.tv.view.turn : 0;
  r.calls.length = 0;
  r.tv.mediaFailed(turn);
  await r.run(2000);
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  assert.deepEqual(r.calls.filter((c) => /^(drop|fetch)/.test(c)), ['drop aaaaaaaa1', 'fetch aaaaaaaa1 1']); // fetched once more
  r.tv.videoEnded(r.tv.view.kind === 'playing' ? r.tv.view.turn : 0);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  // it fails again: this TV cannot show it, so it is left out and not fetched a third time
  r.calls.length = 0;
  r.tv.mediaFailed(r.tv.view.kind === 'playing' ? r.tv.view.turn : 0);
  await r.run(2000);
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  r.tv.videoEnded(r.tv.view.kind === 'playing' ? r.tv.view.turn : 0);
  assert.equal(playing(r.tv.view), 'bbbbbbbb2');
  assert.equal(r.calls.some((c) => c.startsWith('fetch')), false);
  // leaving TV mode forgets the link on this device
  await r.tv.leave();
  assert.equal(r.state.saved, null);
  assert.equal(r.disk.size, 0);
});

test('tv: kept content whose files are gone is fetched again as soon as the internet is back', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') }); // the feed is remembered, the disk is empty
  r.state.offline = true;
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'loading');
  r.state.offline = false;
  await r.run(5 * 60e3);
  assert.equal(playing(r.tv.view).length, 9); // playing one of the two files
  assert.equal(r.disk.size, 2);
  r.tv.stop();
});

test('tv: a screen with nothing to play says so, and plays as soon as there is something', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64) });
  r.state.serverFeed = feedOf('v0', { playlist_id: null, playlists: {}, media: {} });
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'empty');
  r.state.serverFeed = feedOf('v1');
  await r.run(60e3);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.tv.stop();
});

test('tv: each report says how the TV is doing: running time, free room, files on the TV, and what went wrong', async () => {
  assert.deepEqual([problemOf(new TvError(507, 'x')), problemOf(new TvError(422, 'x')), problemOf(new TvError(404, 'x')), problemOf(new TvError(500, 'x'))], ['NO_ROOM', 'DAMAGED', 'MISSING', 'DOWNLOAD']);
  // no internet, and the ERP refusing this TV, are not problems with a file
  assert.deepEqual([problemOf(new TvError(0, 'x')), problemOf(new TvError(401, 'x', 'UNLINKED')), problemOf(new TvError(403, 'x', 'OFF')), problemOf(new Error('x'))], ['', '', '', '']);

  const linked: TvSaved = { ...EMPTY_SAVED, token: 't'.repeat(64) };
  const r = rig(linked);
  r.state.fetchError = new TvError(507, 'The TV has no room for this file');
  r.state.freeMb = 12;
  await r.tv.start(); await r.settle();
  // the first report goes out before anything is known about the files
  assert.deepEqual({ ...r.beats[0], playing: undefined, version: undefined, app_version: undefined }, { playing: undefined, version: undefined, app_version: undefined, up: '0', free: '12', ready: '0', total: '0', problem: '' });
  assert.equal(r.tv.view.kind, 'idle');
  // five minutes on: no file arrived, and the TV says why
  await r.run(300e3);
  let h = r.beats.at(-1)!;
  assert.deepEqual([h.up, h.free, h.ready, h.total, h.problem, h.version], ['300', '12', '0', '2', 'NO_ROOM', '']);

  // room was made: the files arrive, and the next report says all is well
  r.state.fetchError = null; r.state.freeMb = 4000;
  await r.run(300e3);
  h = r.beats.at(-1)!;
  assert.deepEqual([h.up, h.free, h.ready, h.total, h.problem, h.version], ['600', '4000', '2', '2', '', 'v1']);

  // a file this TV cannot show at all (twice) is said too, until the content changes
  for (let i = 0; i < 2; i += 1) {
    while (playing(r.tv.view) !== 'aaaaaaaa1') await r.run(1000);
    r.tv.mediaFailed(r.tv.view.kind === 'playing' ? r.tv.view.turn : 0);
    await r.run(2000);
  }
  assert.equal(r.tv.health().problem, 'CANNOT_SHOW');
  r.state.serverFeed = feedOf('v2');
  await r.run(300e3);
  assert.equal(r.tv.health().problem, '');
  assert.equal(r.beats.at(-1)!.version, 'v2');

  // a TV that does not tell its free room leaves it out
  r.state.freeMb = null;
  assert.equal(r.tv.health().free, '');
});

test('tv: asked from Menu Screens, the TV reports within its next look and does what was asked', async () => {
  const r = rig();
  r.state.storage = true; r.state.linkAfter = 1;
  await r.tv.start(); await r.settle();
  await r.run(6e3);
  assert.equal(playing(r.tv.current()), 'aaaaaaaa1');
  await r.run(61e3);
  const beatsBefore = r.beats.length;
  // nothing asked: the minute's look at the version file does not call the ERP
  await r.run(60e3);
  assert.equal(r.beats.length, beatsBefore);

  // marketing asks for a picture: the number in the file moves, the TV reports at once and answers with the picture
  r.state.asked.push({ id: 7, kind: 'SHOT' }); r.state.cmdSeq = 1;
  await r.run(60e3);
  assert.equal(r.beats.length, beatsBefore + 1, 'one report, right after the look');
  assert.deepEqual(r.answers, [{ id: 7, ok: true, shot: 'SkZJRg==' }]);
  await r.run(120e3);
  assert.equal(r.beats.length, beatsBefore + 1, 'and not again for the same number');

  // read the content again: every file is looked at on the TV itself, and a missing one comes again
  r.disk.delete('bbbbbbbb2');
  r.calls.length = 0;
  r.state.asked.push({ id: 8, kind: 'SYNC' }); r.state.cmdSeq = 2;
  await r.run(60e3);
  assert.ok(r.calls.includes('fetch bbbbbbbb2 1'), 'the file that was gone is downloaded again');
  assert.ok(!r.calls.includes('fetch aaaaaaaa1 1'), 'a file that is there is not');
  assert.deepEqual(r.answers.at(-1), { id: 8, ok: true });
  assert.notEqual(playing(r.tv.current()), 'loading', 'the screen went on playing meanwhile');

  // clear: every kept file is deleted and downloaded again
  r.calls.length = 0;
  r.state.asked.push({ id: 9, kind: 'CLEAR' }); r.state.cmdSeq = 3;
  await r.run(60e3);
  assert.ok(r.calls.includes('tidy 0'));
  assert.ok(r.calls.includes('fetch aaaaaaaa1 1') && r.calls.includes('fetch bbbbbbbb2 1'));
  assert.deepEqual(r.answers.at(-1), { id: 9, ok: true });
  assert.ok(['aaaaaaaa1', 'bbbbbbbb2'].includes(playing(r.tv.current())), 'and it plays again');

  // start the player again: the answer goes out first
  r.calls.length = 0;
  r.state.asked.push({ id: 10, kind: 'RESTART' }); r.state.cmdSeq = 4;
  await r.run(60e3);
  assert.equal(r.restarts, 1);
  assert.ok(r.calls.indexOf('done 10') >= 0 && r.calls.indexOf('done 10') < r.calls.indexOf('restart'));
  assert.deepEqual(r.answers.at(-1), { id: 10, ok: true });
});

test('tv: a request this device cannot do, or that fails, is answered so', async () => {
  const r = rig();
  r.state.linkAfter = 1; // no file storage: the TV reads its feed from the ERP every minute, and requests come with it
  await r.tv.start(); await r.settle();
  await r.run(6e3);
  r.state.canShoot = false;
  r.state.asked.push({ id: 1, kind: 'SHOT' }, { id: 2, kind: 'DANCE' });
  await r.run(60e3);
  assert.deepEqual(r.answers, [{ id: 1, ok: false, note: 'NOT_SUPPORTED' }, { id: 2, ok: false, note: 'NOT_SUPPORTED' }]);
  r.state.canShoot = true; r.state.shotFails = true;
  r.state.asked.push({ id: 3, kind: 'SHOT' });
  await r.run(60e3);
  assert.deepEqual(r.answers.at(-1), { id: 3, ok: false, note: 'ERROR' });
  assert.equal(r.tv.current().kind, 'playing');
});

test('tv: a download the server refused is told to the ERP; a lost connection is not', () => {
  // the words of expo-file-system 58: Android, then the two an iPhone uses
  const said = (text: string) => downloadError(new Error(text));
  assert.equal(said('Unable to download a file: HTTP 404').status, 404);
  assert.equal(said('server returned HTTP 400').status, 400);
  assert.equal(said('response has status 503').status, 503);
  assert.deepEqual([problemOf(said('Unable to download a file: HTTP 404')), problemOf(said('Unable to download a file: HTTP 400')), problemOf(said('response has status 500'))], ['MISSING', 'DOWNLOAD', 'DOWNLOAD']);
  // no answer at all is no internet: nothing is reported, and the TV tries again
  for (const lost of ['Unable to download a file: Unable to resolve host "x.supabase.co": No address associated with hostname', 'Unable to download a file: timeout', 'The Internet connection appears to be offline.', 'Unable to download a file: Download failed']) {
    assert.equal(said(lost).offline, true, lost);
    assert.equal(problemOf(said(lost)), '');
  }
  assert.equal(downloadError(null).offline, true);
  assert.equal(said('Unable to download a file: HTTP 200').offline, true, 'only a refusal counts');
});

test('tv: a screen turned by marketing shows its one picture the new way up', async () => {
  const one = (version: string, rotate: number) => feedOf(version, { screen: { id: 1, slot: 1, name: 'Counter', branch_name: 'Alsaif', rotate },
    playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 8 }] } }, media: { 1: media('aaaaaaaa1') } });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: one('v1', 0) });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1');
  r.state.serverFeed = one('v1', 0);
  await r.tv.start(); await r.settle();
  assert.equal(r.tv.view.kind === 'playing' && r.tv.view.rotate, 0);
  const turn = r.tv.view.kind === 'playing' ? r.tv.view.turn : 0;
  await r.run(30e3);
  assert.equal(r.tv.view.kind === 'playing' && r.tv.view.turn, turn, 'the same picture is not started over while nothing changes');
  r.state.serverFeed = one('v2', 90);
  await r.run(6 * 60e3);
  assert.equal(r.state.saved?.feed?.version, 'v2');
  assert.equal(r.tv.view.kind === 'playing' && r.tv.view.rotate, 90);
  r.tv.stop();
});

test('tv: unlinked on the TV and linked again, it fetches its files again before it plays', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1'); r.disk.set('bbbbbbbb2', 'file:///tv/bbbbbbbb2');
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  await r.tv.leave();
  assert.equal(r.disk.size, 0);
  r.calls.length = 0;
  r.state.linkAfter = 1;
  await r.tv.start(); await r.run(10e3);
  assert.deepEqual(r.calls.filter((c) => c.startsWith('fetch')), ['fetch aaaaaaaa1 1', 'fetch bbbbbbbb2 1']);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  assert.equal(r.tv.view.kind === 'playing' && r.tv.view.uri, 'file:///tv/aaaaaaaa1');
  r.tv.stop();
});

test('tv: a campaign plays ahead of a time slot, the higher priority first, and nothing plays in the closed hours', () => {
  const slot = { id: 5, playlist_id: 2, days: '0123456', start_time: '11:00', end_time: '14:00', from_day: null, to_day: null };
  const lists = { 1: { name: 'Menu', items: [] }, 2: { name: 'Lunch', items: [] }, 3: { name: 'Offer', items: [] }, 4: { name: 'Big offer', items: [] } };
  const low = { ...slot, id: 900, rank: 1, playlist_id: 3, start_time: '00:00', end_time: '24:00' };
  const high = { ...slot, id: 800, rank: 3, playlist_id: 4, start_time: '12:00', end_time: '13:00' };
  const f = feedOf('v1', { slots: [slot, low, high], playlists: lists });
  assert.equal(duePlaylist(f, NOON), '4');               // the higher priority, though it was added first
  assert.equal(duePlaylist(f, NOON + 3600e3), '3');      // 13:00: the other campaign, ahead of the time slot
  assert.equal(duePlaylist({ ...f, slots: [slot, { ...low, from_day: '2027-01-04' }] }, NOON), '2'); // a campaign that starts tomorrow
  assert.equal(duePlaylist({ ...f, slots: [slot, { ...low, playlist_id: 99 }] }, NOON), '2');        // its playlist is not in the feed
  // closed from 23:00 to 08:00, every day
  const shut = { ...f, closed: { start_time: '23:00', end_time: '08:00' } };
  assert.equal(closedNow(shut, NOON), false);
  assert.equal(duePlaylist(shut, NOON), '4');
  assert.equal(closedNow(shut, NOON + 11 * 3600e3), true);  // 23:00
  assert.equal(duePlaylist(shut, NOON + 11 * 3600e3), null);
  assert.equal(closedNow(shut, NOON + 19.5 * 3600e3), true); // 07:30 the next morning
  assert.equal(closedNow(shut, NOON + 20 * 3600e3), false);  // 08:00
  assert.equal(closedNow({ ...f, closed: { start_time: '09:00', end_time: '09:00' } }, NOON), false); // the same time twice is no closed hours
  assert.equal(closedNow({ ...f, closed: null }, NOON), false);
});

test('tv: in the closed hours the screen is black, keeps reporting, and plays again when they end', async () => {
  const f = feedOf('v1', { closed: { start_time: '12:10', end_time: '12:20' }, playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 3600 }] } } });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: f });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1');
  r.state.serverFeed = f;
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  const before = r.beats.length;
  await r.run(10 * 60e3 + 30e3);                 // 12:10:30
  assert.equal(playing(r.tv.view), 'closed');
  assert.ok(r.disk.has('aaaaaaaa1'));            // the files stay on the TV
  await r.run(6 * 60e3);                         // 12:16:30, one report later
  assert.ok(r.beats.length > before);
  assert.equal(playing(r.tv.view), 'closed');
  await r.run(4 * 60e3);                         // 12:20:30
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.tv.stop();
});

test('tv: an urgent message goes ahead of everything until its end time, but not into the closed hours', () => {
  const lists = { 1: { name: 'Menu', items: [] }, 3: { name: 'Offer', items: [] }, 7: { name: 'Notice', items: [] }, u9: { name: 'Urgent message', items: [] } };
  const offer = { id: 900, rank: 3, playlist_id: 3, days: '0123456', start_time: '00:00', end_time: '24:00', from_day: null, to_day: null };
  const until = new Date(NOON + 30 * 60e3).toISOString();
  const f = feedOf('v1', { slots: [offer], playlists: lists });
  assert.equal(duePlaylist(f, NOON), '3');
  assert.equal(duePlaylist({ ...f, urgent: { id: 9, until, playlist: '7' } }, NOON), '7');             // a playlist
  assert.equal(duePlaylist({ ...f, urgent: { id: 9, until, playlist: 'u9' } }, NOON), 'u9');           // a picture, as a playlist of one
  assert.equal(duePlaylist({ ...f, urgent: { id: 9, until, title: 'Closed today', body: '' } }, NOON), 'u9'); // a text has a key of its own
  assert.equal(duePlaylist({ ...f, urgent: { id: 9, until, playlist: '7' } }, NOON + 30 * 60e3), '3'); // over at its end time
  assert.equal(urgentNow({ ...f, urgent: { id: 9, until, playlist: '55' } }, NOON), null);              // its playlist is not in the feed
  assert.equal(urgentNow({ ...f, urgent: { id: 9, until, title: '', body: '' } }, NOON), null);         // nothing to show
  assert.equal(urgentNow({ ...f, urgent: { id: 9, until: 'soon', title: 'x' } }, NOON), null);          // no end time that can be read
  assert.equal(urgentNow({ ...f, urgent: null }, NOON), null);
  const shut = { ...f, closed: { start_time: '11:00', end_time: '13:00' }, urgent: { id: 9, until, title: 'Closed today' } };
  assert.equal(urgentNow(shut, NOON), null);
  assert.equal(duePlaylist(shut, NOON), null);
});

test('tv: an urgent text shows at once, is what the TV reports, and gives way at its end time with no internet', async () => {
  const menu = { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 3600 }] } };
  const f = feedOf('v2', { playlists: menu, urgent: { id: 4, until: new Date(NOON + 10 * 60e3).toISOString(), title: 'Closed today', body: 'We open again tomorrow' } });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1', { playlists: menu }) });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1');
  r.state.serverFeed = feedOf('v1', { playlists: menu });
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.state.serverFeed = f;                       // marketing sends the message
  await r.run(61e3);                            // the next look
  assert.deepEqual(r.tv.view.kind === 'text' && [r.tv.view.title, r.tv.view.body, r.tv.view.rotate], ['Closed today', 'We open again tomorrow', 0]);
  assert.equal(r.tv.playingLabel(), 'Closed today');
  const shown = r.views.length;
  await r.run(4 * 60e3);
  assert.equal(r.views.filter((v, i) => i >= shown && v.kind === 'text').length, 0, 'it is not drawn again while it stays');
  assert.ok(r.beats.some((b) => b.playing === 'Closed today'));
  r.state.offline = true;
  await r.run(6 * 60e3);                        // past its end time (the TV follows the server's clock)
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  assert.equal(r.tv.playingLabel(), 'Menu');
  r.tv.stop();
});

test('tv: an urgent picture is fetched first and then plays; a screen in its closed hours stays black', async () => {
  const menu = { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 3600 }] } };
  const until = new Date(NOON + 30 * 60e3).toISOString();
  const withPic = (over: Partial<TvFeed> = {}) => feedOf('v2', { playlists: { ...menu, u6: { name: 'Urgent message', items: [{ media_id: 9, seconds: 3600 }] } },
    media: { 1: media('aaaaaaaa1'), 9: media('cccccccc9') }, urgent: { id: 6, until, playlist: 'u6' }, ...over });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1', { playlists: menu }) });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1');
  r.state.serverFeed = feedOf('v1', { playlists: menu });
  await r.tv.start(); await r.settle();
  r.state.serverFeed = withPic();
  await r.run(61e3);
  assert.ok(r.calls.includes('fetch cccccccc9 1'));
  assert.equal(playing(r.tv.view), 'cccccccc9');
  assert.equal(r.tv.playingLabel(), 'Urgent message');
  await r.run(30 * 60e3);                       // its time is over
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  r.tv.stop();

  const shut = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1', { playlists: menu }) });
  shut.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1');
  shut.state.serverFeed = withPic({ closed: { start_time: '11:00', end_time: '12:10' } });
  await shut.tv.start(); await shut.run(61e3);
  assert.equal(playing(shut.tv.view), 'closed');
  await shut.run(10 * 60e3);                    // 12:11, the closed hours are over and the message still runs
  assert.equal(playing(shut.tv.view), 'cccccccc9');
  shut.tv.stop();
});

test('tv: an urgent text is large, and a long one is drawn smaller so it fits, also on a screen standing up', () => {
  assert.deepEqual(noticeSize(1920, 1080, 'Closed today', 'We open again tomorrow'), { title: 108, body: 63, pad: 86, gap: 54 });
  const long = 'x'.repeat(400);
  for (const [w, h] of [[1920, 1080], [1080, 1920], [960, 540]]) {
    const s = noticeSize(w, h, 'x'.repeat(80), long);
    const rows = (n: number, size: number) => Math.ceil((n * size * 0.6) / (w - 2 * s.pad));
    assert.ok(rows(80, s.title) * s.title * 1.3 + rows(400, s.body) * s.body * 1.5 + 2 * s.gap <= (h - 2 * s.pad) * 1.02, `${w}x${h}`);
    assert.ok(s.body >= Math.min(w, h) * 0.03, 'still readable');
  }
  assert.equal(wordsLang('مغلق today'), 'ar');
  assert.equal(wordsLang('Closed'), 'en');
});

test('tv: every request handed over is done, also the ones beside a restart and the ones that come while another is being done', async () => {
  const r = rig();
  r.state.storage = true; r.state.linkAfter = 1;
  await r.tv.start(); await r.settle();
  await r.run(67e3);
  // a restart asked for first: the others are done before it, for the ERP hands each over only once
  r.state.asked.push({ id: 1, kind: 'RESTART' }, { id: 2, kind: 'SHOT' }, { id: 3, kind: 'SYNC' }); r.state.cmdSeq = 1;
  await r.run(60e3);
  assert.deepEqual(r.answers.map((a) => [a.id, a.ok]), [[2, true], [3, true], [1, true]]);
  assert.equal(r.restarts, 1);
  assert.equal(r.calls.at(-1), 'restart');

  // no file storage: reading the content again asks the ERP, and that answer may hold the next request
  const q = rig();
  q.state.linkAfter = 1;
  await q.tv.start(); await q.settle();
  await q.run(67e3);
  q.state.asked.push({ id: 5, kind: 'SYNC' });
  const feed = q.deps.net.feed;
  let n = 0;
  q.deps.net.feed = async (t, x) => { n += 1; if (n === 2) q.state.asked.push({ id: 6, kind: 'SHOT' }); return feed(t, x); };
  await q.run(60e3);
  assert.deepEqual(q.answers.map((a) => [a.id, a.ok]), [[5, true], [6, true]]);
});
test('tv: reading the content again, or clearing the files, says so when it did not work', async () => {
  const r = rig();
  r.state.storage = true; r.state.linkAfter = 1;
  await r.tv.start(); await r.settle();
  await r.run(67e3);
  r.state.fetchFails = true;
  r.state.asked.push({ id: 1, kind: 'SYNC' }); r.state.cmdSeq = 1;
  await r.run(60e3);
  assert.deepEqual(r.answers.at(-1), { id: 1, ok: true }, 'nothing was missing, so nothing had to come');
  r.state.asked.push({ id: 2, kind: 'CLEAR' }); r.state.cmdSeq = 2;
  await r.run(60e3);
  assert.deepEqual(r.answers.at(-1), { id: 2, ok: false, note: 'ERROR' });
  r.state.fetchFails = false;
  await r.run(121e3);
  assert.equal(playing(r.tv.current()) === 'loading', false, 'the files come again at a later look');
});

test('tv: started in its closed hours with a file missing and no internet, the screen is black, and says it is loading when they end', async () => {
  const f = feedOf('v1', { closed: { start_time: '11:00', end_time: '12:05' }, playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 3600 }] } } });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: f });
  r.state.serverFeed = f; r.state.fetchFails = true;
  const seen = new Set<string>();
  const look = () => { const v = r.tv.current(); seen.add(v.kind === 'idle' ? v.why : v.kind); };
  await r.tv.start(); await r.settle(); look();
  for (let i = 0; i < 8; i += 1) { await r.run(30e3); look(); }     // until 12:04
  assert.equal(seen.has('loading'), false, [...seen].join());
  assert.equal(playing(r.tv.current()), 'closed');
  await r.run(90e3);                                                // 12:05:30
  assert.equal(playing(r.tv.current()), 'loading');
  r.state.fetchFails = false;
  await r.run(3 * 60e3);
  assert.equal(playing(r.tv.current()), 'aaaaaaaa1');
  r.tv.stop();
});
test('tv: an urgent text, and stopping it, does not wait for files that will not come', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: feedOf('v1') });
  r.disk.set('aaaaaaaa1', 'file:///tv/aaaaaaaa1');
  r.state.serverFeed = feedOf('v1');
  await r.tv.start(); await r.settle();
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  const more = { 1: media('aaaaaaaa1'), 9: media('cccccccc9') };
  const urgent = { id: 4, until: new Date(NOON + 60 * 60e3).toISOString(), title: 'Closed today', body: '' };
  r.state.fetchFails = true;
  r.state.serverFeed = feedOf('v2', { media: more, urgent });
  await r.run(61e3);
  assert.equal(r.tv.view.kind, 'text');
  r.state.serverFeed = feedOf('v3', { media: more });   // marketing stops it
  await r.run(61e3);
  assert.equal(playing(r.tv.view), 'aaaaaaaa1');
  assert.ok(r.beats.every((b) => b.version !== 'v2' && b.version !== 'v3'), 'the new content is not reported before its files are there');
  r.state.fetchFails = false;
  r.state.serverFeed = feedOf('v4', { media: more, urgent });
  await r.run(61e3);
  assert.equal(r.tv.view.kind, 'text');
  r.tv.stop();
});
test('tv: started with a file missing and no internet, an urgent text still shows until its end time', async () => {
  const f = feedOf('v1', { urgent: { id: 4, until: new Date(NOON + 2 * 60e3).toISOString(), title: 'Closed today', body: '' } });
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64), feed: f });
  r.state.serverFeed = f; r.state.fetchFails = true;
  await r.tv.start(); await r.settle();
  assert.equal(r.tv.current().kind, 'text');
  await r.run(150e3);
  assert.equal(playing(r.tv.current()), 'loading');
  r.tv.stop();
});

// ── the play log ──
test('play log: counts what comes on and for how long, by day, and forgets a day once it was sent', () => {
  let t = NOON;
  const log = new PlayLog(() => t);
  const a = { p: 1, m: 11, c: 0, u: 0 }; const b = { p: 1, m: 12, c: 0, u: 0 };
  log.start(a); t += 8000; log.start(b); t += 5500; log.start(a); t += 8000; log.end(); t += 60e3; log.tick();
  assert.deepEqual(log.unsent().map((l) => [l.d, l.m, l.n, l.s]), [['2027-01-03', 11, 2, 16], ['2027-01-03', 12, 1, 5]]);
  assert.equal(log.unsent()[0].a, new Date(NOON).toISOString());
  assert.equal(log.unsent()[0].z, new Date(NOON + 21500).toISOString());
  // sent: nothing more to say until something is shown again; then the day's total, not the difference
  log.sent(log.unsent());
  assert.deepEqual(log.unsent(), []);
  log.start(b); t += 5000; log.end();
  assert.deepEqual(log.unsent().map((l) => [l.m, l.n, l.s]), [[12, 2, 10]]);
  // something shown while the report was on its way is not taken for sent
  const out = log.unsent();
  log.start(b); t += 3000; log.tick();
  log.sent(out);
  assert.deepEqual(log.unsent().map((l) => [l.m, l.n, l.s]), [[12, 3, 13]]);
  // a picture that could not be shown does not count
  log.start({ ...a, m: 13 }); log.failed();
  assert.equal(log.unsent().some((l) => l.m === 13), false);
  // the same picture stays: more time, not one more; for another reason (a campaign began) it is another line
  log.start(a); const n = log.unsent().find((l) => l.m === 11)!.n;
  t += 8000; log.stay(a); assert.equal(log.unsent().find((l) => l.m === 11)!.n, n);
  t += 8000; log.stay({ ...a, c: 4 }); assert.equal(log.unsent().find((l) => l.c === 4)!.n, 1);
  // over midnight (Riyadh): the new day has a line of its own
  log.end(); t = Date.parse('2027-01-03T20:59:30Z'); log.start(a);
  t += 20e3; log.tick(); t += 40e3; log.tick();
  assert.deepEqual(log.unsent().filter((l) => l.d === '2027-01-04').map((l) => [l.m, l.n, l.s]), [[11, 1, 40]]);
  log.sent(log.unsent());
  assert.deepEqual((log.save() as PlayLine[]).map((l) => l.d), ['2027-01-04']);
  // the device slept for hours: that is not time on the screen
  t += 5 * 3600e3; log.tick();
  assert.equal(log.unsent()[0].s, 100);
});
test('play log: a TV without internet for long keeps the newest lines and sends them in portions', () => {
  let t = NOON;
  const log = new PlayLog(() => t);
  for (let d = 0; d < 12; d += 1) { t = NOON + d * 864e5; for (let m = 1; m <= 100; m += 1) { log.start({ p: 1, m, c: 0, u: 0 }); t += 1000; } }
  log.end();
  const kept = log.save() as PlayLine[];
  assert.equal(kept.length, 1000);
  assert.equal(kept.some((l) => l.d <= '2027-01-04'), false, 'the oldest days went first');
  const again = new PlayLog(() => t);
  again.load(JSON.parse(JSON.stringify(kept)));
  again.load('broken'); again.load([null, { d: 'x' }]);
  let portions = 0; const all: PlayLine[] = [];
  for (let some = again.unsent(); some.length; some = again.unsent()) { portions += 1; assert.ok(some.length <= MAX_SENT); all.push(...some); again.sent(some); }
  assert.equal(portions, 5);
  assert.equal(new Set(all.map((l) => `${l.d} ${l.m}`)).size, 1000);
});

test('tv: what played goes with the report every quarter of an hour, by campaign, and survives a restart without internet', async () => {
  const camp = { id: 7, rank: 2, name: 'Ramadan', playlist_id: 2, days: '0123456', start_time: '12:20', end_time: '12:40', from_day: null, to_day: null };
  const f = feedOf('v1', { slots: [camp], playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 10 }, { media_id: 3, seconds: 10 }] }, 2: { name: 'Offer', items: [{ media_id: 3, seconds: 20 }] } },
    media: { 1: media('aaaaaaaa1'), 3: media('cccccccc3') } });
  const r = rig();
  r.state.serverFeed = f; r.state.linkAfter = 1; r.state.storage = true;
  await r.tv.start(); await r.settle();
  await r.run(10e3);
  assert.equal(r.logs.length, 0, 'nothing has played yet');
  await r.run(5 * 60e3);
  assert.equal(r.logs.length, 1);
  assert.deepEqual(r.logs[0].map((l) => [l.p, l.m, l.c, l.u]), [[1, 1, 0, 0], [1, 3, 0, 0]]);
  assert.ok(Math.abs(r.logs[0][0].s - 150) <= 10 && Math.abs(r.logs[0][0].n - 15) <= 1, JSON.stringify(r.logs[0][0]));
  await r.run(10 * 60e3);
  assert.equal(r.logs.length, 1, 'not with every report');
  // the ERP did not keep it (or its answer got lost): the same totals, grown, come with the next report
  r.state.keepsPlays = false;
  await r.run(5 * 60e3);
  assert.equal(r.logs.length, 2);
  await r.run(5 * 60e3);
  assert.equal(r.logs.length, 3);
  assert.ok(r.logs[2].some((l) => l.c === 7 && l.p === 2 && l.m === 3), 'the campaign is told apart from the usual playlist');
  // no internet, and the TV is started again: nothing of the day is lost
  r.state.offline = true; r.state.keepsPlays = true;
  await r.run(20 * 60e3);
  const before = (r.state.plays as PlayLine[]).find((l) => l.p === 1 && l.m === 1)!;
  r.tv.stop(); await r.settle();
  const tv2 = new TvEngine(r.deps);
  await tv2.start(); await r.settle();
  await r.run(6 * 60e3);
  r.state.offline = false;
  await r.run(6 * 60e3);
  const line = r.logs.at(-1)!.find((l) => l.p === 1 && l.m === 1)!;
  assert.ok(line.n > before.n && line.s > before.s, `${JSON.stringify(before)} ${JSON.stringify(line)}`);
  // unlinked: what it counted went with that link; linked again it counts from zero
  r.state.refuse = new TvError(401, 'x', 'UNLINKED');
  await r.run(6 * 60e3);
  assert.deepEqual(r.state.plays, []);
  tv2.stop();
});
test('tv: an urgent text is counted, and closed hours are not', async () => {
  const f = feedOf('v1', { closed: { start_time: '12:10', end_time: '12:30' }, urgent: { id: 4, until: new Date(NOON + 5 * 60e3).toISOString(), title: 'Closed today', body: '' },
    playlists: { 1: { name: 'Menu', items: [{ media_id: 1, seconds: 3600 }] } }, media: { 1: media('aaaaaaaa1') } });
  const r = rig();
  r.state.serverFeed = f; r.state.linkAfter = 1;
  await r.tv.start(); await r.settle();
  await r.run(26 * 60e3);
  const last = new Map(r.logs.flat().map((l) => [l.u ? 'text' : 'menu', l]));
  assert.equal(last.get('text')!.n, 1);
  assert.ok(Math.abs(last.get('text')!.s - 290) <= 25, JSON.stringify(last.get('text')));
  assert.equal(last.get('menu')!.n, 1);
  assert.ok(Math.abs(last.get('menu')!.s - 300) <= 30, JSON.stringify(last.get('menu')));
  r.tv.stop();
});

test('tv: the updater hears of the newest version with each report, and the report says how this TV updates', async () => {
  const r = rig({ ...EMPTY_SAVED, token: 't'.repeat(64) });
  const heard: unknown[] = []; let cleared = 0;
  const beat = r.deps.net.beat;
  r.deps.net.beat = async (...a) => ({ ...(await beat(...a)), app: { code: 7, version: '1.1.0' } });
  const updater = { says: null as string | null, heard: async (...a: unknown[]) => { heard.push(a); updater.says = 'AUTO'; throw new Error('must not matter'); }, clear: async () => { cleared += 1; } };
  r.deps.updater = updater;
  await r.tv.start(); await r.settle();
  assert.equal(r.beats[0].app, undefined);
  assert.deepEqual(heard[0], [{ code: 7, version: '1.1.0' }, 't'.repeat(64), r.now + 7000, false]);
  await r.run(300e3);
  assert.equal(r.beats[1].app, 'AUTO');
  assert.equal(r.tv.view.kind, 'playing');
  r.state.refuse = new TvError(401, 'x', 'UNLINKED');
  await r.run(300e3);
  assert.equal(cleared, 1);
  await r.tv.leave(); assert.equal(cleared, 2);
});
