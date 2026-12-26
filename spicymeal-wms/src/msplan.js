'use strict';
// Menu screens, planning: groups of screens and campaigns.
//   - A group is a named set of screens ("Riyadh", "Drive-through screens"), to choose many screens with one click and to
//     aim a campaign at. A screen can be in several groups.
//   - A campaign plays one playlist on the screens it reaches (everywhere, some groups, some single screens) in its dates,
//     days and hours. It goes ahead of a screen's own time slots and usual playlist; of two campaigns at the same moment
//     the higher priority plays, and of two alike the one made last (the rule itself is in src/menuscreens.js).
// The minute job marks a campaign as ended the day after its last day, so the screens stop keeping its files.
const S = require('./services');
const { bad, notFound, conflict, id, audit, now } = S;
const MS = require('./menuscreens');
const { TIME, riyadhNow, slotMatches } = require('./mstime');

const MAX_GROUPS = 50;
const MAX_CAMPAIGNS = 60;   // campaigns that have not ended
const PRIORITY = { 1: 'low', 2: 'normal', 3: 'high' };

const screenIds = (db, list, what = 'screens') => {
  const ids = [...new Set(S.arr(list ?? [], what).map((x) => id(x, 'screen')))];
  for (const sid of ids) MS.getScreen(db, sid);
  return ids;
};

// ───────────────────────── groups ─────────────────────────
function groupRows(db) {
  const members = db.prepare('SELECT group_id, screen_id FROM ms_group_screens ORDER BY screen_id').all();
  return db.prepare('SELECT id, name FROM ms_groups ORDER BY name, id').all()
    .map((g) => ({ id: g.id, name: g.name, screen_ids: members.filter((m) => m.group_id === g.id).map((m) => Number(m.screen_id)) }));
}

function saveGroup(db, user, groupId, body) {
  MS.must(user);
  const old = groupId ? db.prepare('SELECT * FROM ms_groups WHERE id=?').get(id(groupId, 'group')) : null;
  if (groupId && !old) throw notFound('Group not found');
  const name = MS.text(body.name, 60, 'Name');
  if (!name) throw bad('Name is required');
  if (db.prepare('SELECT 1 FROM ms_groups WHERE lower(name)=lower(?) AND id<>?').get(name, old ? old.id : 0)) throw conflict('There is already a group with this name');
  const ids = screenIds(db, body.screen_ids);
  if (!ids.length) throw bad('Choose at least one screen');
  if (!old && db.prepare('SELECT COUNT(*) n FROM ms_groups').get().n >= MAX_GROUPS) throw conflict(`At most ${MAX_GROUPS} groups`);
  return db.tx(() => {
    let gid = old?.id;
    if (old) db.prepare('UPDATE ms_groups SET name=? WHERE id=?').run(name, old.id);
    else gid = Number(db.prepare('INSERT INTO ms_groups (name, created_by, created_at) VALUES (?,?,?)').run(name, user.id, now()).lastInsertRowid);
    db.prepare('DELETE FROM ms_group_screens WHERE group_id=?').run(gid);
    for (const sid of ids) db.prepare('INSERT INTO ms_group_screens (group_id, screen_id) VALUES (?,?)').run(gid, sid);
    MS.touchFeeds(db); // a campaign aimed at this group now reaches other screens
    audit(db, user, old ? 'MS_GROUP_EDIT' : 'MS_GROUP_ADD', 'ms_groups', gid, `Menu screens group "${name}" ${old ? 'changed' : 'added'} (${ids.length} screen(s))`);
    return { id: gid };
  });
}

function removeGroup(db, user, groupId) {
  MS.must(user);
  const g = db.prepare('SELECT * FROM ms_groups WHERE id=?').get(id(groupId, 'group'));
  if (!g) throw notFound('Group not found');
  // a campaign that would be left with nowhere to play keeps the group alive
  const alone = db.prepare(`SELECT c.name FROM ms_campaigns c WHERE c.ended_at IS NULL AND c.everywhere=0
    AND EXISTS (SELECT 1 FROM ms_campaign_targets t WHERE t.campaign_id=c.id AND t.group_id=?)
    AND NOT EXISTS (SELECT 1 FROM ms_campaign_targets t WHERE t.campaign_id=c.id AND (t.group_id IS NULL OR t.group_id<>?)) ORDER BY c.id LIMIT 1`).get(g.id, g.id);
  if (alone) throw conflict(`The campaign "${alone.name}" plays only on this group. Change or delete the campaign first.`);
  return db.tx(() => {
    db.prepare('DELETE FROM ms_campaign_targets WHERE group_id=?').run(g.id);
    db.prepare('DELETE FROM ms_group_screens WHERE group_id=?').run(g.id);
    db.prepare('DELETE FROM ms_groups WHERE id=?').run(g.id);
    MS.touchFeeds(db);
    audit(db, user, 'MS_GROUP_REMOVE', 'ms_groups', g.id, `Menu screens group "${g.name}" deleted`);
    return { ok: true };
  });
}

