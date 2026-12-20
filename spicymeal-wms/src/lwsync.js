'use strict';
// The one LazyWait orders sync. It fills the shared store (lwstore.js) that Sales Intelligence, Delivery drivers and Customer insights read.
//
// Read-only: every call goes through lwsource.readOnly(), which refuses any tool not on its allow-list (get_*, list_*, search_* only).
// Raw LazyWait answers are never logged or stored whole.
//
//   hourly pass   list_orders for today and yesterday (Riyadh calendar days), every branch, upsert on order_ref
//   night pass    get_order for orders not read in detail yet (payments, menu lines, cashier, phone → customer_key),
//                 then each finished calendar day is checked against get_sales_summary (lw_reconcile)
//   backfill      the hourly pass for a range of days (first run: 1 Oct 2026 to today, which also fills the archive's gaps)
//
// Personal data: customer_name becomes has_customer_name (yes/no); customer_phone becomes customer_key and is offered to the
// registered phone hooks (Customer insights keeps its own encrypted copy), then dropped. Delivery addresses and notes are never kept.

const S = require('./lwstore');
const LW = require('./lwsource');
const DR = require('./dtrules');

const MAX_URGENT_DETAIL = 400;   // get_order calls per hourly run for Delivery drivers' generic deliveries (same cap as its collector)

const MAX_PAGES_PER_BRANCH_DAY = 200;   // 100 orders a page
const phoneHooks = [];
/** Customer insights registers fn(db, orderRef, rawPhone) here; it runs inside the night pass before the phone is dropped. */
function onPhone(fn) { if (typeof fn === 'function') phoneHooks.push(fn); }

const isoNow = (nowMs) => new Date(nowMs).toISOString();
const riyadhDay = (ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);

/** One LazyWait order (list_orders or get_order shape) → lw_orders row. detail = the get_order answer, when read. */
function mapOrder(o, { rules, cutoffOf, secret, detail = null, nowIso }) {
  const lp = S.localParts(o.date);
  const total = S.toH(o.total);
  const pays = detail && Array.isArray(detail.payments) ? detail.payments : null;
  const [group, channel] = S.channelOf({ source: o.source, orderNumber: o.order_number, orderId: o.order_id, payLabels: (pays || []).map((p) => p && p.method) }, rules);
  const raw = o.order_type === undefined ? null : o.order_type;
  const cls = S.orderTypeClass(raw);
  const row = {
    order_ref: String(o.order_ref), lw_branch: String(o.branch_id), order_id: o.order_id ?? null, order_number: o.order_number ?? null,
    created_utc: new Date(Date.parse(o.date)).toISOString(), ...lp, biz_date: S.bizDate(lp.local_ts, cutoffOf(String(o.branch_id))),
    source: o.source ?? null, channel_group: group, channel, order_type_raw: raw, order_type_class: cls, driver_name: cls === 'Driver-named' ? raw : null,
    status: S.statusOf(o.status, total), lw_status: o.status ?? null, fulfillment_status: o.fulfillment_status ?? null,
    total_h: total, tax_n: S.toN(o.vat), discount_p: S.toP(o.discount), subtotal_h: o.subtotal == null ? null : S.toH(o.subtotal), tip_h: o.tip == null ? null : S.toH(o.tip),
    delivery_fee_h: null, other_taxes_h: null, cashier: null, terminal_id: null, customer_key: null,
    has_customer_name: o.customer_name === undefined ? null : (o.customer_name ? 1 : 0),
    staff_present: null, o2p_min: null, origin: 'SYNC', detail_at: null,
  };
  let payments, items;
  if (detail) {
    const cashier = typeof detail.cashier === 'object' && detail.cashier ? detail.cashier.name : detail.cashier;
    row.cashier = cashier ? String(cashier).slice(0, 120) : null;
    row.staff_present = row.cashier ? 1 : 0;
    row.customer_key = S.customerKey(detail.customer_phone, secret);
    row.detail_at = nowIso;
    payments = (pays || []).map((p) => ({ method: p && p.method != null ? String(p.method).slice(0, 120) : null, amount_h: S.toH(p && p.amount), pay_class: S.payClass(p || {}) }));
    items = (Array.isArray(detail.items) ? detail.items : []).map((it) => ({
      menu_item_id: it.menu_item_id ?? null, name: it.name == null ? null : String(it.name).slice(0, 200),
      quantity_m: S.toUnits(it.quantity ?? 0, 3), unit_price_n: it.unit_price == null ? null : S.toN(it.unit_price), total_n: it.total == null ? null : S.toN(it.total),
      addons: Array.isArray(it.addons) ? JSON.stringify(it.addons.map((a) => ({ name: a && a.name != null ? String(a.name).slice(0, 120) : null, quantity: a?.quantity ?? null, price: a?.price ?? null }))) : null,
      is_refunded: !!it.is_refunded,
    }));   // item notes are free text typed by staff or customers: not kept
  }
  return { row, payments, items };
}

