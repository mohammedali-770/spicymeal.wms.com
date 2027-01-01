'use strict';
// Spicy Meal App: a branch's details, opening hours and delivery zone, changed from the ERP.
// Reads use the app's service key (src/smaclient.js); every change goes through the app's ERP account
// (src/smaadmin.js), so the app's own rules apply exactly as in its console, and every change is written to the ERP
// change log with the person who made it. Pausing delivery for a while stays in src/smaedit.js.

const S = require('./services');
const A = require('./smaadmin');
const SC = require('./smaclient');
const { SmaError } = SC;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ZONE_MAX = 300 * 1024; // a drawn delivery zone is a few kilobytes; anything this big is not one
const BRANCH = 'id,name_en,name_ar,address_en,address_ar,phone,email,latitude,longitude,is_active,delivery_enabled,pickup_enabled,delivery_temporarily_closed,delivery_closed_until,delivery_fee,min_delivery_order,estimated_delivery_minutes,lazywait_branch_id';

const id = (v, what) => { if (!UUID.test(String(v || ''))) throw new SmaError(400, `Choose a valid ${what}`); return String(v).toLowerCase(); }; // what: branch
const one = (rows, what) => { if (!Array.isArray(rows) || !rows.length) throw new SmaError(404, `${what} not found in the app`); return rows[0]; }; // what: Branch
const yes = (v) => v === true || v === 'true' || v === 'on' || v === '1' || v === 1;
function log(db, user, action, summary, details) {
  S.audit(db, user, action, 'sma', null, summary, details);
}
const text = (v, max, what, required = false) => { // what: English name, Arabic name, English address, Arabic address
  const s = String(v ?? '').trim();
  if (!s && required) throw new SmaError(400, `Enter the ${what}`);
  if (s.length > max) throw new SmaError(400, `Too long (${max} characters at most)`);
  return s || null;
};
function num(v, min, max, what, { whole = false, empty = false } = {}) { // what: delivery fee, minimum order, delivery minutes, latitude, longitude
  const s = String(v ?? '').trim();
  if (s === '' && empty) return null;
  const n = Number(s);
  if (s === '' || !Number.isFinite(n)) throw new SmaError(400, `Enter the ${what}`);
  if (whole && !Number.isInteger(n)) throw new SmaError(400, `The ${what} must be a whole number`);
  if (n < min || n > max) throw new SmaError(400, `The ${what} must be between ${min} and ${max}`);
  return n;
}
const branchName = (b) => b?.name_en || b?.id;

// ───────────── reading ─────────────
/** One branch with its opening hours and active delivery zone. */
async function detail(branchId, c = SC.fromEnv()) {
  const bid = id(branchId, 'branch');
  const [branch, hours, zones] = await Promise.all([
    c.select('branches', { select: BRANCH, id: `eq.${bid}` }).then((r) => one(r, 'Branch')),
    c.select('branch_working_hours', { select: 'day_of_week,is_closed,opens_at,closes_at', branch_id: `eq.${bid}`, order: 'day_of_week.asc' }),
    c.select('branch_delivery_zones', { select: 'id,name,zone_geojson,updated_at', branch_id: `eq.${bid}`, is_active: 'eq.true', limit: '1' }),
  ]);
  const hm = (t) => (typeof t === 'string' ? t.slice(0, 5) : null);
  return {
    branch,
    hours: [0, 1, 2, 3, 4, 5, 6].map((d) => {
      const h = hours.find((x) => Number(x.day_of_week) === d);
      return h ? { day_of_week: d, set: true, is_closed: !!h.is_closed, opens_at: hm(h.opens_at), closes_at: hm(h.closes_at) } : { day_of_week: d, set: false, is_closed: false, opens_at: null, closes_at: null };
    }),
    zone: zones[0] ? { ...zones[0], points: zonePoints(zones[0].zone_geojson) } : null,
  };
}
/** How many corner points a zone has (shown on the branch's page and in the change log). */
function zonePoints(g) {
  const rings = g?.type === 'Polygon' ? g.coordinates : g?.type === 'MultiPolygon' ? (g.coordinates || []).flat() : [];
  return (rings || []).reduce((n, r) => n + (Array.isArray(r) ? Math.max(0, r.length - 1) : 0), 0);
}