// ───────────────────────── campaigns ─────────────────────────
// running: plays now somewhere · waiting: switched on and not ended, outside its hours or before its first day ·
// ended: its last day is over · off: switched off by hand
function stateOfCampaign(c, at) {
  if (c.ended_at || (c.to_day && c.to_day < at.day && !slotMatches(entryOf(c), at))) return 'ended';
  if (!c.active) return 'off';
  return slotMatches(entryOf(c), at) ? 'running' : 'waiting';
}
const entryOf = (c) => ({ days: c.days, start_time: c.start_time || '00:00', end_time: c.end_time || '24:00', from_day: c.from_day, to_day: c.to_day });

function plan(db, user) {
  MS.must(user);
  const at = riyadhNow();
  const groups = groupRows(db);
  const targets = db.prepare('SELECT campaign_id, group_id, screen_id FROM ms_campaign_targets ORDER BY id').all();
  const active = new Set(db.prepare('SELECT id FROM ms_screens WHERE active=1').all().map((s) => Number(s.id)));
  const campaigns = db.prepare(`SELECT c.*, p.name AS playlist_name, p.active AS playlist_active FROM ms_campaigns c JOIN ms_playlists p ON p.id=c.playlist_id
    ORDER BY (c.ended_at IS NOT NULL), c.id DESC LIMIT 200`).all().map((c) => {
    const mine = targets.filter((t) => t.campaign_id === c.id);
    const group_ids = mine.filter((t) => t.group_id).map((t) => Number(t.group_id)), screen_ids = mine.filter((t) => t.screen_id).map((t) => Number(t.screen_id));
    const reach = c.everywhere ? active : new Set([...screen_ids, ...groups.filter((g) => group_ids.includes(g.id)).flatMap((g) => g.screen_ids)].filter((x) => active.has(x)));
    return { id: c.id, name: c.name, playlist_id: c.playlist_id, playlist_name: c.playlist_name, playlist_active: c.playlist_active ? 1 : 0, priority: c.priority,
      everywhere: c.everywhere ? 1 : 0, group_ids, screen_ids, screens: reach.size, days: c.days, start_time: c.start_time, end_time: c.end_time,
      from_day: c.from_day, to_day: c.to_day, active: c.active ? 1 : 0, state: stateOfCampaign(c, at) };
  });
  // what plays now first, then what is still to come, then what was switched off, and the ended ones last
  const order = { running: 0, waiting: 1, off: 2, ended: 3 };
  campaigns.sort((a, b) => order[a.state] - order[b.state] || b.priority - a.priority || b.id - a.id);
  return { groups, campaigns, now: at };
}

