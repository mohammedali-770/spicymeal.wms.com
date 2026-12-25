'use strict';
// Customer insights: campaigns cut into levels, contact files, sends, results (brief Parts 5.3, 6 and 7.8).
// A level goes out in one of two ways: sent by the ERP on the company's WhatsApp (crmsend.js), or as a file the owner sends from LazyWait.

const { AppError } = require('./services');
const S = require('./services');
const C = require('./crmcore');
const CC = require('./crmdata');
const SEND = require('./crmsend');
const XLSX = require('../public/xlsx.js');

const ADM = 'ADMIN', MKT = 'MARKETING', CFO = 'CFO';
const NUMBERS = [ADM, MKT];            // may download contact files and reveal numbers (Ahmed, 19 Dec 2026)
const SEE = [ADM, MKT, CFO];           // may see campaigns and results, numbers masked
const bad = (m) => new AppError(400, m);
const nowIso = () => new Date().toISOString();
const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, `Only ${what} can do this`); };

/* ---------- Audience rules (6.3) ---------- */

const BASE = `c.top_channel <> 'delivery_app' AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_phones WHERE opted_out_at IS NOT NULL)`;
const RULES = {
  second_visit: { label: 'Second visit (1 visit day, pickup)', defaults: { min_days_since: 21 },
    sql: (p) => [`c.visit_days=1 AND c.recency>=? AND c.top_channel='pickup'`, [p.min_days_since]] },
  third_visit: { label: 'Third visit (2 visit days, reduced / at risk / lapsed, pickup)', defaults: {},
    sql: () => [`c.visit_days=2 AND c.stage IN ('reduced','at_risk','lapsed') AND c.top_channel='pickup'`, []] },
  miss_you: { label: 'We miss you (3+ visit days, at risk / lapsed)', defaults: { min_visit_days: 3 },
    sql: (p) => [`c.visit_days>=? AND c.stage IN ('at_risk','lapsed')`, [p.min_visit_days]] },
  valuable_lapsed: { label: 'Valuable lapsed (revenue ex VAT ≥ amount, away ≥ days, pickup)', defaults: { min_revenue: 300, min_days_away: 90 },
    sql: (p) => [`c.revenue>=? AND c.recency>=? AND c.top_channel='pickup'`, [p.min_revenue, p.min_days_away]] },
  branch_winback: { label: 'Branch win-back (3+ visit days at one branch, away from it ≥ days)', defaults: { branch: 'Cr4hEOhH8HKmIyXlFINO', min_visit_days: 3, min_days_away: 30 },
    sql: (p, freeze) => [`c.phone_hash IN (SELECT phone_hash FROM crm_orders WHERE lw_branch=? AND kind IN ('sale','zero') AND COALESCE(channel,'') <> 'delivery_app' AND day<=?
      GROUP BY phone_hash HAVING COUNT(DISTINCT day)>=? AND MAX(day)<=?)`, [p.branch, freeze, p.min_visit_days, C.addDays(freeze, -p.min_days_away)]] },
};