// ───────────── changing ─────────────
/** The branch form. A field left out is not changed; only what changed is written and logged. */
function branchFields(body) {
  const out = {
    name_en: text(body.name_en, 120, 'English name', true), name_ar: text(body.name_ar, 120, 'Arabic name', true),
    address_en: text(body.address_en, 300, 'English address'), address_ar: text(body.address_ar, 300, 'Arabic address'),
    phone: text(body.phone, 20, 'phone'), email: text(body.email, 120, 'email'),
    delivery_fee: num(body.delivery_fee, 0, 1000, 'delivery fee'),
    min_delivery_order: num(body.min_delivery_order, 0, 10000, 'minimum order'),
    estimated_delivery_minutes: num(body.estimated_delivery_minutes, 1, 300, 'delivery minutes', { whole: true, empty: true }),
    latitude: num(body.latitude, -90, 90, 'latitude', { empty: true }),
    longitude: num(body.longitude, -180, 180, 'longitude', { empty: true }),
  };
  // Left out: not changed. The app opens and closes a branch by itself at its opening hours, so the page sends these only
  // when the person moved the tick: a page opened before the branch opened must not close it again on Save.
  for (const k of ['is_active', 'delivery_enabled', 'pickup_enabled']) if (body[k] !== undefined) out[k] = yes(body[k]);
  if (out.phone && !/^\+?[0-9][0-9 ]{6,18}$/.test(out.phone)) throw new SmaError(400, 'Enter a valid phone number');
  if (out.email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(out.email)) throw new SmaError(400, 'Enter a valid email');
  if ((out.latitude == null) !== (out.longitude == null)) throw new SmaError(400, 'Enter both the latitude and the longitude, or neither');
  return out;
}
async function editBranch(db, user, branchId, body, s = A.fromEnv()) {
  const bid = id(branchId, 'branch');
  const f = branchFields(body);
  const before = one(await s.rest('GET', 'branches', { query: { select: BRANCH, id: `eq.${bid}` } }), 'Branch');
  const changed = Object.fromEntries(Object.entries(f).filter(([k, v]) => String(v ?? '') !== String(before[k] ?? '')));
  if (!Object.keys(changed).length) return before;
  const row = one(await s.rest('PATCH', 'branches', { query: { id: `eq.${bid}`, select: BRANCH }, body: changed }), 'Branch');
  log(db, user, 'sma.branch_edit', `App branch changed: ${branchName(row)} (${Object.keys(changed).join(', ')})`,
    { branch_id: bid, before: Object.fromEntries(Object.keys(changed).map((k) => [k, before[k]])), after: changed });
  return row;
}

/** The week's opening hours: seven days, each closed or open from–to (a closing time before the opening time runs past midnight). */
async function saveHours(db, user, branchId, body, s = A.fromEnv()) {
  const bid = id(branchId, 'branch');
  const days = Array.isArray(body.days) ? body.days : [];
  if (days.length !== 7) throw new SmaError(400, 'Enter the hours for all seven days');
  const seen = new Set();
  const out = days.map((d) => {
    const dow = Number(d.day_of_week);
    if (!Number.isInteger(dow) || dow < 0 || dow > 6 || seen.has(dow)) throw new SmaError(400, 'Enter the hours for all seven days');
    seen.add(dow);
    if (yes(d.is_closed)) return { day_of_week: dow, is_closed: true, opens_at: null, closes_at: null };
    if (!HM.test(String(d.opens_at || '')) || !HM.test(String(d.closes_at || ''))) throw new SmaError(400, 'An open day needs an opening and a closing time');
    if (d.opens_at === d.closes_at) throw new SmaError(400, 'The opening and closing times cannot be the same');
    return { day_of_week: dow, is_closed: false, opens_at: d.opens_at, closes_at: d.closes_at };
  }).sort((a, b) => a.day_of_week - b.day_of_week);
  const b = one(await s.rest('GET', 'branches', { query: { select: 'id,name_en', id: `eq.${bid}` } }), 'Branch');
  await s.rpc('admin_upsert_branch_working_hours', { p_branch_id: bid, p_days: out });
  log(db, user, 'sma.branch_hours', `App branch opening hours changed: ${branchName(b)}`, { branch_id: bid, days: out });
  return { ok: true };
}

