import assert from 'node:assert/strict';
import test from 'node:test';
import { STATE_LABEL, base64Parts, base64Size, loginsText, moveItem, msDays, msMB, msNow, msSync, msWhy, mscRoute, pickScreens, screenState, splitDataUrl, titleOf } from '../src/lib/msc-core.ts';

test('menu screens: website links open the native screen for the administrator and marketing only', () => {
  assert.deepEqual(mscRoute('#/menu-screens?tab=files', 'MARKETING'), { pathname: '/msc', params: { tab: 'files' } });
  assert.deepEqual(mscRoute('#/menu-screens', 'ADMIN'), { pathname: '/msc', params: {} });
  assert.equal(mscRoute('#/menu-screens', 'CFO'), null);
  assert.deepEqual(mscRoute('#/menu-screens', 'BRANCH'), { pathname: '/msc/mine' }); // a branch account looks at its own screens
  assert.equal(mscRoute('#/instagram', 'ADMIN'), null);
});

test('menu screens: words, sizes and a screen’s state', () => {
  assert.equal(msMB(1048576 * 12.34), '12.3 MB');
  assert.equal(msMB(1048576 * 2), '2 MB');
  assert.deepEqual(msDays('0123456'), ['Every day']);
  assert.deepEqual(msDays('56'), ['Fri', 'Sat']);
  assert.equal(screenState({ active: 0, online: true, last_seen_at: 'x' }), 'off');
  assert.equal(screenState({ active: 1, online: true, last_seen_at: 'x' }), 'online');
  assert.equal(screenState({ active: 1, online: false, last_seen_at: 'x' }), 'offline');
  assert.equal(screenState({ active: 1, online: false, last_seen_at: null }), 'never');
  // the server's own word wins (it knows about a linked TV); every state has a label
  assert.equal(screenState({ active: 1, online: true, last_seen_at: 'x', state: 'warning' }), 'warning');
  assert.equal(screenState({ active: 1, online: false, last_seen_at: null, state: 'waiting' }), 'waiting');
  for (const k of ['off', 'never', 'waiting', 'online', 'warning', 'offline', 'closed'] as const) assert.ok(STATE_LABEL[k][0]);
  assert.deepEqual(msWhy({ warnings: ['PENDING', 'PROBLEM', 'STORAGE'], tv: { problem: 'DAMAGED' } }), ['A change has not reached the TV yet', 'A file arrived damaged', 'The TV is almost full']);
  assert.deepEqual(msWhy({ warnings: ['PROBLEM'], tv: { problem: 'SOMETHING_NEW' } }), ['The TV reported a problem with a file']);
  assert.deepEqual(msWhy({}), []);
  assert.deepEqual([msSync({ state: 'online', in_sync: true }), msSync({ state: 'warning', in_sync: false }), msSync({ state: 'online', in_sync: null }), msSync({ state: 'offline', in_sync: true }), msSync({})],
    ['In sync', 'Update pending', null, null, null]);
  assert.equal(titleOf('Main menu.v2.jpg'), 'Main menu.v2');
  assert.match(loginsText([{ branch_name: 'Alsaif', slot: 1, username: 'scr-alsaif-1', password: 'abc' }], { screen: 'Screen', user: 'Username', pass: 'Password' }), /Alsaif · Screen 1\nUsername: scr-alsaif-1\nPassword: abc/);
});

test('menu screens: the screens picker and the playlist order', () => {
  const sc = [{ id: 1, slot: 1, active: 1 }, { id: 2, slot: 2, active: 1 }, { id: 3, slot: 1, active: 1 }, { id: 4, slot: 1, active: 0 }];
  assert.deepEqual(pickScreens(sc, [], 'all'), [1, 2, 3]);
  assert.deepEqual(pickScreens(sc, [2], 1), [2, 1, 3]);
  assert.deepEqual(pickScreens(sc, [1, 2], 'none'), []);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 1), ['a', 'b', 'c']);
});

test('menu screens: a file is cut into whole base64 parts of the server’s size', () => {
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 10, 7);
  const b64 = bytes.toString('base64');
  assert.equal(base64Size(b64), bytes.length);
  const parts = base64Parts(b64, 3 * 1024 * 1024);
  assert.equal(parts.length, 2);
  assert.equal(Buffer.from(parts[0], 'base64').length, 3 * 1024 * 1024);
  assert.equal(Buffer.from(parts[1], 'base64').length, 10);
  assert.deepEqual(splitDataUrl('data:image/jpg;base64,QUJD'), { mime: 'image/jpeg', b64: 'QUJD' });
});

test('menu screens: what a screen plays now, and why', () => {
  assert.deepEqual(msNow({ now_playlist_name: 'Menu', closed_now: true }), { name: null, say: 'Closed hours (black screen)', why: null, whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: null }), { name: null, say: 'Nothing', why: null, whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: 'Ramadan list', now_from: 'campaign', now_campaign_name: 'Ramadan' }), { name: 'Ramadan list', say: null, why: 'Campaign', whyName: 'Ramadan' });
  assert.deepEqual(msNow({ now_playlist_name: 'Breakfast', now_from: 'slot' }), { name: 'Breakfast', say: null, why: 'From a time slot', whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: 'Menu', now_from: 'default' }), { name: 'Menu', say: null, why: 'The default playlist', whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: 'Menu', now_from: 'usual' }), { name: 'Menu', say: null, why: null, whyName: null });
  // an urgent message goes ahead of what would play, but a screen in its closed hours is black
  const urgent = { id: 3, kind: 'TEXT' as const, label: 'Closed today', ends_at: '2099-01-05T10:00:00.000Z' };
  assert.deepEqual(msNow({ now_playlist_name: 'Menu', now_from: 'urgent', now_urgent: urgent }), { name: 'Closed today', say: null, why: 'Urgent message', whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: null, now_urgent: { ...urgent, kind: 'MEDIA', label: 'Notice board' } }), { name: 'Notice board', say: null, why: 'Urgent message', whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: null, now_urgent: { ...urgent, kind: 'MEDIA', label: null } }), { name: null, say: 'A picture', why: 'Urgent message', whyName: null });
  assert.deepEqual(msNow({ now_playlist_name: 'Notice', now_urgent: { ...urgent, kind: 'PLAYLIST', label: 'Notice' } }), { name: 'Notice', say: null, why: 'Urgent message', whyName: null });
  assert.equal(msNow({ now_playlist_name: null, closed_now: true, now_urgent: urgent }).say, 'Closed hours (black screen)');
  // a server from before campaigns only says whether a time slot plays
  assert.equal(msNow({ now_playlist_name: 'Breakfast', now_from_slot: true }).why, 'From a time slot');
  assert.equal(msNow({ now_playlist_name: 'Menu', now_from_slot: false }).why, null);
});
