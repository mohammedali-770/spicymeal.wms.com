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
  return db.prepare("INSERT INTO lw_sync_runs (kind, started_at, status, date_from, date_to, heartbeat_at) VALUES (?, ?, 'RUNNING', ?, ?, ?)").run(kind, isoNow(nowMs), from, to, isoNow(Date.now())).lastInsertRowid;
}
function endRun(db, id, status, counts, note, nowMs, failedBranches = null) {
  db.prepare('UPDATE lw_sync_runs SET status=?, finished_at=?, orders=?, details=?, requests=?, note=?, failed_branches=?, resume=NULL WHERE id=?')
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

/** List pass for calendar days [from, to]. Returns counts; a branch-day that fails after retries is reported, the rest go on.
 *  deadline (ms since epoch): the pass stops before starting a branch-day or a detail read past it, keeps where it stopped in the
 *  run (resume, heartbeat_at) and returns { stopped: true }. Called again with runId, it goes on from there (Vercel gives a call
 *  60 seconds; the scheduler continues a stopped or cut-off run on the next minute). */
async function listPass(db, source, from, to, { kind = 'HOURLY', nowMs = Date.now(), sleep, urgent = true, deadline = Infinity, runId = null } = {}) {
  let run, st, nowIso;
  if (runId) {
    const r = db.prepare('SELECT * FROM lw_sync_runs WHERE id = ?').get(runId);
    run = r.id; kind = r.kind; from = r.date_from; to = r.date_to;
    // last_listed_at stays exactly the run's started_at: the Driver Tracker relies on that to tell orders that vanished.
    nowIso = r.started_at;
    try { st = r.resume ? JSON.parse(r.resume) : null; } catch { st = null; }
    db.prepare('UPDATE lw_sync_runs SET heartbeat_at=? WHERE id=?').run(isoNow(Date.now()), run);   // taken: no other call goes on with it
  } else {
    nowIso = isoNow(nowMs);
    run = startRun(db, kind, from, to, nowMs);
  }
  st ||= { phase: 'list', day: from, done: [], counts: { orders: 0, requests: 0, kept_archive: 0 }, failed: [], failedBranches: [], touched: [] };
  const counts = st.counts;
  const failed = st.failed, failedBranches = st.failedBranches;
  const touched = new Set(st.touched);
  const retry = (fn) => LW.withRetry(async () => { counts.requests++; return fn(); }, sleep ? { sleep } : {});
  const save = (paused = false) => { st.touched = [...touched]; saveProgress(db, run, st, { paused }); };
  let progressed = false;   // every call does at least one piece of work, so a run always moves on
  const late = () => progressed && Date.now() >= deadline;
  try {
    const ids = await branches(db, source, retry, nowIso);
    const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
    const archived = db.prepare("SELECT 1 FROM lw_orders WHERE order_ref = ? AND origin = 'ARCHIVE'");
    const listedArchive = db.prepare('UPDATE lw_orders SET last_listed_at = ? WHERE order_ref = ?');
    for (; st.phase === 'list' && st.day <= to; st.day = S.addDays(st.day, 1), st.done = []) {
      const day = st.day;
      for (const id of ids) {
        if (st.done.includes(id)) continue;
        if (late()) { save(true); return { run, ...counts, failed, stopped: true }; }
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
        st.done.push(id);
        progressed = true;
        save();
      }
    }
    st.phase = 'detail';
    // urgent detail: Delivery drivers needs payments and staff yes/no the same day for generic deliveries (dtrules.needsDetail)
    if (urgent && kind === 'HOURLY') {
      const secret = S.secretFromEnv();
      const all = db.prepare(`SELECT order_ref, order_type_raw order_type, source FROM lw_orders WHERE origin = 'SYNC' AND detail_at IS NULL AND cal_date BETWEEN ? AND ?
                               AND source IN ('LWAPI','DELIVERECT') ORDER BY created_utc DESC`).all(from, to);
      counts.details ||= 0;
      st.tried ||= [];
      // the cap is for the whole run, continuations included: details already read and orders that could not be read count
      const tried = new Set(st.tried);
      const budget = Math.max(0, MAX_URGENT_DETAIL - counts.details - st.tried.length);
      const todo = all.filter((o) => !tried.has(o.order_ref) && DR.needsDetail(o)).slice(0, budget);
      for (const { order_ref } of todo) {
        if (late()) { save(true); return { run, ...counts, failed, stopped: true }; }
        let d;
        try { d = await retry(() => source.getOrder(order_ref)); } catch { failed.push(`detail ${order_ref.slice(0, 8)}`); st.tried.push(order_ref); progressed = true; continue; }
        if (!d || !d.order_ref || !d.date) { st.tried.push(order_ref); progressed = true; continue; }
        const m = mapOrder(d, { rules, cutoffOf, secret, detail: d, nowIso });
        w.write(m.row, m.payments, m.items, nowIso);
        for (const fn of phoneHooks) { try { fn(db, order_ref, d.customer_phone ?? null); } catch (e) { console.error('Phone hook failed:', e.message); } }
        touched.add(`${m.row.lw_branch}|${m.row.biz_date}`);
        counts.details++;
        progressed = true;
        if (counts.details % 20 === 0) save();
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

/** Where a run stopped, and that it is alive (the scheduler continues a run whose heartbeat is older than STALE_MS). */
// paused: the run stopped at its deadline on purpose, so the next call may go on with it straight away (no heartbeat to wait out).
function saveProgress(db, run, st, { paused = false } = {}) {
  const c = st.counts || {};
  db.prepare('UPDATE lw_sync_runs SET resume=?, heartbeat_at=?, orders=?, details=?, requests=? WHERE id=?')
    .run(JSON.stringify(st), paused ? null : isoNow(Date.now()), c.orders || 0, c.details || 0, c.requests || 0, run);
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
async function detailPass(db, source, { limit = 20000, detailFrom = '2026-10-01', nowMs = Date.now(), sleep, secret = S.secretFromEnv(), deadline = Infinity, runId = null } = {}) {
  const nowIso = isoNow(nowMs);
  let run = runId, counts = { orders: 0, details: 0, requests: 0 }, failuresBefore = 0, tried = [];
  if (runId) {   // going on with tonight's pass (it stopped at the deadline or was cut off)
    const r = db.prepare('SELECT * FROM lw_sync_runs WHERE id = ?').get(runId);
    counts = { orders: 0, details: r.details || 0, requests: r.requests || 0 };
    db.prepare('UPDATE lw_sync_runs SET heartbeat_at=? WHERE id=?').run(isoNow(Date.now()), runId);
    try { const st = JSON.parse(r.resume || '{}'); failuresBefore = st.failures || 0; tried = Array.isArray(st.tried) ? st.tried : []; } catch { /* none */ }
    limit = Math.max(0, limit - counts.details - tried.length);
  } else run = startRun(db, 'NIGHT', detailFrom, riyadhDay(nowMs), nowMs);
  const retry = (fn) => LW.withRetry(async () => { counts.requests++; return fn(); }, sleep ? { sleep } : {});
  // archive orders are read too: the archive has no menu lines, and Customer insights needs their phones (via its hook)
  const origins = "('SYNC','ARCHIVE')";
  // orders that could not be read earlier tonight are skipped, so a continuation reaches the others (the LIMIT leaves room for them)
  const triedSet = new Set(tried);
  const todo = db.prepare(`SELECT order_ref FROM lw_orders WHERE detail_at IS NULL AND origin IN ${origins} AND cal_date >= ? AND cal_date < ?
                           ORDER BY cal_date DESC, order_ref LIMIT ?`).all(detailFrom, riyadhDay(nowMs), limit + tried.length)
    .filter((o) => !triedSet.has(o.order_ref)).slice(0, limit);
  const rules = S.loadRules(db), cutoffOf = S.cutoffs(db), w = S.writer(db);
  const touched = new Set();
  let failures = failuresBefore;
  const save = (paused = false) => saveProgress(db, run, { counts, failures, tried }, { paused });
  let progressed = false;   // at least one order per call
  for (const { order_ref } of todo) {
    if (progressed && Date.now() >= deadline) {
      rebuildTouched(db, touched);
      save(true);
      return { run, ...counts, failures, stopped: true };
    }
    let d;
    progressed = true;
    try { d = await retry(() => source.getOrder(order_ref)); } catch (e) { failures++; tried.push(order_ref); save(); if (failures > 50) break; continue; }
    if (!d || !d.order_ref || !d.date) { failures++; tried.push(order_ref); save(); continue; }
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
    if (counts.details % 25 === 0) save();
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

/** A reason is what staff typed at the till. A long run of digits (a phone number typed into it) is masked; the rest is kept as written. */
const cleanReason = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().replace(/[0-9\u0660-\u0669]{7,}/g, '…').slice(0, 300);

/** Losses (Sales Intelligence): why orders were voided or refunded and what each discount cost, per Riyadh calendar day.
 *  LazyWait adds both up by day, so each day is asked for on its own. Every night: yesterday and the two days before (late voids
 *  and the nightly roll-up), then older days of the last `keep` not read yet, a few a night. Stops at the deadline and goes on
 *  in the next call. */
async function syncLosses(db, source, { nowMs = Date.now(), keep = 35, perNight = 12, deadline = Infinity, sleep } = {}) {
  const today = riyadhDay(nowMs), at = new Date(nowMs).toISOString();
  const since = new Date(Date.parse(`${today}T00:00:00+03:00`)).toISOString();
  const readToday = new Set(db.prepare('SELECT day FROM lw_loss_days WHERE read_at >= ?').all(since).map((r) => r.day));
  const known = new Set(db.prepare('SELECT day FROM lw_loss_days WHERE day >= ?').all(S.addDays(today, -keep)).map((r) => r.day));
  const fresh = [1, 2, 3].map((k) => S.addDays(today, -k)).filter((d) => !readToday.has(d));
  const older = [];
  const room = Math.max(0, perNight - readToday.size - fresh.length);   // perNight days a night in all, however many calls it takes
  for (let k = 4; k <= keep && older.length < room; k++) { const d = S.addDays(today, -k); if (!known.has(d)) older.push(d); }
  const retry = sleep ? { sleep } : {};
  const del = ['lw_void_reasons', 'lw_void_people', 'lw_discount_days', 'lw_loss_days'].map((t) => db.prepare(`DELETE FROM ${t} WHERE day = ?`));
  const putDay = db.prepare(`INSERT INTO lw_loss_days (day, read_at, void_before_n, void_before_h, void_after_n, void_after_h, refund_n, refund_h, reasons_more, discount_h) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const putReason = db.prepare('INSERT INTO lw_void_reasons (day, kind, reason, n, amount_h) VALUES (?,?,?,?,?) ON CONFLICT(day, kind, reason) DO UPDATE SET n = lw_void_reasons.n + excluded.n, amount_h = lw_void_reasons.amount_h + excluded.amount_h');
  const putPerson = db.prepare('INSERT INTO lw_void_people (day, name, n, amount_h) VALUES (?,?,?,?) ON CONFLICT(day, name) DO UPDATE SET n = lw_void_people.n + excluded.n, amount_h = lw_void_people.amount_h + excluded.amount_h');
  const putCode = db.prepare('INSERT INTO lw_discount_days (day, discount_key, name, orders, applications, amount_h, orders_total_h) VALUES (?,?,?,?,?,?,?) ON CONFLICT(day, discount_key) DO NOTHING');
  const KINDS = ['void_before_payment', 'void_after_payment', 'refund'];
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  let days = 0;
  for (const day of [...fresh, ...older]) {
    if (Date.now() > deadline) return { losses_days: days, done: false };
    const r = await LW.withRetry(() => source.cancellationReasons(day, day), retry);
    const u = await LW.withRetry(() => source.discountUsage(day, day), retry);
    const k = r?.by_kind || {};
    db.tx(() => {
      for (const d of del) d.run(day);   // a day is always replaced whole
      putDay.run(day, at, num(k.void_before_payment?.count), S.toH(num(k.void_before_payment?.amount)), num(k.void_after_payment?.count), S.toH(num(k.void_after_payment?.amount)),
        num(k.refund?.count), S.toH(Math.abs(num(k.refund?.amount))), num(r?.more_reasons), S.toH(num(u?.total_discount_amount)));
      for (const x of (r?.reasons || [])) {
        if (!x || !KINDS.includes(x.kind) || !(num(x.count) > 0)) continue;
        putReason.run(day, x.kind, cleanReason(x.reason) || '—', num(x.count), S.toH(Math.abs(num(x.amount))));
      }
      for (const x of (r?.by_person || [])) {
        const name = String(x?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (name && num(x.count) > 0) putPerson.run(day, name, num(x.count), S.toH(Math.abs(num(x.amount))));
      }
      for (const d of (u?.discounts || [])) {
        const key = String(d?.discount_key ?? '').slice(0, 80);
        if (!key) continue;
        putCode.run(day, key, d.name == null ? null : String(d.name).slice(0, 120), num(d.orders_using_it), num(d.applications), S.toH(num(d.discount_amount)), d.orders_total == null ? null : S.toH(num(d.orders_total)));
      }
    });
    days += 1;
  }
  return { losses_days: days, done: true };
}

/**
 * Scheduler, called every minute by the server (on Vercel by /api/cron/minute, which has 60 seconds). Each call does one piece of
 * work until `deadline` and stops; a run that stopped (or was cut off) is continued on the next call from where it stopped.
 *   1. an unfinished list run (hourly first, then a manual one, then the backfill) whose heartbeat is older than STALE_MS
 *   2. the hourly list pass for yesterday and today, from :05 each hour
 *   3. the backfill from SI_SYNC_FROM (default 2026-10-01), one week per run, until it reaches yesterday
 *   4. from 05:30 Riyadh (after the 04:00 business-day cut-off): the night detail pass (continued until done), then the day check
 *      of the last 3 calendar days, then the menu and the after-night hook (alerts), each in its own call
 */
const STALE_MS = 75e3;          // a run's heartbeat moves after every branch-day (or every 20 detail reads)
const GIVE_UP_MS = 26 * 3600e3; // a run not finished within this is closed as FAILED
function scheduler(db, source, { log = console, env = process.env, afterNight = null } = {}) {
  let running = false;
  const from = env.SI_SYNC_FROM || '2026-10-01';
  const limit = Number(env.SI_DETAIL_PER_NIGHT || 20000);
  const detailFrom = env.SI_DETAIL_FROM || from;
  const meta = (k) => db.prepare('SELECT value FROM app_meta WHERE key = ?').get(k)?.value || null;
  const setMeta = (k, v) => db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v);
  return async function tick(nowMs = Date.now(), { deadline = Infinity } = {}) {
    if (running || !source) return null;
    const local = new Date(nowMs + 3 * 3600e3);
    const hh = local.getUTCHours(), mm = local.getUTCMinutes();
    const today = riyadhDay(nowMs), yesterday = S.addDays(today, -1);
    const hourKey = `${today}T${String(hh).padStart(2, '0')}`;
    const realNow = Date.now();
    running = true;
    try {
      // runs nobody will finish: too old, or an hourly pass replaced by a later one
      db.prepare("UPDATE lw_sync_runs SET status='FAILED', finished_at=?, note='Not finished in time', resume=NULL WHERE status='RUNNING' AND started_at < ?")
        .run(isoNow(realNow), isoNow(realNow - GIVE_UP_MS));
      const lastHourly = db.prepare("SELECT max(id) id FROM lw_sync_runs WHERE kind='HOURLY'").get().id;
      if (lastHourly) db.prepare("UPDATE lw_sync_runs SET status='FAILED', finished_at=?, note='Replaced by a later hourly pass', resume=NULL WHERE kind='HOURLY' AND status='RUNNING' AND id < ?").run(isoNow(realNow), lastHourly);
      const stale = isoNow(realNow - STALE_MS);
      // 1. go on with a list run that stopped or was cut off
      const open = db.prepare(`SELECT id FROM lw_sync_runs WHERE status='RUNNING' AND kind IN ('HOURLY','MANUAL','BACKFILL') AND (heartbeat_at IS NULL OR heartbeat_at < ?)
                               ORDER BY CASE kind WHEN 'HOURLY' THEN 0 WHEN 'MANUAL' THEN 1 ELSE 2 END, id DESC LIMIT 1`).get(stale);
      if (open) return await listPass(db, source, null, null, { runId: open.id, deadline });
      const busy = (kind) => db.prepare("SELECT 1 FROM lw_sync_runs WHERE status='RUNNING' AND kind = ?").get(kind);
      // 2. the hourly pass
      if (mm >= 5 && !db.prepare("SELECT 1 FROM lw_sync_runs WHERE kind='HOURLY' AND substr(started_at,1,13) = ?").get(new Date(Date.parse(`${hourKey}:00:00+03:00`)).toISOString().slice(0, 13))) {
        return await listPass(db, source, yesterday, today, { kind: 'HOURLY', nowMs, deadline });
      }
      // 3. the backfill, one week at a time, until it reaches yesterday
      const done = db.prepare("SELECT max(date_to) d FROM lw_sync_runs WHERE kind='BACKFILL' AND status IN ('OK','PARTIAL')").get().d;
      const next = done ? S.addDays(done, 1) : from;
      if (next < yesterday && !busy('BACKFILL')) {
        const to = S.addDays(next, 6) < yesterday ? S.addDays(next, 6) : S.addDays(yesterday, -1);
        return await listPass(db, source, next, to, { kind: 'BACKFILL', nowMs, deadline });
      }
      // 4. the night: detail pass, then the day check, then the menu and the alerts
      if (hh > 5 || (hh === 5 && mm >= 30)) {
        const since = new Date(Date.parse(`${today}T05:00:00+03:00`)).toISOString();
        const night = db.prepare("SELECT id, status, heartbeat_at FROM lw_sync_runs WHERE kind='NIGHT' AND started_at >= ? ORDER BY id DESC LIMIT 1").get(since);
        if (!night) return await detailPass(db, source, { limit, detailFrom, nowMs, deadline });
        if (night.status === 'RUNNING') {
          if (night.heartbeat_at && night.heartbeat_at >= stale) return null;   // still being worked on
          return await detailPass(db, source, { limit, detailFrom, nowMs, deadline, runId: night.id });
        }
        if (meta('lw.night_checked') !== today) {
          const r = await reconcile(db, source, S.addDays(today, -3), yesterday, { nowMs });
          setMeta('lw.night_checked', today);
          return r;
        }
        if (meta('lw.night_losses') !== today) {   // before the alerts, which read it; a failure never holds the night up
          let r = { done: true };
          try { r = await syncLosses(db, source, { nowMs, deadline }); } catch (e) { log.error('Losses sync failed:', e.code || e.message); }
          if (r.done) setMeta('lw.night_losses', today);
          return r;
        }
        if (meta('lw.night_after') !== today) {
          setMeta('lw.night_after', today);
          try { await syncMenu(db, source, { nowMs }); } catch (e) { log.error('Menu sync failed:', e.code || e.message); }
          try { await syncDiscounts(db, source, { nowMs }); } catch (e) { log.error('Discount sync failed:', e.code || e.message); }
          if (afterNight) { try { afterNight(db, nowMs); } catch (e) { log.error('After-night job failed:', e.message); } }
          return { night_done: true };
        }
      }
      return null;
    } catch (e) {
      log.error('LazyWait sync failed:', e.code || e.message);   // never the response itself
      return null;
    } finally { running = false; }
  };
}

module.exports = { STALE_MS, MAX_URGENT_DETAIL, mapOrder, listPass, detailPass, reconcile, syncMenu, syncDiscounts, syncLosses, cleanReason, scheduler, onPhone, phoneHooks, riyadhDay };