function startRun(db, kind, from, to, nowMs) {
  return db.prepare("INSERT INTO lw_sync_runs (kind, started_at, status, date_from, date_to) VALUES (?, ?, 'RUNNING', ?, ?)").run(kind, isoNow(nowMs), from, to).lastInsertRowid;
}
function endRun(db, id, status, counts, note, nowMs, failedBranches = null) {
  db.prepare('UPDATE lw_sync_runs SET status=?, finished_at=?, orders=?, details=?, requests=?, note=?, failed_branches=? WHERE id=?')
    .run(status, isoNow(nowMs), counts.orders || 0, counts.details || 0, counts.requests || 0, note ? String(note).slice(0, 300) : null,
      failedBranches && failedBranches.length ? JSON.stringify(failedBranches) : null, id);
}

async function branches(db, source, retry, nowIso) {
  const list = await retry(() => source.listBranches());
  const out = [];
  for (const b of (list?.branches || list || [])) {
    const id = b && (b.branch_id || b.id);
    if (!id) continue;
    S.touchBranch(db, String(id), b.name || b.name_en || '', b.name_ar || '', nowIso);
    const r = db.prepare('SELECT ignored FROM lw_branches WHERE lw_id = ?').get(String(id));
    if (!r.ignored && b.is_active !== false) out.push(String(id));
  }
  return out;
}