/** The five campaigns prepared so far (brief 6.3), as ready-made settings. Codes, dates and amounts are the owner's to confirm. */
const PRESETS = {
  C1: { name: 'Campaign 1 · Second visit', rule_key: 'second_visit', exclude: ['C4'], split: { levels: 10 }, file_vars: ['code', 'valid_until'],
    offer: '10 SAR off a pickup order of 40 SAR or more, one use, 14 days, not for delivery', discount_code: 'BACK10',
    template_ar: 'أهلاً من سبايسي ميل!\nنتمنى نشوفك مرة ثانية. استخدم الكود {{1}} واحصل على خصم 10 ريال على طلبك القادم للاستلام من الفرع (للطلبات من 40 ريال فأكثر).\nالعرض لمرة واحدة وصالح حتى {{2}}، ولا يشمل التوصيل.\nلإيقاف الرسائل أرسل: إيقاف',
    template_en: "Hello from SpicyMeal! We'd love to see you again. Use code {{1}} for SAR 10 off your next pickup order of SAR 40 or more.\nOne use, valid until {{2}}. Not valid on delivery.\nReply STOP to opt out." },
  C2: { name: 'Campaign 2 · Third visit', rule_key: 'third_visit', exclude: ['C4'], split: { levels: 10 }, file_vars: ['code', 'valid_until'],
    offer: '15% off the next pickup order ("WhatsApp 15%" at the counter, code SAVE15 online), one use, 14 days, not for delivery', discount_code: 'SAVE15',
    template_ar: 'عرض خاص لك من سبايسي ميل: خصم 15٪ على طلبك القادم للاستلام من الفرع.\nاعرض هذه الرسالة عند الكاشير، أو استخدم الكود {{1}} عند الطلب أونلاين.\nالعرض لمرة واحدة وصالح حتى {{2}}، ولا يشمل التوصيل.\nلإيقاف الرسائل أرسل: إيقاف',
    template_en: 'A special offer from SpicyMeal: 15% off your next pickup order.\nShow this message at the counter, or use code {{1}} when you order online.\nOne use, valid until {{2}}. Not valid on delivery.\nReply STOP to opt out.' },
  C3: { name: 'Campaign 3 · We miss you', rule_key: 'miss_you', exclude: ['C4'], split: { levels: 10 }, file_vars: ['favourite'], offer: 'Reminder, no discount',
    template_ar: 'اشتقنا لك في سبايسي ميل!\nمرّت فترة على آخر زيارة لك، و{{1}} بانتظارك.\nاطلب الآن للاستلام من الفرع أو من خلال الطلب أونلاين.\nلإيقاف الرسائل أرسل: إيقاف',
    template_en: "We miss you at SpicyMeal!\nIt's been a while since your last visit, and {{1}} is waiting for you.\nOrder now for pickup or online.\nReply STOP to opt out." },
  C4: { name: 'Campaign 4 · Valuable lapsed', rule_key: 'valuable_lapsed', exclude: [], split: { sizes: [500, null] }, file_vars: [], offer: 'Numbers only; the owner writes the message' },
  ZUHUR: { name: 'Al-Zuhur win-back', rule_key: 'branch_winback', exclude: ['*released'], split: { sizes: [null] }, file_vars: [], offer: 'Reminder, no discount, one list' },
};

/* ---------- Build ---------- */

