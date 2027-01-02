'use strict';
// The branches as customers should see them: name, area, opening hours and the place on the map, in Arabic and English.
//
//   The ordering app is where branch hours are kept (they also open and close each branch there), and it lets any visitor read
//   them. The ERP copies them every ten minutes into social_app_branches, so the public pages (socialpages.js), the AI
//   (socialai.js) and the public website all say the same. It needs SMA_SUPABASE_URL (the app's address) and SMA_PUBLIC_KEY (the
//   app's publishable key, the one every visitor's phone already has; the service key also works). It only reads.
//   Without them the details Marketing wrote for the branches post (ig_branch_info) are used, as before.
const SMAC = require('./smaclient');
const { now } = require('./services');

const EVERY_MS = 10 * 60e3;
const url = (env) => String(env.SMA_SUPABASE_URL || '').trim();
const key = (env) => String(env.SMA_PUBLIC_KEY || env.SMA_SERVICE_ROLE_KEY || '').trim();
const configured = (env = process.env) => !!(url(env) && key(env));
const str = (v, max = 160) => String(v ?? '').trim().slice(0, max);
const plain = (v) => str(v).replace(/^(?:سبايسي ميل|Spicy ?Meal)\s*[-–|:]\s*/i, ''); // "سبايسي ميل - الجش" → "الجش"
const hm = (v) => { const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(String(v || '')); return m ? `${m[1]}:${m[2]}` : null; };
const coord = (v, max) => (v == null || v === '' || !Number.isFinite(Number(v)) || Math.abs(Number(v)) > max ? null : Number(v));

