'use strict';
// Customer insights: one profile per real customer (a valid Saudi mobile that is not a shared number), rebuilt from orders.
// LazyWait's own customer counters are not used: they are unreliable (brief 2.2).

const C = require('./crmcore');
const { insertMany } = require('./crmdata');

const SPARE_BRANCH = '3zyPEoR9OsbZylNfMfnl', SAFWA = 'FT4jSQkd1Bjs18Mwasdq';
/** Branch "###" counted as Safwa from 23 Aug to 18 Oct 2026 only (owner, 11 Nov 2026). */
const branchFor = (b, day) => (b === SPARE_BRANCH && day >= '2026-08-23' && day <= '2026-10-18' ? SAFWA : b);

/** Marks staff, branch and relay phones (7.3). Returns how many numbers are shared. */
function markShared(db, asOf) {
  const rows = db.prepare(`SELECT o.phone_hash h, COUNT(*) n, COUNT(DISTINCT o.day) d, p.shared_manual m
    FROM crm_orders o JOIN crm_phones p ON p.phone_hash=o.phone_hash WHERE o.day<=? GROUP BY o.phone_hash, p.shared_manual`).all(asOf);
  const now = new Date().toISOString();
  db.tx(() => {
    db.prepare('DELETE FROM crm_shared').run();
    insertMany(db, 'crm_shared', ['phone_hash', 'orders', 'active_days', 'decided_at'],
      rows.filter((r) => C.isShared({ orders: r.n, activeDays: r.d, manual: r.m === null ? undefined : !!r.m })).map((r) => [r.h, r.n, r.d, now]));
  });
  return db.prepare('SELECT COUNT(*) n FROM crm_shared').get().n;
}

/** Rebuilds crm_customers as of a Riyadh day. Returns counts. */
function rebuild(db, asOf) {
  const shared = markShared(db, asOf);
  const orders = db.prepare(`SELECT o.order_ref, o.phone_hash h, o.day, o.lw_branch, o.total, o.vat, o.channel FROM crm_orders o
    WHERE o.day<=? AND o.kind IN ('sale','zero') AND o.phone_hash IS NOT NULL AND o.phone_hash NOT IN (SELECT phone_hash FROM crm_shared)
    ORDER BY o.phone_hash, o.day`).all(asOf);
  const cat = new Map(db.prepare('SELECT menu_item_id, category FROM crm_menu').all().map((r) => [r.menu_item_id, r.category]));
  // what each customer bought, added up per meal: one query for everyone
  const lines = new Map();
  for (const r of db.prepare(`SELECT o.customer_key h, i.menu_item_id, SUM(i.quantity_m) quantity FROM lw_order_items i JOIN lw_orders o ON o.order_ref=i.order_ref JOIN crm_menu m ON m.menu_item_id=i.menu_item_id
    WHERE o.cal_date<=? AND o.status='PAID' AND o.total_h>=0 AND o.customer_key IS NOT NULL AND i.is_refunded=0 AND lower(trim(m.category)) IN (${C.FAV_CATEGORIES.map(() => '?').join(',')})
    GROUP BY o.customer_key, i.menu_item_id`).all(asOf, ...C.FAV_CATEGORIES)) { if (!lines.has(r.h)) lines.set(r.h, []); lines.get(r.h).push(r); }
  const by = new Map();
  for (const o of orders) { if (!by.has(o.h)) by.set(o.h, []); by.get(o.h).push(o); }
  const y365 = C.addDays(asOf, -364);
  const profiles = [];
  for (const [h, os] of by) {
    const days = [...new Set(os.map((o) => o.day))].sort();
    const lc = C.lifecycle(days, asOf);
    const rev = os.reduce((a, o) => a + (o.total - o.vat), 0);
    const rev365 = os.filter((o) => o.day >= y365).reduce((a, o) => a + (o.total - o.vat), 0);
    const visits365 = days.filter((d) => d >= y365).length;
    const months = new Set(days.filter((d) => d >= y365).map((d) => d.slice(0, 7))).size;
    const bc = {};
    for (const o of os) { const b = branchFor(o.lw_branch, o.day); bc[b] = (bc[b] || 0) + 1; }
    const home = Object.entries(bc).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    profiles.push({ h, first: days[0], last: days[days.length - 1], visitDays: days.length, orders: os.length,
      rev: Math.round(rev * 100) / 100, rev365: Math.round(rev365 * 100) / 100, gross: Math.round(os.reduce((a, o) => a + o.total, 0) * 100) / 100,
      ...lc, top: C.topChannel(os.map((o) => o.channel || 'unknown')), home,
      fav: C.favouriteMeal(lines.get(h) || [], (id) => cat.get(id)), frequent: visits365 >= 8 ? 1 : 0, months, visits365 });
  }
  // high spender: top 20% of last-365-day revenue among customers with any spend
  const spend = profiles.filter((p) => p.rev365 > 0).map((p) => p.rev365).sort((a, b) => b - a);
  const cut = spend.length ? spend[Math.max(0, Math.ceil(spend.length * 0.2) - 1)] : Infinity;
  const rq = C.quintiles(profiles.map((p) => -p.recency)), mq = C.quintiles(profiles.map((p) => p.rev));
  db.tx(() => {
    db.prepare('DELETE FROM crm_customers').run();
    insertMany(db, 'crm_customers', ['phone_hash', 'as_of', 'first_day', 'last_day', 'visit_days', 'orders', 'revenue', 'revenue_365', 'gross', 'usual_gap', 'cutoff', 'recency',
      'stage', 'top_channel', 'home_branch', 'favourite_item', 'high_spender', 'frequent', 'loyal', 'r', 'f', 'm'], profiles.map((p, i) => [p.h, asOf, p.first, p.last, p.visitDays, p.orders, p.rev, p.rev365, p.gross, p.usualGap, p.cutoff, p.recency,
      p.stage, p.top, p.home, p.fav, p.rev365 > 0 && p.rev365 >= cut ? 1 : 0, p.frequent, p.stage === 'active' && p.months >= 6 ? 1 : 0,
      rq[i], C.frequencyBand(p.visitDays), mq[i]]));
  });
  return { customers: profiles.length, shared, orders: orders.length };
}

/** Coverage: share of settled sales that carry a usable customer number (always shown next to customer figures). */
function coverage(db, from, to) {
  const r = db.prepare(`SELECT COUNT(*) n, SUM(CASE WHEN phone_hash IS NOT NULL AND phone_hash NOT IN (SELECT phone_hash FROM crm_shared) THEN 1 ELSE 0 END) k
    FROM crm_orders WHERE day BETWEEN ? AND ? AND kind='sale'`).get(from, to);
  return { sales: r.n, identified: r.k || 0, percent: r.n ? Math.round(((r.k || 0) / r.n) * 1000) / 10 : null };
}

module.exports = { branchFor, markShared, rebuild, coverage, SPARE_BRANCH, SAFWA };