/** List pass for calendar days [from, to]. Returns counts; a branch-day that fails after retries is reported, the rest go on. */
async function listPass(db, source, from, to, { kind = 'HOURLY', nowMs = Date.now(), sleep, urgent = true } = {}) {
  // last_listed_at is set to exactly this run's started_at (same nowMs): the Driver Tracker relies on that to tell orders that vanished.
  const nowIso = isoNow(nowMs);
  const run = startRun(db, kind, from, to, nowMs);
  const counts = { orders: 0, requests: 0 };
  const failed = [];
  const retry = (fn) => LW.withRetry(async () => { counts.requests++; return fn(); }, sleep ? { sleep } : {});
  try {
    const ids = await branches(db, source, retry, nowIso);
    const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
    const archived = db.prepare("SELECT 1 FROM lw_orders WHERE order_ref = ? AND origin = 'ARCHIVE'");
    const listedArchive = db.prepare('UPDATE lw_orders SET last_listed_at = ? WHERE order_ref = ?');
    const failedBranches = [];
    const touched = new Set();
    counts.kept_archive = 0;
    for (let day = from; day <= to; day = S.addDays(day, 1)) {
      for (const id of ids) {
        try {
          const orders = [];
          let cursor = null, pages = 0;
          do {
            const page = await retry(() => source.listOrdersPage(day, day, cursor, id));
            for (const o of page?.orders || []) orders.push(o);
            cursor = page?.next_cursor || null;
            if (++pages > MAX_PAGES_PER_BRANCH_DAY) throw new Error('too many pages');
          } while (cursor);
          db.exec('BEGIN');
          try {
            for (const o of orders) {
              if (!o || !o.order_ref || !o.date) continue;
              // the verified archive keeps its own figures; only orders it does not have are added (its gaps: REFERENCE §6)
              if (archived.get(String(o.order_ref))) { counts.kept_archive++; listedArchive.run(nowIso, String(o.order_ref)); continue; }
              const m = mapOrder(o, { rules, cutoffOf, nowIso });
              m.row.last_listed_at = nowIso;
              // a list answer never undoes detail already read (payments, channel from payment labels, customer key)
              w.write(m.row, undefined, undefined, nowIso);
              touched.add(`${m.row.lw_branch}|${m.row.biz_date}`);
              counts.orders++;
            }
            db.exec('COMMIT');
          } catch (e) { db.exec('ROLLBACK'); throw e; }
        } catch (e) { failed.push(`${id} ${day}: ${e.code || e.message}`.slice(0, 80)); failedBranches.push({ lw_branch: id, day }); }
      }
    }
    // urgent detail: Delivery drivers needs payments and staff yes/no the same day for generic deliveries (dtrules.needsDetail)
    if (urgent && kind === 'HOURLY') {
      const secret = S.secretFromEnv();
      const todo = db.prepare(`SELECT order_ref, order_type_raw order_type, source FROM lw_orders WHERE origin = 'SYNC' AND detail_at IS NULL AND cal_date BETWEEN ? AND ?
                               AND source IN ('LWAPI','DELIVERECT') ORDER BY created_utc DESC`).all(from, to).filter((o) => DR.needsDetail(o)).slice(0, MAX_URGENT_DETAIL);
      counts.details = 0;
      for (const { order_ref } of todo) {
        let d;
        try { d = await retry(() => source.getOrder(order_ref)); } catch { failed.push(`detail ${order_ref.slice(0, 8)}`); continue; }
        if (!d || !d.order_ref || !d.date) continue;
        const m = mapOrder(d, { rules, cutoffOf, secret, detail: d, nowIso });
        w.write(m.row, m.payments, m.items, nowIso);
        for (const fn of phoneHooks) { try { fn(db, order_ref, d.customer_phone ?? null); } catch (e) { console.error('Phone hook failed:', e.message); } }
        touched.add(`${m.row.lw_branch}|${m.row.biz_date}`);
        counts.details++;
      }
    }
    rebuildTouched(db, touched);
    endRun(db, run, failed.length ? 'PARTIAL' : 'OK', counts, failed.length ? `${failed.length} failed: ${failed.slice(0, 3).join('; ')}` : null, Date.now(), failedBranches);
  } catch (e) {
    endRun(db, run, 'FAILED', counts, e.code || e.message, Date.now());
    throw e;
  }
  return { run, ...counts, failed };
}

function rebuildTouched(db, touched) {
  const byBranch = new Map();
  for (const k of touched) { const [b, d] = k.split('|'); const r = byBranch.get(b) || { from: d, to: d }; if (d < r.from) r.from = d; if (d > r.to) r.to = d; byBranch.set(b, r); }
  let lo = null, hi = null;
  for (const [b, r] of byBranch) { S.rebuildDaily(db, { lwBranch: b, from: r.from, to: r.to }); if (!lo || r.from < lo) lo = r.from; if (!hi || r.to > hi) hi = r.to; }
  if (lo) S.refreshCustomers(db, { from: lo, to: hi });
}

/**
 * Night pass: get_order for up to `limit` orders without detail, newest days first, from `detailFrom` on (Riyadh calendar day).
 * Archive orders from detailFrom on are read too (menu lines; phones for Customer insights' hook).
 */