function saveCampaign(db, user, campaignId, body) {
  MS.must(user);
  const old = campaignId ? db.prepare('SELECT * FROM ms_campaigns WHERE id=?').get(id(campaignId, 'campaign')) : null;
  if (campaignId && !old) throw notFound('Campaign not found');
  const name = MS.text(body.name, 60, 'Name');
  if (!name) throw bad('Name is required');
  const p = MS.activePlaylist(db, body.playlist_id);
  const priority = Number(body.priority ?? 2);
  if (!PRIORITY[priority]) throw bad('The priority is low, normal or high');
  const days = [...new Set(String(body.days ?? '0123456').split(''))].filter((d) => /^[0-6]$/.test(d)).sort().join('');
  if (!days) throw bad('Choose at least one day');
  const start = body.start_time ? String(body.start_time) : null, end = body.end_time ? String(body.end_time) : null;
  if (start || end) {
    if (!TIME.test(start || '') || !TIME.test(end || '')) throw bad('Times are written like 06:00 or 23:30');
    if (start === end) throw bad('The start and end times must be different');
  }
  const from = body.from_day ? String(body.from_day) : null, to = body.to_day ? String(body.to_day) : null;
  if ((from && !MS.validDay(from)) || (to && !MS.validDay(to))) throw bad('Invalid date');
  if (from && to && to < from) throw bad('The last day is before the first day');
  const everywhere = body.everywhere ? 1 : 0;
  const groupIds = everywhere ? [] : [...new Set(S.arr(body.group_ids ?? [], 'groups').map((x) => id(x, 'group')))];
  for (const gid of groupIds) if (!db.prepare('SELECT 1 FROM ms_groups WHERE id=?').get(gid)) throw notFound('Group not found');
  const ids = everywhere ? [] : screenIds(db, body.screen_ids);
  if (!everywhere && !groupIds.length && !ids.length) throw bad('Choose where the campaign plays: every screen, a group, or single screens');
  const active = body.active === undefined ? (old ? old.active : 1) : body.active ? 1 : 0;
  if (!old && db.prepare('SELECT COUNT(*) n FROM ms_campaigns WHERE ended_at IS NULL').get().n >= MAX_CAMPAIGNS) throw conflict(`At most ${MAX_CAMPAIGNS} campaigns that have not ended. Delete old ones first.`);
  return db.tx(() => {
    let cid = old?.id;
    // saving sets ended_at again from the dates, so a campaign whose last day was moved forward plays again
    if (old) db.prepare('UPDATE ms_campaigns SET name=?, playlist_id=?, priority=?, everywhere=?, days=?, start_time=?, end_time=?, from_day=?, to_day=?, active=?, ended_at=NULL, updated_at=? WHERE id=?')
      .run(name, p.id, priority, everywhere, days, start, end, from, to, active, now(), old.id);
    else cid = Number(db.prepare('INSERT INTO ms_campaigns (name, playlist_id, priority, everywhere, days, start_time, end_time, from_day, to_day, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(name, p.id, priority, everywhere, days, start, end, from, to, active, user.id, now()).lastInsertRowid);
    db.prepare('DELETE FROM ms_campaign_targets WHERE campaign_id=?').run(cid);
    for (const gid of groupIds) db.prepare('INSERT INTO ms_campaign_targets (campaign_id, group_id) VALUES (?,?)').run(cid, gid);
    for (const sid of ids) db.prepare('INSERT INTO ms_campaign_targets (campaign_id, screen_id) VALUES (?,?)').run(cid, sid);
    endOld(db);
    MS.touchFeeds(db);
    audit(db, user, old ? 'MS_CAMPAIGN_EDIT' : 'MS_CAMPAIGN_ADD', 'ms_campaigns', cid, `Menu screens campaign "${name}" ${old ? 'changed' : 'added'} (playlist "${p.name}", ${PRIORITY[priority]} priority)`);
    return { id: cid };
  });
}

// Switching a campaign off and on again, without opening it.
function switchCampaign(db, user, campaignId, body) {
  MS.must(user);
  const c = db.prepare('SELECT * FROM ms_campaigns WHERE id=?').get(id(campaignId, 'campaign'));
  if (!c) throw notFound('Campaign not found');
  const active = body.active ? 1 : 0;
  if (active && !db.prepare('SELECT 1 FROM ms_playlists WHERE id=? AND active=1').get(c.playlist_id)) throw conflict('The playlist of this campaign is switched off. Choose another playlist first.');
  return db.tx(() => {
    db.prepare('UPDATE ms_campaigns SET active=?, updated_at=? WHERE id=?').run(active, now(), c.id);
    MS.touchFeeds(db);
    audit(db, user, 'MS_CAMPAIGN_SWITCH', 'ms_campaigns', c.id, `Menu screens campaign "${c.name}" switched ${active ? 'on' : 'off'}`);
    return { ok: true };
  });
}

function removeCampaign(db, user, campaignId) {
  MS.must(user);
  const c = db.prepare('SELECT * FROM ms_campaigns WHERE id=?').get(id(campaignId, 'campaign'));
  if (!c) throw notFound('Campaign not found');
  return db.tx(() => {
    db.prepare('DELETE FROM ms_campaign_targets WHERE campaign_id=?').run(c.id);
    db.prepare('DELETE FROM ms_campaigns WHERE id=?').run(c.id);
    MS.touchFeeds(db);
    audit(db, user, 'MS_CAMPAIGN_REMOVE', 'ms_campaigns', c.id, `Menu screens campaign "${c.name}" deleted`);
    return { ok: true };
  });
}

/** Marks the campaigns whose last day is over (with a day to spare, for one that runs past midnight) as ended. The
 *  screens' content moves on only when something was marked. Run by the minute job, and after a save. */
function endOld(db, { nowMs = Date.now() } = {}) {
  const limit = riyadhNow(nowMs - 864e5).day;   // yesterday, in Riyadh
  return db.prepare('UPDATE ms_campaigns SET ended_at=? WHERE ended_at IS NULL AND to_day IS NOT NULL AND to_day < ?').run(new Date(nowMs).toISOString(), limit).changes;
}
function expire(db, opts) {
  const n = endOld(db, opts);
  if (n) MS.touchFeeds(db);
  return { ended: n };
}

module.exports = { plan, saveGroup, removeGroup, saveCampaign, switchCampaign, removeCampaign, expire, groupRows, MAX_GROUPS, MAX_CAMPAIGNS };
