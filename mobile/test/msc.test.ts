import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { hasArabic, translate } from '../src/lib/i18n.ts';
import { MSC_TABS, MS_BY, MS_CAMPAIGN_STATE, MS_CMD, MS_CMD_SURE, MS_PRIORITY, MS_URGENT_KIND, MS_URGENT_TIME, STATE_LABEL, base64Parts, base64Size, loginsText, moveItem, msCampaignMissing, msClosedMissing, msCode, msCommandSays, msDays, msHours, msMB, msOpenCommands, msPlayedOpen, msPlayedWhat, msRefusal, msRoom, msUrgentMissing, msUrgentWords, msNow, msSync, msWhy, mscRoute, pickScreens, screenState, splitDataUrl, titleOf } from '../src/lib/msc-core.ts';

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

test('menu screens: a group’s button adds its screens that are switched on', () => {
  const sc = [{ id: 1, slot: 1, active: 1 }, { id: 2, slot: 2, active: 1 }, { id: 3, slot: 1, active: 0 }];
  assert.deepEqual(pickScreens(sc, [1], [2, 3]), [1, 2]);
});

test('menu screens: linking a TV and its remote control', () => {
  assert.equal(msCode('1234 5678'), '12345678');
  assert.equal(msCode(' ١٢٣٤-٥٦٧٨ '), '12345678');
  assert.equal(msCode('۱۲۳۴۵۶۷۸'), '12345678');
  for (const bad of ['', '1234567', '123456789', '1234 567a']) assert.equal(msCode(bad), null);
  assert.deepEqual([msRoom(null), msRoom(512), msRoom(2048), msRoom(3277)], ['—', '512 MB', '2 GB', '3.2 GB']);
  assert.deepEqual(msCommandSays({ status: 'DONE', note: null }), { label: 'Done', tone: 'ok', why: null });
  assert.equal(msCommandSays({ status: 'FAILED', note: 'NO_ANSWER' }).why, 'The TV did not answer');
  assert.equal(msCommandSays({ status: 'FAILED', note: 'SOMETHING_NEW' }).why, 'It failed on the TV');
  assert.equal(msOpenCommands({ commands: [{ status: 'DONE' }, { status: 'SENT' }] }), true);
  assert.equal(msOpenCommands({ commands: [{ status: 'DONE' }, { status: 'FAILED' }] }), false);
  assert.equal(msOpenCommands(undefined), false);
  assert.deepEqual(Object.keys(MS_CMD_SURE), ['RESTART', 'CLEAR']); // only what interrupts the screen asks first
});

test('menu screens: what a campaign and an urgent message still need', () => {
  const c = { name: 'Ramadan', playlist_id: '1', days: '0123456', everywhere: false, group_ids: [], screen_ids: [4], start_time: '', end_time: '' };
  assert.equal(msCampaignMissing(c), null);
  assert.equal(msCampaignMissing({ ...c, screen_ids: [], group_ids: [2] }), null);
  assert.equal(msCampaignMissing({ ...c, screen_ids: [], everywhere: true }), null);
  assert.equal(msCampaignMissing({ ...c, name: ' ' }), 'Name is required');
  assert.equal(msCampaignMissing({ ...c, start_time: '18:00' }), 'Give both times, or leave both empty to play all day');
  assert.match(msCampaignMissing({ ...c, screen_ids: [] })!, /^Choose where the campaign plays/);
  const u = { kind: 'TEXT' as const, title: '', body: 'Closed today', media_id: '', playlist_id: '', everywhere: true, screen_ids: [] };
  assert.equal(msUrgentMissing(u), null);
  assert.equal(msUrgentMissing({ ...u, body: ' ' }), 'Write the message');
  assert.equal(msUrgentMissing({ ...u, kind: 'MEDIA' }), 'Choose a picture');
  assert.equal(msUrgentMissing({ ...u, everywhere: false }), 'Choose at least one screen');
  const row = { kind: 'TEXT' as const, title: 'Closed', body: 'Back at 5', media_title: null, playlist_name: null };
  assert.deepEqual(msUrgentWords(row), { name: 'Closed', more: 'Back at 5' });
  assert.deepEqual(msUrgentWords({ ...row, title: null }), { name: 'Back at 5', more: null });
  assert.equal(msUrgentWords({ ...row, title: null, body: 'x'.repeat(200) }).name.length, 141);
  assert.deepEqual(msUrgentWords({ ...row, kind: 'PLAYLIST', playlist_name: 'Offers' }), { name: 'Offers', more: null });
});

