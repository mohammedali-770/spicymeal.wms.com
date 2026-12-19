'use strict';
// Customer insights: pulling orders from LazyWait, linking each order to a phone number, and checking every branch-day
// against LazyWait's own totals (brief 5.1). Read-only: nothing is ever written back to LazyWait.
//
// Stored per order: amounts, status, channel, the keyed hash of a valid Saudi mobile, and the lines (item id, quantity, amount).
// Never stored: customer names, cashier names, notes, raw phone numbers (only encrypted in crm_phones).
// Logged (crm_runs): counts and error codes only.

const C = require('./crmcore');
const { withRetry } = require('./crmsource');

const nowIso = () => new Date().toISOString();
const KNOWN_TYPES = new Set(['pickup', 'pick up', 'pick-up', 'takeaway', 'take away', 'استلام', 'سفري', 'delivery', 'توصيل', 'dine_in', 'dine in', 'محلي']);
const cleanType = (t) => (KNOWN_TYPES.has(String(t || '').trim().toLowerCase()) ? String(t).trim().toLowerCase() : null);
const DETAIL_KINDS = new Set(['sale', 'zero', 'refund']);
const r2 = (x) => Math.round(Number(x || 0) * 100) / 100;

function getSetting(db, key, dflt = null) {
  const r = db.prepare('SELECT value FROM crm_settings WHERE key=?').get(key);
  return r ? JSON.parse(r.value) : dflt;
}
function setSetting(db, key, value) {
  db.prepare('INSERT INTO crm_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
}

/** Saves one list_orders row. Keeps the detail when nothing that matters changed. */
function upsertOrder(db, o) {
  const kind = C.orderKind(o);
  const old = db.prepare('SELECT status, total FROM crm_orders WHERE order_ref=?').get(o.order_ref);
  const changed = !old || old.status !== o.status || r2(old.total) !== r2(o.total);
  db.prepare(`INSERT INTO crm_orders (order_ref, lw_branch, day, at_utc, status, kind, order_type, source, total, subtotal, vat, discount, detailed, fetched_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?)
    ON CONFLICT(order_ref) DO UPDATE SET lw_branch=excluded.lw_branch, day=excluded.day, at_utc=excluded.at_utc, status=excluded.status, kind=excluded.kind,
      order_type=excluded.order_type, source=excluded.source, total=excluded.total, subtotal=excluded.subtotal, vat=excluded.vat, discount=excluded.discount,
      detailed=CASE WHEN ? THEN 0 ELSE crm_orders.detailed END, fetched_at=excluded.fetched_at`)
    .run(o.order_ref, o.branch_id, C.riyadhDay(o.date), o.date || null, o.status || null, kind, cleanType(o.order_type),
      o.source ? String(o.source).slice(0, 40) : null, r2(o.total), r2(o.subtotal), r2(o.vat), r2(o.discount), nowIso(), changed ? 1 : 0);
  return { kind, needsDetail: DETAIL_KINDS.has(kind) && (changed || !db.prepare('SELECT detailed FROM crm_orders WHERE order_ref=?').get(o.order_ref).detailed) };
}

/** Saves get_order's phone (hashed + encrypted), channel and lines. Names, cashier and notes are dropped here. */
function saveDetail(db, keys, d) {
  const ph = C.normalizePhone(d.customer_phone);
  let hash = null;
  if (ph.kind === 'mobile') {
    hash = C.phoneHash(keys, ph.e164);
    if (!db.prepare('SELECT 1 FROM crm_phones WHERE phone_hash=?').get(hash)) {
      db.prepare('INSERT INTO crm_phones (phone_hash, phone_enc, first_seen) VALUES (?,?,?)').run(hash, C.encryptPhone(keys, ph.e164), nowIso());
    }
  }
  const channel = C.orderChannel({ payments: d.payments || [], order_type: d.order_type });
  db.prepare('UPDATE crm_orders SET phone_kind=?, phone_hash=?, channel=?, detailed=1 WHERE order_ref=?').run(ph.kind, hash, channel, d.order_ref);
  db.prepare('DELETE FROM crm_order_lines WHERE order_ref=?').run(d.order_ref);
  const ins = db.prepare('INSERT INTO crm_order_lines (order_ref, line_no, menu_item_id, quantity, unit_price, total, is_refunded) VALUES (?,?,?,?,?,?,?)');
  (d.items || []).forEach((l, i) => ins.run(d.order_ref, i + 1, l.menu_item_id ? String(l.menu_item_id).slice(0, 64) : null, Number(l.quantity || 0), r2(l.unit_price), r2(l.total), l.is_refunded ? 1 : 0));
}

/** Compares a stored branch-day with LazyWait's summary and records the result. */
function reconcile(db, branch, day, summary) {
  const ours = db.prepare(`SELECT COUNT(*) n, SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) settled, COALESCE(SUM(CASE WHEN status='paid' THEN total END),0) gross,
      SUM(CASE WHEN detailed=0 AND kind IN ('sale','zero','refund') THEN 1 ELSE 0 END) undetailed
    FROM crm_orders WHERE lw_branch=? AND day=?`).get(branch, day);
  const lwSettled = Number(summary?.order_count ?? NaN), lwGross = Number(summary?.gross_sales ?? NaN);
  const tol = Math.max(0.05, Math.abs(lwGross) * 0.0001);
  const match = Number(ours.settled || 0) === lwSettled && Math.abs(r2(ours.gross) - lwGross) <= tol;
  const status = !match ? 'mismatch' : ours.undetailed ? 'pending' : 'complete';
  db.prepare(`INSERT INTO crm_branch_days (lw_branch, day, rows, settled, gross, lw_settled, lw_gross, lw_net, lw_vat, lw_discounts, undetailed, status, checked_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(lw_branch, day) DO UPDATE SET rows=excluded.rows, settled=excluded.settled, gross=excluded.gross,
      lw_settled=excluded.lw_settled, lw_gross=excluded.lw_gross, lw_net=excluded.lw_net, lw_vat=excluded.lw_vat, lw_discounts=excluded.lw_discounts,
      undetailed=excluded.undetailed, status=excluded.status, checked_at=excluded.checked_at`)
    .run(branch, day, ours.n, ours.settled || 0, r2(ours.gross), Number.isFinite(lwSettled) ? lwSettled : null, Number.isFinite(lwGross) ? lwGross : null,
      summary?.net_sales ?? null, summary?.vat ?? null, summary?.discounts ?? null, ours.undetailed || 0, status, nowIso());
  return status;
}

/** Refreshes the list of LazyWait branches (ids and names only). */
async function refreshBranches(db, src, opts = {}) {
  const res = await withRetry(() => src.listBranches(), opts);
  const list = (res?.branches || res?.items || []).map((b) => ({ id: String(b.branch_id || b.id), name: String(b.name || b.name_en || b.branch_name || b.id).slice(0, 80), active: b.is_active !== false }));
  if (list.length) setSetting(db, 'lw_branches', list);
  return list;
}

/** Collects one Riyadh day for the given branches: orders, their detail, and the check against LazyWait's totals. */
async function collectDay(db, src, keys, day, branchIds, opts = {}) {
  const stats = { calls: 0, orders: 0, detailed: 0, errors: 0, statuses: {} };
  const budget = opts.budget || { left: Infinity };
  for (const branch of branchIds) {
    try {
      let cursor = null;
      const todo = [];
      do {
        if (budget.left-- <= 0) throw Object.assign(new Error('call budget used up'), { code: 'BUDGET' });
        const page = await withRetry(() => src.listOrdersPage(day, branch, cursor), opts);
        stats.calls++;
        db.tx(() => {
          for (const o of page?.orders || []) {
            if (!o?.order_ref) continue;
            stats.orders++;
            if (upsertOrder(db, o).needsDetail) todo.push(o.order_ref);
          }
        });
        cursor = page?.next_cursor || null;
      } while (cursor);
      const pend = db.prepare(`SELECT order_ref FROM crm_orders WHERE lw_branch=? AND day=? AND detailed=0 AND kind IN ('sale','zero','refund')`).all(branch, day).map((r) => r.order_ref);
      for (const ref of new Set([...todo, ...pend])) {
        if (budget.left-- <= 0) throw Object.assign(new Error('call budget used up'), { code: 'BUDGET' });
        const d = await withRetry(() => src.getOrder(ref), opts);
        stats.calls++;
        if (d?.order_ref === ref) { db.tx(() => saveDetail(db, keys, d)); stats.detailed++; }
        if (opts.gapMs) await new Promise((r) => setTimeout(r, opts.gapMs));
      }
      if (budget.left-- <= 0) throw Object.assign(new Error('call budget used up'), { code: 'BUDGET' });
      const sum = await withRetry(() => src.salesSummary(day, branch), opts);
      stats.calls++;
      const st = reconcile(db, branch, day, sum);
      stats.statuses[st] = (stats.statuses[st] || 0) + 1;
    } catch (e) {
      if (e.code === 'BUDGET' || e.code === 'LW_AUTH' || e.code === 'LW_TOOL_REFUSED') throw Object.assign(e, { stats });
      stats.errors++;
      stats.statuses.error = (stats.statuses.error || 0) + 1;
    }
  }
  return stats;
}

/** True when every active branch is complete for that day. Campaign lists and results may use only such days. */
function dayComplete(db, day) {
  const branches = (getSetting(db, 'lw_branches', []) || []).filter((b) => b.active).map((b) => b.id);
  if (!branches.length) return false;
  const ok = db.prepare(`SELECT COUNT(*) n FROM crm_branch_days WHERE day=? AND status='complete' AND lw_branch IN (${branches.map(() => '?').join(',')})`).get(day, ...branches).n;
  return ok === branches.length;
}

/** The last day D such that every day from the history start to D is complete (or null). */
function completeThrough(db) {
  const from = getSetting(db, 'history_from', '2026-01-01');
  const branches = (getSetting(db, 'lw_branches', []) || []).filter((b) => b.active).map((b) => b.id);
  if (!branches.length) return null;
  const rows = db.prepare(`SELECT day, COUNT(*) n FROM crm_branch_days WHERE day>=? AND status='complete' AND lw_branch IN (${branches.map(() => '?').join(',')}) GROUP BY day ORDER BY day`)
    .all(from, ...branches);
  let expect = from, last = null;
  for (const r of rows) {
    if (r.day !== expect || r.n !== branches.length) break;
    last = r.day; expect = C.addDays(r.day, 1);
  }
  return last;
}

/** Menu ids, names and categories (for favourite meals). */
async function refreshMenu(db, src, opts = {}) {
  const res = await withRetry(() => src.menuPage({}), opts);
  let n = 0;
  const seen = new Set();
  const save = (items) => db.tx(() => {
    for (const it of items || []) {
      if (!it?.menu_item_id || seen.has(it.menu_item_id)) continue;
      seen.add(it.menu_item_id); n++;
      db.prepare(`INSERT INTO crm_menu (menu_item_id, name_en, name_ar, category, updated_at) VALUES (?,?,?,?,?)
        ON CONFLICT(menu_item_id) DO UPDATE SET name_en=excluded.name_en, name_ar=excluded.name_ar, category=excluded.category, updated_at=excluded.updated_at`)
        .run(it.menu_item_id, String(it.names?.en || it.name || '').slice(0, 120), String(it.names?.ar || '').slice(0, 120), String(it.category || '').slice(0, 60), nowIso());
    }
  });
  save(res?.items);
  // search has no cursor: when there are more, read category by category
  if (res?.has_more) {
    const cats = [...new Set((res.items || []).map((i) => i.category_id).filter(Boolean))];
    for (const cat of cats) save((await withRetry(() => src.menuPage({ category_id: cat }), opts))?.items);
  }
  return n;
}

/**
 * One night's work: the last 14 days again (late voids and refunds), then as much of the history backfill as the budget allows.
 * Returns the run record. today = Riyadh day; the newest day pulled is yesterday.
 */
async function nightly(db, src, keys, { today, budgetCalls = 40000, gapMs = 0, sleep, kind = 'nightly' } = {}) {
  const run = db.prepare('INSERT INTO crm_runs (started_at, kind, calls, orders, detailed, errors) VALUES (?,?,0,0,0,0)').run(nowIso(), kind).lastInsertRowid;
  const budget = { left: budgetCalls };
  const opts = { budget, gapMs, ...(sleep ? { sleep } : {}) };
  const tot = { calls: 0, orders: 0, detailed: 0, errors: 0 };
  const days = [];
  let note = null;
  const add = (s) => { for (const k of Object.keys(tot)) tot[k] += s[k] || 0; };
  try {
    const branches = (await refreshBranches(db, src, opts)).filter((b) => b.active).map((b) => b.id);
    tot.calls++;
    if (!getSetting(db, 'menu_at') || getSetting(db, 'menu_at') < C.addDays(today, -7)) { await refreshMenu(db, src, opts); setSetting(db, 'menu_at', today); }
    const yesterday = C.addDays(today, -1);
    for (let i = 13; i >= 0; i--) {
      const d = C.addDays(yesterday, -i);
      if (d < getSetting(db, 'history_from', '2026-01-01')) continue;
      add(await collectDay(db, src, keys, d, branches, opts)); days.push(d);
    }
    // backfill: oldest missing day first, up to 15 days before yesterday
    const from = getSetting(db, 'history_from', '2026-01-01');
    for (let d = getSetting(db, 'backfill_next', from); d <= C.addDays(yesterday, -14); d = C.addDays(d, 1)) {
      if (dayComplete(db, d)) { setSetting(db, 'backfill_next', C.addDays(d, 1)); continue; }
      add(await collectDay(db, src, keys, d, branches, opts)); days.push(d);
      setSetting(db, 'backfill_next', C.addDays(d, 1));   // a day that does not reconcile shows on the data health screen and can be pulled again from there
    }
  } catch (e) {
    if (e.stats) add(e.stats);
    note = e.code === 'BUDGET' ? 'stopped: call budget for tonight used up' : `stopped: ${e.code || 'error'}`;
  }
  db.prepare('UPDATE crm_runs SET finished_at=?, days=?, calls=?, orders=?, detailed=?, errors=?, note=? WHERE id=?')
    .run(nowIso(), days.length ? `${days[0]} … ${days[days.length - 1]} (${days.length})` : null, tot.calls, tot.orders, tot.detailed, tot.errors, note, run);
  return db.prepare('SELECT * FROM crm_runs WHERE id=?').get(run);
}

module.exports = { getSetting, setSetting, upsertOrder, saveDetail, reconcile, refreshBranches, refreshMenu, collectDay, dayComplete, completeThrough, nightly };
