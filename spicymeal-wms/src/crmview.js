'use strict';
// Customer insights: data health, overview, one customer's page, and the audited reveal of a number.

const { AppError } = require('./services');
const C = require('./crmcore');
const CC = require('./crmcollect');
const CP = require('./crmprofiles');
const { NUMBERS, SEE } = require('./crmcampaigns');

const must = (u, roles, what) => { if (!u || !roles.includes(u.role)) throw new AppError(403, `Only ${what} can do this`); };
const REVEALS_PER_HOUR = 60;

function health(db, user, { from, to } = {}) {
  must(user, ['ADMIN', 'CFO', 'MARKETING'], 'the administrator, marketing or the CFO');
  const t = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : db.prepare('SELECT MAX(day) d FROM crm_branch_days').get().d;
  const f = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : t ? C.addDays(t, -13) : null;
  const branches = CC.getSetting(db, 'lw_branches', []);
  const days = f ? db.prepare('SELECT * FROM crm_branch_days WHERE day BETWEEN ? AND ? ORDER BY day DESC, lw_branch').all(f, t) : [];
  return {
    from: f, to: t, branches, days,
    complete_through: CC.completeThrough(db),
    history_from: CC.getSetting(db, 'history_from', '2026-01-01'),
    backfill_next: CC.getSetting(db, 'backfill_next', null),
    problems: db.prepare("SELECT COUNT(*) n FROM crm_branch_days WHERE status<>'complete'").get().n,
    runs: db.prepare('SELECT * FROM crm_runs ORDER BY id DESC LIMIT 10').all(),
    lazywait_connected: require('./lwmcp').configured(),
    keys_set: C.keysConfigured(),
  };
}

function overview(db, user) {
  must(user, SEE, 'the administrator, marketing or the CFO');
  const asOf = db.prepare('SELECT MAX(as_of) d FROM crm_customers').get().d;
  if (!asOf) return { as_of: null, note: 'Not available: no customer profiles yet (the LazyWait pull has not completed any day).' };
  const stages = db.prepare('SELECT stage, COUNT(*) n, ROUND(SUM(revenue),2) revenue FROM crm_customers GROUP BY stage').all();
  const channels = db.prepare('SELECT top_channel channel, COUNT(*) n FROM crm_customers GROUP BY top_channel').all();
  const tags = db.prepare('SELECT SUM(high_spender) high_spender, SUM(frequent) frequent, SUM(loyal) loyal, COUNT(*) customers FROM crm_customers').get();
  return { as_of: asOf, stages, channels, tags, coverage: CP.coverage(db, C.addDays(asOf, -29), asOf),
    shared_numbers: db.prepare('SELECT COUNT(*) n FROM crm_shared').get().n,
    opted_out: db.prepare('SELECT COUNT(*) n FROM crm_phones WHERE opted_out_at IS NOT NULL').get().n,
    revenue_note: 'Revenue is net of VAT and after discounts. It is not profit.' };
}

/** One customer, found by typing their number. The number is shown masked. */
function customer(db, user, keys, { phone } = {}) {
  must(user, SEE, 'the administrator, marketing or the CFO');
  const n = C.normalizePhone(phone);
  if (n.kind !== 'mobile') throw new AppError(400, 'Type a Saudi mobile number');
  const h = C.phoneHash(keys, n.e164);
  const p = db.prepare('SELECT shared_manual, opted_out_at FROM crm_phones WHERE phone_hash=?').get(h);
  if (!p) throw new AppError(404, 'No orders with this number');
  const c = db.prepare('SELECT * FROM crm_customers WHERE phone_hash=?').get(h);
  const shared = db.prepare('SELECT orders, active_days FROM crm_shared WHERE phone_hash=?').get(h);
  const fav = c?.favourite_item ? db.prepare('SELECT name_en, name_ar FROM crm_menu WHERE menu_item_id=?').get(c.favourite_item) : null;
  const history = db.prepare(`SELECT day, lw_branch, kind, channel, total, ROUND(total-vat,2) net FROM crm_orders WHERE phone_hash=? ORDER BY day DESC, at_utc DESC LIMIT 100`).all(h);
  const campaigns = db.prepare(`SELECT c.code, c.version, m.level, r.released_at, l.send_day FROM crm_members m JOIN crm_campaigns c ON c.id=m.campaign_id
    JOIN crm_levels l ON l.campaign_id=m.campaign_id AND l.level=m.level LEFT JOIN crm_released r ON r.campaign_id=m.campaign_id AND r.phone_hash=m.phone_hash WHERE m.phone_hash=?`).all(h);
  return { id: h, masked: C.maskPhone(n.e164), opted_out: !!p.opted_out_at, shared: !!shared, profile: c || null, favourite: fav, history, campaigns, can_reveal: NUMBERS.includes(user.role) };
}

/** Shows one full number to a permitted user; logged and limited to 60 an hour. */
function reveal(db, user, keys, { id } = {}) {
  must(user, NUMBERS, 'the administrator or marketing');
  const since = new Date(Date.now() - 3600e3).toISOString();
  const n = db.prepare("SELECT COUNT(*) n FROM crm_access WHERE user_id=? AND action='reveal' AND at>?").get(user.id, since).n;
  if (n >= REVEALS_PER_HOUR) throw new AppError(429, 'Too many numbers shown in the last hour. Try again later.');
  const p = db.prepare('SELECT phone_enc FROM crm_phones WHERE phone_hash=?').get(String(id || ''));
  if (!p) throw new AppError(404, 'Not found');
  db.prepare('INSERT INTO crm_access (at, user_id, action, phone_hash, rows) VALUES (?,?,?,?,1)').run(new Date().toISOString(), user.id, 'reveal', String(id));
  return { phone: C.decryptPhone(keys, p.phone_enc) };
}

/** The owner's override: a number is (or is not) a shared staff/branch/relay phone. */
function setShared(db, user, keys, { id, shared } = {}) {
  must(user, ['ADMIN'], 'the administrator');
  const r = db.prepare('UPDATE crm_phones SET shared_manual=? WHERE phone_hash=?').run(shared === null ? null : shared ? 1 : 0, String(id || ''));
  if (!r.changes) throw new AppError(404, 'Not found');
  require('./services').audit(db, user, 'UPDATE', 'crm_phone', null, `Shared-number decision set to ${shared === null ? 'by rule' : shared ? 'shared' : 'not shared'}`);
  return { ok: true };
}

module.exports = { health, overview, customer, reveal, setShared };