/** Builds (freezes) a new version of a campaign from the profiles as of the newest complete day. */
function build(db, user, body = {}) {
  must(user, [ADM, MKT], 'the administrator or marketing');
  const preset = PRESETS[body.preset] || {};
  const code = String(body.code || body.preset || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{1,12}$/.test(code)) throw bad('Give the campaign a short code, letters and digits only (for example C3)');
  const rule_key = body.rule_key || preset.rule_key;
  const rule = RULES[rule_key];
  if (!rule) throw bad('Unknown audience rule');
  if (db.prepare("SELECT 1 FROM crm_level_sends l JOIN crm_campaigns c ON c.id=l.campaign_id WHERE c.code=? AND l.state<>'done'").get(code)) throw new AppError(409, 'A level of this campaign is being sent. Build it again after that has ended.');
  const params = { ...rule.defaults, ...(body.params || {}) };
  for (const [k, v] of Object.entries(params)) if (k !== 'branch' && !(Number.isFinite(Number(v)) && Number(v) >= 0)) throw bad(`${k} must be a number`);
  const split = body.split || preset.split || { levels: 10 };
  const exclude = body.exclude || preset.exclude || [];
  const freeze = CC.completeThrough(db);
  if (!freeze) throw new AppError(409, 'No complete days of LazyWait data yet. A campaign can only use days that match LazyWait\'s own totals for every branch.');
  const asOf = db.prepare('SELECT MAX(as_of) d FROM crm_customers').get().d;
  if (asOf !== freeze) require('./crmprofiles').rebuild(db, freeze);
  const [where, args] = rule.sql(params, freeze);
  let excl = '';
  const exArgs = [];
  for (const ex of exclude) {
    if (ex === '*released') { excl += ' AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_released)'; continue; }
    const prev = db.prepare("SELECT id FROM crm_campaigns WHERE code=? AND status<>'replaced' ORDER BY version DESC LIMIT 1").get(ex);
    if (prev) { excl += ' AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_members WHERE campaign_id=?)'; exArgs.push(prev.id); }
  }
  // someone with a come-back message in the last weeks (or left out of one to compare) would blur both results
  excl += ' AND c.phone_hash NOT IN (SELECT phone_hash FROM crm_auto_picks WHERE day>?)';
  exArgs.push(C.addDays(C.riyadhDay(nowIso()), -require('./crmauto').GAP));
  const hashes = db.prepare(`SELECT c.phone_hash, c.favourite_item FROM crm_customers c WHERE ${BASE} AND ${where}${excl}`).all(...args, ...exArgs);
  if (!hashes.length) throw new AppError(409, 'No customers match this rule on the current data');
  const version = (db.prepare('SELECT MAX(version) v FROM crm_campaigns WHERE code=?').get(code).v || 0) + 1;
  const key = `${code}-v${version}`;
  const ids = hashes.map((h) => h.phone_hash);
  const levels = split.sizes ? C.drawSized(key, ids, split.sizes) : C.drawLevels(key, ids, Math.max(1, Math.min(20, Number(split.levels) || 10)));
  const fav = new Map(hashes.map((h) => [h.phone_hash, h.favourite_item]));
  let id;
  db.tx(() => {
    db.prepare("UPDATE crm_campaigns SET status='replaced' WHERE code=? AND status='active'").run(code);
    id = Number(db.prepare(`INSERT INTO crm_campaigns (code, version, name, rule_key, params, split, freeze_day, template_ar, template_en, offer, discount_code, file_vars, created_by, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, version, String(body.name || preset.name || code).slice(0, 120), rule_key, JSON.stringify({ ...params, exclude }), JSON.stringify(split), freeze,
      body.template_ar ?? preset.template_ar ?? null, body.template_en ?? preset.template_en ?? null, body.offer ?? preset.offer ?? null,
      body.discount_code ?? preset.discount_code ?? null, JSON.stringify(body.file_vars || preset.file_vars || []), user.id, nowIso()).lastInsertRowid);
    const count = {};
    for (const l of levels.values()) count[l] = (count[l] || 0) + 1;
    CC.insertMany(db, 'crm_members', ['campaign_id', 'phone_hash', 'level', 'favourite_item'], [...levels].map(([h, l]) => [id, h, l, fav.get(h) || null]));
    const lv = db.prepare('INSERT INTO crm_levels (campaign_id, level, status, drawn) VALUES (?,?,?,?)');
    for (const l of Object.keys(count).map(Number).sort((a, b) => a - b)) lv.run(id, l, l === 1 ? 'next' : 'waiting', count[l]);
    S.audit(db, user, 'CREATE', 'crm_campaign', id, `Built campaign ${key}: ${ids.length} customers, data to ${freeze}`);
  });
  return get(db, user, { id });
}

/** The discount's code as it was made in LazyWait. It is printed in the files made from now on. */
function setCode(db, user, { id, discount_code } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const c = db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(Number(id));
  if (!c) throw new AppError(404, 'Campaign not found');
  if (c.status !== 'active') throw new AppError(409, 'This campaign is stopped or replaced');
  const code = String(discount_code || '').trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(code)) throw bad('The code has 2 to 30 letters and digits, without spaces');
  db.prepare('UPDATE crm_campaigns SET discount_code=? WHERE id=?').run(code, c.id);
  S.audit(db, user, 'UPDATE', 'crm_campaign', c.id, `Discount code of ${c.code} v${c.version}: ${c.discount_code || 'none'} to ${code}`);
  return get(db, user, { id: c.id });
}

/* ---------- Contact file (6.2, rule 14) ---------- */

const codeName = (camp, level) => `SM-${camp.code}-L${String(level).padStart(2, '0')}`;

/**
 * Re-checks a level and returns its .xlsx. The first call releases the level (freezes who is in the file);
 * later calls give the same people again. Every call is logged.
 */
function levelFile(db, user, keys, { id, level, send_day, lang = 'ar' } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const camp = db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(Number(id));
  if (!camp) throw new AppError(404, 'Campaign not found');
  const lv = db.prepare('SELECT * FROM crm_levels WHERE campaign_id=? AND level=?').get(camp.id, Number(level));
  if (!lv) throw new AppError(404, 'Level not found');
  if (lv.status === 'sending' || SEND.progress(db, camp.id).has(lv.level)) throw new AppError(409, 'This level is sent from the ERP, so it has no file');
  const vars = JSON.parse(camp.file_vars || '[]');
  if (vars.includes('valid_until') && !/^\d{4}-\d{2}-\d{2}$/.test(String(send_day || lv.send_day || ''))) throw bad('Give the planned send day: the offer\'s last valid day is printed in the file');
  if (vars.includes('code') && !camp.discount_code) throw bad('This campaign has no discount code yet. Create it in LazyWait first, then add it here with Change the code.');
  if (!lv.released_at) {
    if (send_day && send_day < C.riyadhDay(nowIso())) throw bad('The planned send day has passed');
    const { members, dropped } = checkLevel(db, camp, lv);
    const rows = buildRows(db, keys, camp, lv.level, members, vars, send_day, lang);   // throws, releasing nothing, when a final check fails
    db.tx(() => {
      register(db, user, camp, lv, members, dropped, { status: 'file_ready', send_day: send_day || null });
      S.audit(db, user, 'RELEASE', 'crm_level', camp.id, `Released ${codeName(camp, lv.level)}: ${members.length} rows`, dropped);
    });
    return finishFile(db, user, camp, lv.level, rows);
  }
  // downloaded again: the release register is kept, but anyone who has opted out since is left out of the new file
  return finishFile(db, user, camp, lv.level, buildRows(db, keys, camp, lv.level, releasedMembers(db, camp, lv), vars, send_day || lv.send_day, lang));
}

/** The people a level was released for, without those who opted out since. */
const releasedMembers = (db, camp, lv) => db.prepare(`SELECT r.phone_hash, m.favourite_item FROM crm_released r JOIN crm_members m ON m.campaign_id=r.campaign_id AND m.phone_hash=r.phone_hash
    WHERE r.campaign_id=? AND r.level=? AND r.phone_hash NOT IN (SELECT phone_hash FROM crm_phones WHERE opted_out_at IS NOT NULL)`).all(camp.id, lv.level);

/** The last check before a level goes out, by file or from the ERP: is it its turn, and who is still right for it. */
function checkLevel(db, camp, lv) {
  if (camp.status !== 'active') throw new AppError(409, 'This campaign is stopped or replaced');
  if (db.prepare("SELECT COUNT(*) n FROM crm_levels WHERE campaign_id=? AND level<>? AND status='sending'").get(camp.id, lv.level).n) throw new AppError(409, 'Another level of this campaign is still being sent');
  if (db.prepare("SELECT COUNT(*) n FROM crm_levels WHERE campaign_id=? AND level<>? AND released_at IS NOT NULL AND status='file_ready'").get(camp.id, lv.level).n) throw new AppError(409, 'Another level of this campaign has a file that is not marked as sent yet');
  if (!['next', 'file_ready'].includes(lv.status)) throw new AppError(409, lv.status === 'waiting' ? 'Levels go out in order: measure and decide on the level before this one first' : lv.status === 'stopped' ? 'This level is stopped' : 'This level has already gone out');
  const again = !!lv.released_at;
  const all = again ? releasedMembers(db, camp, lv) : db.prepare('SELECT phone_hash, favourite_item FROM crm_members WHERE campaign_id=? AND level=?').all(camp.id, lv.level);
  const dropped = { ordered_since: 0, opted_out: 0, shared: 0, already_released: 0 };
  // each check once for the whole level
  const inLevel = 'IN (SELECT phone_hash FROM crm_members WHERE campaign_id=? AND level=?)', setOf = (sql, ...a) => new Set(db.prepare(sql).all(...a, camp.id, lv.level).map((r) => r.phone_hash));
  const orderedSince = setOf(`SELECT DISTINCT phone_hash FROM crm_orders WHERE day>? AND kind IN ('sale','zero') AND phone_hash ${inLevel}`, camp.freeze_day);
  const optedOut = setOf(`SELECT phone_hash FROM crm_phones WHERE opted_out_at IS NOT NULL AND phone_hash ${inLevel}`);
  const shared = setOf(`SELECT phone_hash FROM crm_shared WHERE phone_hash ${inLevel}`);
  const released = setOf(`SELECT DISTINCT phone_hash FROM crm_released WHERE campaign_id<>? AND phone_hash ${inLevel}`, camp.id);
  const members = all.filter((m) => {
    if (optedOut.has(m.phone_hash)) { dropped.opted_out++; return false; }
    if (shared.has(m.phone_hash)) { dropped.shared++; return false; }
    if (released.has(m.phone_hash)) { dropped.already_released++; return false; }
    if (orderedSince.has(m.phone_hash)) { dropped.ordered_since++; return false; }
    return true;
  });
  if (!members.length) throw new AppError(409, 'Nobody is left in this level after the checks');
  return { members, dropped };
}
/** Writes down who a level goes to (the "already shared" register), inside the caller's transaction. */
function register(db, user, camp, lv, members, dropped, { status, send_day, at = nowIso() }) {
  // sent from here after its file was made: the register follows the people really messaged
  if (lv.released_at) db.prepare('DELETE FROM crm_released WHERE campaign_id=? AND level=?').run(camp.id, lv.level);
  CC.insertMany(db, 'crm_released', ['phone_hash', 'campaign_id', 'level', 'released_at'], members.map((m) => [m.phone_hash, camp.id, lv.level, at]));
  const r = db.prepare('UPDATE crm_levels SET status=?, released_at=?, released_by=?, file_rows=?, dropped=?, send_day=COALESCE(?, send_day) WHERE campaign_id=? AND level=? AND status=?')
    .run(status, at, user.id, members.length, JSON.stringify(dropped), send_day || null, camp.id, lv.level, lv.status);
  if (!r.changes) throw new AppError(409, 'This level has moved on. Open it again.');
}

/** What is filled into the message, per person: (member) => ['BACK10', '7 Jan']. Without a member: an example. */
function wordsFor(db, camp, vars, sendDay, lang) {
  const menu = new Map(vars.includes('favourite') ? db.prepare('SELECT menu_item_id, name_en, name_ar FROM crm_menu').all().map((r) => [r.menu_item_id, r]) : []);
  const valid = sendDay ? C.validUntil(sendDay) : null;
  return (m) => vars.map((v) => {
    if (v === 'code') return camp.discount_code;
    if (v === 'branch') return m?.branch || (lang === 'en' ? 'Olaya' : 'العليا');
    if (v === 'rate_link') return m?.link || require('./ratings').sampleLink(db);
    if (v === 'valid_until') return lang === 'en' ? valid.en : valid.ar;
    const it = m?.favourite_item ? menu.get(m.favourite_item) : null;
    return lang === 'en' ? (it?.name_en || 'your favourite meal') : (it?.name_ar || 'وجبتك المفضلة');
  });
}
/** Every number of the level opens, is a Saudi mobile and is there once. Returns key → number. */
function checkNumbers(db, keys, camp, level, members) {
  const enc = new Map(db.prepare('SELECT p.phone_hash, p.phone_enc FROM crm_phones p JOIN crm_members m ON m.phone_hash=p.phone_hash WHERE m.campaign_id=? AND m.level=?').all(camp.id, level).map((r) => [r.phone_hash, r.phone_enc]));
  const seen = new Set(), out = new Map();
  for (const m of members) {
    const n = C.normalizePhone(C.decryptPhone(keys, enc.get(m.phone_hash)));
    if (n.kind !== 'mobile') throw new AppError(409, 'Check failed: a number in this level is not a valid Saudi mobile. Nothing was released.');
    if (seen.has(n.e164)) throw new AppError(409, 'Check failed: a number appears twice. Nothing was released.');
    seen.add(n.e164); out.set(m.phone_hash, n.e164);
  }
  return out;
}
function buildRows(db, keys, camp, level, members, vars, sendDay, lang) {
  const numbers = checkNumbers(db, keys, camp, level, members), words = wordsFor(db, camp, vars, sendDay, lang);
  return members.map((m) => [C.fileForm(numbers.get(m.phone_hash)), ...words(m)]);
}

function finishFile(db, user, camp, level, rows) {
  const vars = JSON.parse(camp.file_vars || '[]');
  const header = ['phone', ...vars.map((_, i) => `var${i + 1}`)];
  const buf = Buffer.concat(XLSX.build([{ name: 'contacts', header, rows }]));
  db.prepare('INSERT INTO crm_access (at, user_id, action, campaign_id, level, rows) VALUES (?,?,?,?,?,?)').run(nowIso(), user.id, 'download', camp.id, level, rows.length);
  return { download: buf, name: `${codeName(camp, level)}.xlsx`, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}

/* ---------- Send, measure, decide ---------- */

/** Registers that a level was sent from LazyWait. */
function markSent(db, user, { id, level, send_day, lw_campaign_name, lw_campaign_id, counters } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const lv = db.prepare('SELECT * FROM crm_levels WHERE campaign_id=? AND level=?').get(Number(id), Number(level));
  if (!lv) throw new AppError(404, 'Level not found');
  if (lv.status !== 'file_ready') throw new AppError(409, 'Only a level whose file was released can be marked as sent');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(send_day || ''))) throw bad('Give the send day (from LazyWait\'s campaign record)');
  if (send_day > C.riyadhDay(nowIso())) throw bad('The send day cannot be in the future. Mark the level as sent after sending it.');
  if (send_day < C.riyadhDay(lv.released_at)) throw bad('The send day is before the day the file was made');
  db.prepare("UPDATE crm_levels SET status='sent', send_day=?, lw_campaign_name=?, lw_campaign_id=?, lw_counters=?, sent_by=?, sent_noted_at=? WHERE campaign_id=? AND level=?")
    .run(send_day, lw_campaign_name ? String(lw_campaign_name).slice(0, 120) : null, lw_campaign_id ? String(lw_campaign_id).slice(0, 64) : null,
      counters ? JSON.stringify(counters) : null, user.id, nowIso(), lv.campaign_id, lv.level);
  S.audit(db, user, 'UPDATE', 'crm_level', lv.campaign_id, `Level ${lv.level} marked as sent on ${send_day}`);
  return get(db, user, { id: lv.campaign_id });
}

/** Finds LazyWait WhatsApp campaigns named SM-<code>-Lnn and fills in the send day and counters of levels waiting for them. */
async function matchSends(db, src, { today }) {
  const waiting = db.prepare(`SELECT l.*, c.code, c.version FROM crm_levels l JOIN crm_campaigns c ON c.id=l.campaign_id WHERE l.status IN ('file_ready','sent') AND l.released_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM crm_level_sends s WHERE s.campaign_id=l.campaign_id AND s.level=l.level)`).all();
  if (!waiting.length) return 0;
  const others = db.prepare("SELECT l.level, l.released_at, c.code, c.version FROM crm_levels l JOIN crm_campaigns c ON c.id=l.campaign_id WHERE l.status NOT IN ('file_ready','sent') AND l.released_at IS NOT NULL").all();
  const from = waiting.map((l) => l.released_at.slice(0, 10)).sort()[0];
  const found = [];
  let cursor = null;
  do {
    const page = await src.whatsappCampaigns(from < C.addDays(today, -91) ? C.addDays(today, -91) : from, today, cursor);
    found.push(...(page?.campaigns || page?.items || []));
    cursor = page?.next_cursor || null;
  } while (cursor);
  let n = 0;
  for (const l of waiting) {
    const tag = `SM-${l.code}-L${String(l.level).padStart(2, '0')}`;
    // sent after this file was made, and before the same level of a newer version of the campaign was
    const later = waiting.concat(others).filter((x) => x.code === l.code && x.level === l.level && x.version > l.version).map((x) => Date.parse(x.released_at));
    const start = Date.parse(l.released_at), end = later.length ? Math.min(...later) : Infinity;
    const hits = found.filter((c) => String(c.name || '').toUpperCase().includes(tag) && c.sent_at && Date.parse(c.sent_at) >= start && Date.parse(c.sent_at) < end);
    if (!hits.length) continue;
    const best = hits.sort((a, b) => Number(b.delivered || 0) - Number(a.delivered || 0))[0];   // a failed first try and a second try: keep the one that delivered
    const counters = Object.fromEntries(['recipients', 'sent', 'delivered', 'failed', 'read', 'replied'].map((k) => [k, best[k] ?? null]));
    db.prepare("UPDATE crm_levels SET status=CASE WHEN status='file_ready' THEN 'sent' ELSE status END, send_day=?, lw_campaign_name=?, lw_campaign_id=?, lw_counters=?, sent_noted_at=COALESCE(sent_noted_at, ?) WHERE campaign_id=? AND level=?")
      .run(C.riyadhDay(best.sent_at), String(best.name).slice(0, 120), String(best.campaign_id || best.id || '').slice(0, 64), JSON.stringify(counters), nowIso(), l.campaign_id, l.level);
    n++;
  }
  return n;
}

/** Measures a sent level 14 days after the send (7.8). Pure reads plus storing the result. */
function measure(db, user, { id, level } = {}) {
  must(user, SEE, 'the administrator, marketing or the CFO');
  const camp = db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(Number(id));
  const lv = camp && db.prepare('SELECT * FROM crm_levels WHERE campaign_id=? AND level=?').get(camp.id, Number(level));
  if (!lv) throw new AppError(404, 'Level not found');
  if (!lv.send_day) throw new AppError(409, 'This level has no send day yet');
  if (lv.status === 'sending') throw new AppError(409, 'This level is still being sent');
  // sent from here over several days: the 14 days run from the last of them
  const ended = SEND.progress(db, camp.id).get(lv.level)?.finished_at;
  const from = lv.send_day, to = C.addDays(ended ? C.riyadhDay(ended) : from, 13), span = C.daysBetween(from, to) + 1;
  const missing = [];
  for (let d = from; d <= to; d = C.addDays(d, 1)) if (!CC.dayComplete(db, d)) missing.push(d);
  if (missing.length) throw new AppError(409, `Not available yet: ${missing.length} of the ${span} days are not complete (first: ${missing[0]}). Results use complete days only.`);
  const who1 = ['SELECT phone_hash FROM crm_released WHERE campaign_id=? AND level=?', [camp.id, lv.level]];
  const who2 = [`SELECT m.phone_hash FROM crm_members m JOIN crm_levels l ON l.campaign_id=m.campaign_id AND l.level=m.level
    WHERE m.campaign_id=? AND l.released_at IS NULL AND m.phone_hash NOT IN (
      SELECT r.phone_hash FROM crm_released r JOIN crm_levels x ON x.campaign_id=r.campaign_id AND x.level=r.level WHERE x.send_day IS NOT NULL AND x.send_day<=?)`, [camp.id, to]];
  // each group with one question to the database, not one a person
  const sizeOf = ([sql, args]) => ({ length: db.prepare(`SELECT COUNT(*) n FROM (${sql}) g`).get(...args).n });
  const sum = ([sql, args]) => { const r = db.prepare(`SELECT COUNT(DISTINCT phone_hash) returned, COUNT(*) orders, COALESCE(SUM(total),0) gross, COALESCE(SUM(total-vat),0) net FROM crm_orders
    WHERE day BETWEEN ? AND ? AND kind IN ('sale','zero') AND phone_hash IN (${sql})`).get(from, to, ...args); return { returned: r.returned, orders: r.orders, gross: r.gross, net: r.net }; };
  const contacted = sizeOf(who1), comparison = sizeOf(who2), a = sum(who1), b = sum(who2);
  const l = C.lift({ returned1: a.returned, n1: contacted.length, returned2: b.returned, n2: comparison.length });
  const r2 = (x) => Math.round(x * 100) / 100;
  const result = { window: { from, to }, contacted: { size: contacted.length, ...a, net: r2(a.net), gross: r2(a.gross) },
    comparison: { size: comparison.length, ...b, net: r2(b.net), gross: r2(b.gross) }, ...l,
    avg_order_gross: a.orders ? r2(a.gross / a.orders) : null,
    net_per_contacted: contacted.length ? r2(a.net / contacted.length) : null, net_per_comparison: comparison.length ? r2(b.net / comparison.length) : null,
    note: comparison.length ? null : 'No comparison group: this shows who came back, not what the message caused.' };
  db.prepare("UPDATE crm_levels SET result=?, measured_at=?, status=CASE WHEN status='sent' THEN 'measured' ELSE status END WHERE campaign_id=? AND level=?")
    .run(JSON.stringify(result), nowIso(), camp.id, lv.level);
  return result;
}

/** The owner's decision after a measured level: next | change | stop. */
function decide(db, user, { id, level, decision } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  if (!['next', 'change', 'stop'].includes(decision)) throw bad('Choose run the next level, change one thing, or stop');
  const lv = db.prepare('SELECT * FROM crm_levels WHERE campaign_id=? AND level=?').get(Number(id), Number(level));
  if (!lv) throw new AppError(404, 'Level not found');
  if (!['measured', 'sent'].includes(lv.status)) throw new AppError(409, 'Decide after the level is sent and measured');
  db.tx(() => {
    db.prepare("UPDATE crm_levels SET status='done', decision=?, decided_by=?, decided_at=? WHERE campaign_id=? AND level=?").run(decision, user.id, nowIso(), lv.campaign_id, lv.level);
    if (decision === 'stop') {
      db.prepare("UPDATE crm_levels SET status='stopped' WHERE campaign_id=? AND status IN ('waiting','next')").run(lv.campaign_id);
      db.prepare("UPDATE crm_campaigns SET status='stopped' WHERE id=?").run(lv.campaign_id);
    } else {
      const nx = db.prepare("SELECT level FROM crm_levels WHERE campaign_id=? AND status='waiting' ORDER BY level LIMIT 1").get(lv.campaign_id);
      if (nx) db.prepare("UPDATE crm_levels SET status='next' WHERE campaign_id=? AND level=?").run(lv.campaign_id, nx.level);
    }
    S.audit(db, user, 'UPDATE', 'crm_level', lv.campaign_id, `Level ${lv.level}: decision ${decision}`);
  });
  return get(db, user, { id: lv.campaign_id });
}

/* ---------- Reading ---------- */

function list(db, user) {
  must(user, SEE, 'the administrator, marketing or the CFO');
  const camps = db.prepare("SELECT id, code, version, name, rule_key, freeze_day, status, offer, discount_code, created_at FROM crm_campaigns WHERE status<>'auto' ORDER BY status='active' DESC, code, version DESC").all();
  const lv = db.prepare('SELECT l.level, l.status, l.drawn, l.file_rows, l.send_day, l.result, s.state sending FROM crm_levels l LEFT JOIN crm_level_sends s ON s.campaign_id=l.campaign_id AND s.level=l.level WHERE l.campaign_id=? ORDER BY l.level');
  return {
    campaigns: camps.map((c) => {
      const levels = lv.all(c.id).map((l) => ({ ...l, result: l.result ? JSON.parse(l.result) : null }));
      return { ...c, size: levels.reduce((a, l) => a + l.drawn, 0), levels };
    }),
    presets: Object.entries(PRESETS).map(([k, p]) => ({ key: k, name: p.name, rule_key: p.rule_key, offer: p.offer })),
    rules: Object.entries(RULES).map(([k, r]) => ({ key: k, label: r.label, defaults: r.defaults })),
    can_numbers: NUMBERS.includes(user.role),
    sending: SEND.info(db, user),
    come_back: require('./crmauto').list(db, user),
    complete_through: CC.completeThrough(db),
  };
}

function get(db, user, { id } = {}) {
  must(user, SEE, 'the administrator, marketing or the CFO');
  const c = db.prepare('SELECT * FROM crm_campaigns WHERE id=?').get(Number(id));
  if (!c) throw new AppError(404, 'Campaign not found');
  const sends = SEND.progress(db, c.id);
  const levels = db.prepare('SELECT * FROM crm_levels WHERE campaign_id=? ORDER BY level').all(c.id)
    .map((l) => ({ ...l, send: sends.get(l.level) || null, code_name: codeName(c, l.level), dropped: l.dropped ? JSON.parse(l.dropped) : null, lw_counters: l.lw_counters ? JSON.parse(l.lw_counters) : null, result: l.result ? JSON.parse(l.result) : null }));
  return { ...c, params: JSON.parse(c.params), split: JSON.parse(c.split), file_vars: JSON.parse(c.file_vars), levels, message: SEND.messageOf(db, c.id), sending: SEND.info(db, user), can_numbers: NUMBERS.includes(user.role) };
}

/** Adds opt-outs from typed or pasted numbers. Permanent. Returns counts only. */
function addOptOuts(db, user, keys, { numbers, note } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const list = String(numbers || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!list.length) throw bad('Paste one number per line');
  if (list.length > 5000) throw bad('At most 5,000 numbers at a time');
  let added = 0, already = 0, invalid = 0;
  const t = nowIso();
  db.tx(() => {
    for (const raw of list) {
      const n = C.normalizePhone(raw);
      if (n.kind !== 'mobile' && n.kind !== 'suspect') { invalid++; continue; }
      if (n.kind === 'suspect') { invalid++; continue; }
      const h = C.phoneHash(keys, n.e164);
      const row = db.prepare('SELECT opted_out_at FROM crm_phones WHERE phone_hash=?').get(h);
      if (row?.opted_out_at) { already++; continue; }
      if (row) db.prepare('UPDATE crm_phones SET opted_out_at=?, opted_out_by=?, opt_out_note=? WHERE phone_hash=?').run(t, user.id, note ? String(note).slice(0, 200) : null, h);
      else db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, opted_out_at, opted_out_by, opt_out_note, first_seen) VALUES (?,?,?,?,?,?)').run(h, C.encryptPhone(keys, n.e164), t, user.id, note ? String(note).slice(0, 200) : null, t);
      db.prepare('INSERT INTO crm_access (at, user_id, action, phone_hash, rows) VALUES (?,?,?,?,1)').run(t, user.id, 'optout', h);
      added++;
    }
    S.audit(db, user, 'CREATE', 'crm_optout', null, `Opt-outs entered: ${added} new, ${already} already, ${invalid} not valid`);
  });
  return { added, already, invalid, total: db.prepare('SELECT COUNT(*) n FROM crm_phones WHERE opted_out_at IS NOT NULL').get().n };
}

module.exports = { BASE, RULES, PRESETS, NUMBERS, SEE, build, setCode, levelFile, markSent, matchSends, measure, decide, list, get, addOptOuts, codeName, checkLevel, register, wordsFor, checkNumbers };