async function detailPass(db, source, { limit = 20000, detailFrom = '2026-10-01', nowMs = Date.now(), sleep, secret = S.secretFromEnv() } = {}) {
  const nowIso = isoNow(nowMs);
  const run = startRun(db, 'NIGHT', detailFrom, riyadhDay(nowMs), nowMs);
  const counts = { orders: 0, details: 0, requests: 0 };
  const retry = (fn) => LW.withRetry(async () => { counts.requests++; return fn(); }, sleep ? { sleep } : {});
  // archive orders are read too: the archive has no menu lines, and Customer insights needs their phones (via its hook)
  const origins = "('SYNC','ARCHIVE')";
  const todo = db.prepare(`SELECT order_ref FROM lw_orders WHERE detail_at IS NULL AND origin IN ${origins} AND cal_date >= ? AND cal_date < ?
                           ORDER BY cal_date DESC, order_ref LIMIT ?`).all(detailFrom, riyadhDay(nowMs), limit);
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  const touched = new Set();
  let failures = 0;
  for (const { order_ref } of todo) {
    let d;
    try { d = await retry(() => source.getOrder(order_ref)); } catch (e) { failures++; if (failures > 50) break; continue; }
    if (!d || !d.order_ref || !d.date) { failures++; continue; }
    const before = db.prepare('SELECT origin, channel_group, channel FROM lw_orders WHERE order_ref = ?').get(order_ref);
    const m = mapOrder(d, { rules, cutoffOf, secret, detail: d, nowIso });
    if (before && before.origin === 'ARCHIVE') {
      // an archive order keeps its verified figures; only what the archive lacks is added (menu lines, cashier when missing, key)
      db.prepare('UPDATE lw_orders SET detail_at = ?, customer_key = coalesce(customer_key, ?), staff_present = ?, updated_at = ? WHERE order_ref = ?')
        .run(nowIso, m.row.customer_key, m.row.staff_present, nowIso, order_ref);
      w.writeItems(order_ref, m.items);
    } else {
      w.write(m.row, m.payments, m.items, nowIso);
    }
    for (const fn of phoneHooks) { try { fn(db, order_ref, d.customer_phone ?? null); } catch (e) { console.error('Phone hook failed:', e.message); } }
    touched.add(`${m.row.lw_branch}|${m.row.biz_date}`);
    counts.details++;
  }
  rebuildTouched(db, touched);
  endRun(db, run, failures ? 'PARTIAL' : 'OK', counts, failures ? `${failures} orders could not be read` : null, Date.now());
  return { run, ...counts, failures, remaining: db.prepare(`SELECT count(*) n FROM lw_orders WHERE detail_at IS NULL AND origin IN ${origins} AND cal_date >= ?`).get(detailFrom).n };
}

/**
 * Check calendar days [from, to] of every branch against get_sales_summary: paid orders, gross (Σ PAID totals) and VAT (Σ PAID tax).
 * LazyWait's daily rows are Riyadh calendar days (verified on Nov 2026), so the comparison is by cal_date.
 */
async function reconcile(db, source, from, to, { nowMs = Date.now(), sleep } = {}) {
  const nowIso = isoNow(nowMs);
  const retry = (fn) => LW.withRetry(fn, sleep ? { sleep } : {});
  const ids = db.prepare('SELECT lw_id FROM lw_branches WHERE ignored = 0').all().map((r) => r.lw_id);
  const ours = db.prepare(`SELECT sum(status='PAID') n, coalesce(sum(CASE WHEN status='PAID' THEN total_h END),0) g,
                                  CAST(coalesce(sum(CASE WHEN status='PAID' THEN tax_n END),0) AS TEXT) v
                           FROM lw_orders WHERE lw_branch = ? AND cal_date = ?`);
  const put = db.prepare(`INSERT INTO lw_reconcile (lw_branch, cal_date, lw_orders, lw_gross_h, lw_vat_h, our_orders, our_gross_h, our_vat_h, ok, checked_at)
                          VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(lw_branch, cal_date) DO UPDATE SET lw_orders=excluded.lw_orders, lw_gross_h=excluded.lw_gross_h,
                          lw_vat_h=excluded.lw_vat_h, our_orders=excluded.our_orders, our_gross_h=excluded.our_gross_h, our_vat_h=excluded.our_vat_h,
                          ok=excluded.ok, checked_at=excluded.checked_at`);
  const out = { checked: 0, mismatched: [] };
  for (const id of ids) {
    let sum;
    try { sum = await retry(() => source.salesSummary(from, to, id)); } catch (e) { out.mismatched.push({ lw_branch: id, error: e.code || e.message }); continue; }
    const daily = new Map((sum?.daily || []).map((d) => [d.date, d]));
    for (let day = from; day <= to; day = S.addDays(day, 1)) {
      const d = daily.get(day) || { order_count: 0, gross_sales: 0, vat: 0 };
      const o = ours.get(id, day);
      const ourVat = Number((BigInt(o.v) + 5_000_000n) / 10_000_000n);
      const lw = { n: Number(d.order_count || 0), g: S.toH(d.gross_sales || 0), v: S.toH(d.vat || 0) };
      const ok = lw.n === Number(o.n || 0) && lw.g === o.g && Math.abs(lw.v - ourVat) <= 1 ? 1 : 0;   // VAT within 1 halala (rounding)
      put.run(id, day, lw.n, lw.g, lw.v, Number(o.n || 0), o.g, ourVat, ok, nowIso);
      out.checked++;
      if (!ok) out.mismatched.push({ lw_branch: id, cal_date: day, lazywait: lw, ours: { n: Number(o.n || 0), g: o.g, v: ourVat } });
    }
  }
  return out;
}