/* ---------- reading the app ---------- */
const lastRead = (db) => db.prepare('SELECT MAX(seen_at) s FROM social_app_branches').get().s || null;
/** Copies the app's branches and hours. True when something a customer reads has changed. An empty or broken answer keeps what we have. */
async function refresh(db, { fetchImpl = globalThis.fetch, env = process.env, force = false } = {}) {
  if (!configured(env)) return false;
  const last = lastRead(db);
  if (!force && last && Date.now() - Date.parse(last) < EVERY_MS) return false;
  const c = SMAC.client({ url: url(env), key: key(env), fetchImpl, timeoutMs: 8e3 });
  const [branches, hours] = await Promise.all([
    c.select('branches', { select: 'id,name_ar,name_en,address_ar,address_en,latitude,longitude,lazywait_branch_id', is_active: 'eq.true', order: 'name_en' }),
    c.select('branch_working_hours', { select: 'branch_id,day_of_week,is_closed,opens_at,closes_at', order: 'branch_id,day_of_week' })]);
  if (!Array.isArray(branches) || !Array.isArray(hours) || !branches.length) throw new SMAC.SmaError(502, 'The Spicy Meal App gave no branches');
  const at = now();
  const rows = branches.map((b) => {
    const days = hours.filter((h) => h.branch_id === b.id && Number.isInteger(h.day_of_week) && h.day_of_week >= 0 && h.day_of_week <= 6)
      .map((h) => ({ d: h.day_of_week, from: h.is_closed ? null : hm(h.opens_at), to: h.is_closed ? null : hm(h.closes_at) })).sort((x, y) => x.d - y.d);
    return [str(b.id, 60), str(b.lazywait_branch_id, 60) || null, plain(b.name_ar) || plain(b.name_en), plain(b.name_en) || plain(b.name_ar), str(b.address_ar), str(b.address_en), coord(b.latitude, 90), coord(b.longitude, 180), JSON.stringify(days)];
  });
  const have = () => JSON.stringify(db.prepare('SELECT app_id, lw_id, name_ar, name_en, area_ar, area_en, lat, lng, days FROM social_app_branches ORDER BY app_id').all().map((r) => Object.values(r)));
  return db.tx(() => {
    const was = have();
    db.prepare('DELETE FROM social_app_branches').run();
    const add = db.prepare('INSERT INTO social_app_branches (app_id, lw_id, name_ar, name_en, area_ar, area_en, lat, lng, days, seen_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
    for (const r of rows) add.run(...r, at);
    return have() !== was;
  });
}

/* ---------- the hours in words ---------- */
const DAYS = { ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
function clock(t, ar) {
  const [h, m] = t.split(':').map(Number), at = `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
  if (!ar) return `${at} ${h < 12 ? 'AM' : 'PM'}`;
  return `${at} ${h < 3 ? 'ليلًا' : h < 6 ? 'فجرًا' : h < 12 ? 'صباحًا' : h < 15 ? 'ظهرًا' : h < 18 ? 'عصرًا' : 'مساءً'}`;
}
/** [{d, from, to}] → "Daily 12:00 PM to 12:30 AM", or the days that differ one after another. Empty when nothing is known. */
function hoursText(days, lang) {
  const ar = lang === 'ar';
  const say = (x) => (x.from && x.to ? (x.from === x.to ? (ar ? '24 ساعة' : '24 hours') : ar ? `من ${clock(x.from, ar)} إلى ${clock(x.to, ar)}` : `${clock(x.from, ar)} to ${clock(x.to, ar)}`) : ar ? 'مغلق' : 'closed');
  const runs = [];
  for (const x of days) { const r = runs.at(-1), s = say(x); if (r && r.s === s && r.to === x.d - 1) r.to = x.d; else runs.push({ from: x.d, to: x.d, s }); }
  if (!runs.length) return '';
  if (runs.length === 1 && days.length === 7) return `${ar ? 'يوميًا' : 'Daily'} ${runs[0].s}`;
  const D = DAYS[ar ? 'ar' : 'en'];
  return runs.map((r) => `${r.from === r.to ? D[r.from] : `${D[r.from]} ${ar ? 'إلى' : 'to'} ${D[r.to]}`}: ${r.s}`).join(ar ? '، ' : ', ');
}

/* ---------- the list everyone reads ---------- */
const own = (db) => db.prepare(`SELECT b.id, b.branch_name, i.name_ar, i.area, i.hours, i.delivery_apps, i.map_url FROM branches b LEFT JOIN ig_branch_info i ON i.branch_id=b.id WHERE b.active=1 ORDER BY b.branch_name`).all();
/** Every branch: { erp (our own name, when known), ar: {name, area, hours}, en: {…}, map, delivery_apps }. */
function list(db) {
  const mine = own(db), app = db.prepare('SELECT a.*, l.branch_id FROM social_app_branches a LEFT JOIN lw_branches l ON l.lw_id=a.lw_id ORDER BY a.name_ar').all();
  if (!app.length) {
    return mine.map((b) => ({ erp: b.branch_name, ar: { name: b.name_ar || b.branch_name, area: b.area || '', hours: b.hours || '' }, en: { name: b.branch_name, area: b.area || '', hours: b.hours || '' }, map: b.map_url || null, delivery_apps: b.delivery_apps || '' }));
  }
  return app.map((a) => {
    let days = []; try { days = JSON.parse(a.days); } catch { /* shown without hours */ }
    const b = a.branch_id == null ? null : mine.find((x) => Number(x.id) === Number(a.branch_id));
    return { erp: b ? b.branch_name : null, ar: { name: a.name_ar, area: a.area_ar, hours: hoursText(days, 'ar') }, en: { name: a.name_en, area: a.area_en, hours: hoursText(days, 'en') },
      map: b?.map_url || (a.lat != null && a.lng != null ? `https://www.google.com/maps/search/?api=1&query=${a.lat},${a.lng}` : null), delivery_apps: b?.delivery_apps || '' };
  });
}
/** LazyWait branch id → { ar, en }: the name customers know, from the app when it has the branch, else from LazyWait. */
function names(db) {
  const out = {};
  for (const b of db.prepare('SELECT lw_id, name_ar, name_en FROM lw_branches').all()) out[b.lw_id] = { ar: plain(b.name_ar) || plain(b.name_en), en: plain(b.name_en) || plain(b.name_ar) };
  for (const b of db.prepare('SELECT lw_id, name_ar, name_en FROM social_app_branches WHERE lw_id IS NOT NULL').all()) out[b.lw_id] = { ar: b.name_ar, en: b.name_en };
  return out;
}
/** The same list as facts for the AI. Our own name comes first: the AI names a branch by it. */
function forAi(db) {
  const all = list(db), fromApp = !!lastRead(db);
  const lines = all.map((b) => `- ${[...new Set([b.erp, b.en.name, b.ar.name].filter(Boolean)), ...new Set([b.en.area, b.ar.area].filter(Boolean).map((a) => `area: ${a}`)),
    b.en.hours ? `hours: ${b.en.hours}` : 'hours: not known', b.delivery_apps && `delivery apps: ${b.delivery_apps}`, b.map && `map: ${b.map}`].filter(Boolean).join(' | ')}`);
  // a branch of ours the app does not name: the name only, so a complaint about it can still be filed
  if (fromApp) for (const b of own(db)) if (!all.some((x) => x.erp === b.branch_name)) lines.push(`- ${[b.branch_name, b.name_ar].filter(Boolean).join(' | ')}`);
  return lines.join('\n');
}

module.exports = { names, configured, refresh, lastRead, list, forAi, hoursText };