test('menu screens: the play log', () => {
  const r = { plays: 3, seconds: 90, screens: 1, first_at: null, last_at: null };
  assert.deepEqual([msHours(0), msHours(5), msHours(90), msHours(3600 * 26 + 60 * 5)], ['0:00', '0:01', '0:02', '26:05']);
  assert.deepEqual(msPlayedWhat({ ...r, kind: 'SLIDE', name: 'Offer' }, 'file'), { name: 'Offer', say: null, sub: 'Text slide' });
  assert.deepEqual(msPlayedWhat({ ...r, kind: 'USUAL' }, 'why'), { name: null, say: 'The usual playlists and time slots', sub: null });
  assert.deepEqual(msPlayedWhat({ ...r, kind: 'CAMPAIGN', name: '' }, 'why'), { name: null, say: 'A deleted campaign', sub: 'Campaign##screen' });
  // a line opens to its details: a file by screen, a screen or a day by file
  assert.deepEqual(msPlayedOpen({ ...r, media_id: 7 }, 'file'), { by: 'screen', q: { media_id: '7' } });
  assert.deepEqual(msPlayedOpen({ ...r, kind: 'TEXT', media_id: null, urgent_id: 4 }, 'file'), { by: 'screen', q: { urgent_id: '4' } });
  assert.deepEqual(msPlayedOpen({ ...r, kind: 'USUAL' }, 'why'), { by: 'screen', q: { usual: '1' } });
  assert.deepEqual(msPlayedOpen({ ...r, kind: 'CAMPAIGN', campaign_id: 2 }, 'why'), { by: 'screen', q: { campaign_id: '2' } });
  assert.deepEqual(msPlayedOpen({ ...r, screen_id: 9 }, 'screen'), { by: 'file', q: { screen_id: '9' } });
  assert.deepEqual(msPlayedOpen({ ...r, day: '2026-12-20' }, 'day'), { by: 'file', q: { from: '2026-12-20', to: '2026-12-20' } });
});

test('menu screens: every word kept in a list has Arabic', () => {
  const says = ['WAITING', 'SENT', 'DONE'].map((status) => msCommandSays({ status: status as 'DONE', note: null }).label);
  const why = ['NOT_PICKED_UP', 'NO_ANSWER', 'UNLINKED', 'NOT_SUPPORTED', 'BAD_PICTURE', 'ERROR'].map((note) => msCommandSays({ status: 'FAILED', note }).why!);
  const words = [...MSC_TABS, ...MS_CMD, ...MS_BY, ...MS_URGENT_KIND].map(([, l]) => l).concat(says, why, Object.values(MS_CMD_SURE), Object.values(MS_PRIORITY), Object.values(MS_URGENT_TIME),
    Object.values(MS_CAMPAIGN_STATE).map(([l]) => l), Object.values(STATE_LABEL).map(([l]) => l), ['Picture##screen', 'Video', 'Text slide', 'Urgent message', 'Campaign##screen', 'A deleted campaign', 'A message']);
  assert.deepEqual(words.filter((w) => !hasArabic(w)), []);
});

test('menu screens: closed hours need both times or none', () => {
  assert.equal(msClosedMissing('', ''), null);
  assert.equal(msClosedMissing('01:00', '06:00'), null);
  assert.ok(hasArabic(msClosedMissing('01:00', '')!) && msClosedMissing('', '06:00'));
});

test('menu screens: what the server answers when it refuses has Arabic', () => {
  const missing: string[] = [];
  for (const f of ['menuscreens', 'msplan', 'msurgent', 'msremote', 'msplays', 'mstv']) {
    const code = readFileSync(new URL(`../../spicymeal-wms/src/${f}.js`, import.meta.url), 'utf8');
    const limits = Object.fromEntries([...code.matchAll(/const (MAX_\w+) = (\d+)/g)].map((m) => [m[1], m[2]]));
    for (const m of code.matchAll(/(?:bad|conflict|notFound)\((?:'([^']*)'|`([^`]*)`)/g)) {
      const says = (m[1] ?? m[2]).replace(/\$\{(MAX_\w+)\}/g, (x, k: string) => limits[k] ?? x).replace('${alone.name}', '{name}');
      if (!hasArabic(says)) missing.push(says);
    }
  }
  // a field that is too long cannot be typed on the phone, a report comes from a TV, and the page asks for a picture only when there is one
  assert.deepEqual([...new Set(missing)].sort(), ['${field} is too long', 'Invalid report', 'No picture of this screen yet']);
  const r = msRefusal('The campaign "Ramadan 2027" plays only on this group. Change or delete the campaign first.');
  assert.match(translate('ar', r.phrase, r.vars), /«Ramadan 2027»/);
  assert.deepEqual(msRefusal('Screen not found'), { phrase: 'Screen not found', vars: {} });
});