/** Menu items, for the product screens. search_menu_items has no cursor: when the first 100 do not cover the menu (has_more),
    each category seen is read on its own (category_id), so every item is reached. Arabic names come under names.ar. */
async function syncMenu(db, source, { nowMs = Date.now() } = {}) {
  const first = await LW.withRetry(() => source.searchMenu({ limit: 100 }));
  const all = new Map();
  const take = (r) => { for (const it of (r?.items || r?.menu_items || [])) { const id = it && (it.menu_item_id || it.id); if (id) all.set(String(id), it); } };
  take(first);
  let incomplete = false;
  if (first?.has_more) {
    const cats = [...new Set([...all.values()].map((it) => it.category_id).filter(Boolean))];
    for (const c of cats) {
      const r = await LW.withRetry(() => source.searchMenu({ limit: 100, category_id: String(c) }));
      take(r);
      if (r?.has_more) incomplete = true;   // a category with more than 100 items: noted, not guessed
    }
  }
  const put = db.prepare(`INSERT INTO lw_menu_items (menu_item_id, name_en, name_ar, category_en, category_ar, prices, seen_at) VALUES (?,?,?,?,?,?,?)
                          ON CONFLICT(menu_item_id) DO UPDATE SET name_en=excluded.name_en, name_ar=excluded.name_ar, category_en=excluded.category_en,
                          category_ar=coalesce(excluded.category_ar, lw_menu_items.category_ar), prices=excluded.prices, seen_at=excluded.seen_at`);
  for (const [id, it] of all) {
    const prices = (it.prices || it.sizes || []).map((p) => ({ price_id: p.price_id || p.id || null, size: p.size || p.name || null, price: p.price ?? null }));
    put.run(id, it.names?.en || it.name || it.name_en || null, it.names?.ar || it.name_ar || null, it.category || it.category_en || null,
      it.category_names?.ar || it.category_ar || null, JSON.stringify(prices), new Date(nowMs).toISOString());
  }
  return { items: all.size, incomplete };
}

/** LazyWait's discounts, for the branch POS discount list (posmenu.js fills it from here). All pages; amounts kept exact. */
async function syncDiscounts(db, source, { nowMs = Date.now() } = {}) {
  const all = [];
  let cursor = null;
  for (let page = 0; page < 20; page++) {
    const r = await LW.withRetry(() => source.listDiscounts(cursor ? { cursor } : {}));
    for (const d of (r?.discounts || [])) if (d && (d.discount_id || d.id)) all.push(d);
    cursor = r?.next_cursor || null;
    if (!cursor) break;
  }
  const seen = new Date(nowMs).toISOString();
  const put = db.prepare(`INSERT INTO lw_discounts (lw_id, name, is_percentage, amount_p, minimum_spend_p, active, auto_apply, is_promo_code, promo_code, valid_from, valid_to, branch_ids, seen_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(lw_id) DO UPDATE SET name=excluded.name, is_percentage=excluded.is_percentage, amount_p=excluded.amount_p,
      minimum_spend_p=excluded.minimum_spend_p, active=excluded.active, auto_apply=excluded.auto_apply, is_promo_code=excluded.is_promo_code, promo_code=excluded.promo_code,
      valid_from=excluded.valid_from, valid_to=excluded.valid_to, branch_ids=excluded.branch_ids, seen_at=excluded.seen_at`);
  db.tx(() => {
    for (const d of all) {
      const ids = Array.isArray(d.branch_ids) && d.branch_ids.length ? JSON.stringify(d.branch_ids.map(String).slice(0, 200)) : null;
      put.run(String(d.discount_id || d.id).slice(0, 80), d.name == null ? null : String(d.name).slice(0, 120), d.is_percentage ? 1 : 0,
        d.amount == null ? null : S.toP(d.amount), d.minimum_spend == null ? null : S.toP(d.minimum_spend), d.active === false ? 0 : 1, d.auto_apply ? 1 : 0,
        d.is_promo_code ? 1 : 0, d.promo_code == null ? null : String(d.promo_code).slice(0, 40), d.valid_from || null, d.valid_to || null, ids, seen);
    }
  });
  return { discounts: all.length };
}