/** A delivery zone from the map: a GeoJSON Polygon, or a MultiPolygon when the branch has several areas. */
function zoneGeometry(g) {
  if (!['Polygon', 'MultiPolygon'].includes(g?.type) || !Array.isArray(g.coordinates)) throw new SmaError(400, 'The delivery zone must be an area on the map');
  if (JSON.stringify(g).length > ZONE_MAX) throw new SmaError(400, 'The delivery zone has too many corners');
  const ok = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
  const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
  if (!rings.length || !rings.every((r) => Array.isArray(r) && r.every(ok))) throw new SmaError(400, 'The delivery zone has a point that is not on the map');
  if (!rings.every((r) => r.length >= 4)) throw new SmaError(400, 'The zone needs at least three corners');
  return { type: g.type, coordinates: g.coordinates };
}
/** Saves one branch's areas from the map, or removes its zone when it has none left. `seen` is the zone the map was
 *  drawn with (each save makes a new one): if somebody changed it since, nothing is written. */
async function setZone(db, user, branchId, body, s = A.fromEnv()) {
  const bid = id(branchId, 'branch');
  const geo = body.geojson === null ? null : zoneGeometry(body.geojson);
  const b = one(await s.rest('GET', 'branches', { query: { select: 'id,name_en', id: `eq.${bid}` } }), 'Branch');
  const [before = null] = await s.rest('GET', 'branch_delivery_zones', { query: { select: 'id,name,zone_geojson', branch_id: `eq.${bid}`, is_active: 'eq.true', limit: '1' } });
  if ((before?.id || null) !== (body.seen || null)) throw new SmaError(409, 'Somebody changed this delivery zone since you opened the map. Open the map again.');
  if (!geo) {
    await s.rpc('clear_branch_delivery_zone', { p_branch_id: bid });
    log(db, user, 'sma.zone_clear', `App delivery zone removed: ${branchName(b)}`, { branch_id: bid, before: before?.zone_geojson || null });
    return { zone_id: null };
  }
  const row = await s.rpc('set_branch_delivery_zone', { p_branch_id: bid, p_geojson: geo, p_name: before?.name || null, p_is_active: true });
  log(db, user, 'sma.zone_set', `App delivery zone set: ${branchName(b)} (${zonePoints(geo)} corners)`, { branch_id: bid, before: before?.zone_geojson || null, geojson: geo });
  return { zone_id: row?.id || null };
}

/** A branch with no orders can be deleted (the app keeps a branch that has any); otherwise hide it instead. */
async function deleteBranch(db, user, branchId, s = A.fromEnv(), c = SC.fromEnv()) {
  const bid = id(branchId, 'branch');
  const before = one(await s.rest('GET', 'branches', { query: { select: BRANCH, id: `eq.${bid}` } }), 'Branch');
  const [orders, sessions] = await Promise.all([
    c.select('orders', { select: 'id', branch_id: `eq.${bid}`, limit: '1' }, { count: true }),
    c.select('checkout_sessions', { select: 'id', branch_id: `eq.${bid}`, limit: '1' }, { count: true }),
  ]);
  if (orders.total || sessions.total) throw new SmaError(409, 'This branch has orders, so it cannot be deleted. Untick "Shown in the app" to hide it instead.');
  await s.rest('DELETE', 'branches', { query: { id: `eq.${bid}` } }).catch((e) => {
    if (e.dbCode === '23503') throw new SmaError(409, 'This branch has orders, so it cannot be deleted. Untick "Shown in the app" to hide it instead.');
    throw e;
  });
  log(db, user, 'sma.branch_delete', `App branch deleted: ${branchName(before)}`, { branch_id: bid, before });
  return { ok: true };
}

module.exports = { detail, editBranch, saveHours, setZone, deleteBranch, zoneGeometry, branchFields };