/**
 * Scheduler, called every minute by the server. Hourly at :05 → list pass for yesterday and today. At 05:30 Riyadh (after the 04:00
 * business-day cut-off) → night pass, the day check of the last 3 calendar days, the menu, and the after-night hook (alerts).
 * The first time (no sync run yet) a backfill from SI_SYNC_FROM (default 2026-10-01) to today runs, one week per hour.
 */
function scheduler(db, source, { log = console, env = process.env, afterNight = null } = {}) {
  let running = false;
  const from = env.SI_SYNC_FROM || '2026-10-01';
  const limit = Number(env.SI_DETAIL_PER_NIGHT || 20000);
  const detailFrom = env.SI_DETAIL_FROM || from;
  return async function tick(nowMs = Date.now()) {
    if (running || !source) return null;
    const local = new Date(nowMs + 3 * 3600e3);
    const hh = local.getUTCHours(), mm = local.getUTCMinutes();
    const today = riyadhDay(nowMs), yesterday = S.addDays(today, -1);
    const hourKey = `${today}T${String(hh).padStart(2, '0')}`;
    running = true;
    try {
      // backfill, one week at a time, until it reaches yesterday
      const done = db.prepare("SELECT max(date_to) d FROM lw_sync_runs WHERE kind='BACKFILL' AND status IN ('OK','PARTIAL')").get().d;
      const next = done ? S.addDays(done, 1) : from;
      if (next < yesterday && mm >= 5 && !db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='BACKFILL' AND started_at >= ?").get(new Date(nowMs - 50 * 60e3).toISOString())) {
        const to = S.addDays(next, 6) < yesterday ? S.addDays(next, 6) : S.addDays(yesterday, -1);
        return await listPass(db, source, next, to, { kind: 'BACKFILL', nowMs });
      }
      if (mm >= 5 && !db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='HOURLY' AND substr(started_at,1,13) = ?").get(new Date(Date.parse(`${hourKey}:00:00+03:00`)).toISOString().slice(0, 13))) {
        return await listPass(db, source, yesterday, today, { kind: 'HOURLY', nowMs });
      }
      if ((hh > 5 || (hh === 5 && mm >= 30)) && !db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='NIGHT' AND started_at >= ?").get(new Date(Date.parse(`${today}T05:00:00+03:00`)).toISOString())) {
        const r = await detailPass(db, source, { limit, detailFrom, nowMs });
        await reconcile(db, source, S.addDays(today, -3), yesterday, { nowMs });
        try { await syncMenu(db, source, { nowMs }); } catch (e) { log.error('Menu sync failed:', e.code || e.message); }
        try { await syncDiscounts(db, source, { nowMs }); } catch (e) { log.error('Discount sync failed:', e.code || e.message); }
        if (afterNight) { try { afterNight(db, nowMs); } catch (e) { log.error('After-night job failed:', e.message); } }
        return r;
      }
      return null;
    } catch (e) {
      log.error('LazyWait sync failed:', e.code || e.message);   // never the response itself
      return null;
    } finally { running = false; }
  };
}

module.exports = { MAX_URGENT_DETAIL, mapOrder, listPass, detailPass, reconcile, syncMenu, syncDiscounts, scheduler, onPhone, phoneHooks, riyadhDay };
