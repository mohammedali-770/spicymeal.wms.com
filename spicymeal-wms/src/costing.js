'use strict';
// Costing, taken over from the ERP project's design:
//   • Average cost (optional, switched on by accounts): every priced supplier delivery, and every batch that makes one
//     product, sets the item's cost price to the moving average of what was on the shelf and what came in. It is
//     written as an ordinary cost price from the delivery's date, so every report and the books use it the usual way
//     and an earlier figure never changes.
//   • Transfer prices: what a branch is charged for an item, from a date, with history.
//   • Recipe cost and food cost %: what a factory product costs to make at today's cost prices, against its
//     transfer price.
// Money is whole halalas (1 SAR = 100).
const S = require('./services');
const { FACTORY_ID } = require('./db');

const { AppError, bad, conflict, id, money, reqDate, audit, now, today } = S;
const ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const READERS = [ACC, CFO, ADM];
const readOnly = (u) => { if (!READERS.includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const setters = (u) => { if (![ACC, CFO].includes(u.role)) throw new AppError(403, 'Only accounts or the CFO can do this'); };
const str = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const sar = (h) => (h / 100).toFixed(2);

const costAt = (db, itemId, d) => db.prepare('SELECT unit_cost_h FROM item_costs WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1').get(itemId, d)?.unit_cost_h ?? null;
const priceAt = (db, itemId, d) => db.prepare('SELECT price_h FROM transfer_prices WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1').get(itemId, d)?.price_h ?? null;

// ───────────────────────── average cost ─────────────────────────
const AUTO_KEY = 'costing.auto_average';
const autoAverageOn = (db) => db.prepare('SELECT value FROM app_meta WHERE key=?').get(AUTO_KEY)?.value === '1';

function settings(db, user) {
  readOnly(user);
  return { auto_average: autoAverageOn(db) };
}
function setSettings(db, user, { auto_average }) {
  setters(user);
  const on = !!auto_average;
  return db.tx(() => {
    if (on !== autoAverageOn(db)) {
      db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(AUTO_KEY, on ? '1' : '0');
      audit(db, user, 'COSTING_CHANGED', 'setting', null, on ? 'Average cost switched on: priced deliveries and batches now set cost prices' : 'Average cost switched off: cost prices are set by hand only');
    }
    return { auto_average: on };
  });
}

// The new average after `qty` units came in at `unitH` each, when `before` units were on the shelf at the cost price.
function average(before, cost, qty, unitH) {
  if (cost === null || before <= 0) return unitH;
  return Math.round((before * cost + qty * unitH) / (before + qty));
}
// Called inside the delivery's or batch's transaction, before its stock is posted. lines: [{ itemId, qty, unitH }]
function applyAverage(db, user, { date, lines, what }) {
  if (!autoAverageOn(db)) return [];
  const ins = db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, note, created_by, created_at) VALUES (?,?,?,?,?,?)');
  const changed = [];
  for (const l of lines) {
    if (l.unitH === null || l.unitH === undefined || !(l.qty > 0)) continue;
    const cost = costAt(db, l.itemId, date);
    const next = average(S.stockOf(db, l.itemId), cost, l.qty, l.unitH);
    if (next === cost) continue;
    ins.run(l.itemId, next, date, `Average after ${what}`.slice(0, 200), user.id, now());
    changed.push({ item_id: l.itemId, from: cost, to: next });
  }
  // a delivery entered late: a cost price that started after its date hides the new average, so today's price takes the goods in too
  for (const l of lines) {
    if (l.unitH === null || l.unitH === undefined || !(l.qty > 0)) continue;
    if (!db.prepare('SELECT 1 FROM item_costs WHERE item_id=? AND effective_from>? AND effective_from<=? LIMIT 1').get(l.itemId, date, today())) continue;
    setToday(db, user, changed, l.itemId, average(S.stockOf(db, l.itemId), costAt(db, l.itemId, today()), l.qty, l.unitH), what);
  }
  return tellChanged(db, user, what, changed);
}
// A new cost price from today. An earlier day's figure never changes.
function setToday(db, user, changed, itemId, next, what) {
  const cost = costAt(db, itemId, today());
  if (next === cost || !Number.isSafeInteger(next) || next < 0) return;
  db.prepare('INSERT INTO item_costs (item_id, unit_cost_h, effective_from, note, created_by, created_at) VALUES (?,?,?,?,?,?)').run(itemId, next, today(), `Average after ${what}`.slice(0, 200), user.id, now());
  changed.push({ item_id: itemId, from: cost, to: next });
}
// The price of a delivery was entered or corrected afterwards: the difference goes to the units still on the shelf.
// lines: [{ itemId, qty, oldH (null = it had no price and came in at the cost price of its day), unitH }]
function averageAfterPrice(db, user, { date, lines, what }) {
  if (!autoAverageOn(db)) return [];
  const changed = [];
  for (const l of lines) {
    const here = S.stockOf(db, l.itemId), cost = costAt(db, l.itemId, today());
    if (l.unitH === null || here <= 0) continue;
    if (cost === null) { setToday(db, user, changed, l.itemId, l.unitH, what); continue; }
    const old = l.oldH ?? costAt(db, l.itemId, date) ?? cost;
    setToday(db, user, changed, l.itemId, Math.round(cost + (Math.min(l.qty, here) * (l.unitH - old)) / here), what);
  }
  return tellChanged(db, user, what, changed);
}
// Units come off (or are added to) a delivery or batch afterwards, at the price they came in at. Called before the stock moves.
// lines: [{ itemId, delta, unitH }]
function averageAfterQuantity(db, user, { lines, what }) {
  if (!autoAverageOn(db)) return [];
  const changed = [];
  for (const l of lines) {
    const here = S.stockOf(db, l.itemId), cost = costAt(db, l.itemId, today()), left = here + l.delta;
    if (l.unitH === null || l.unitH === undefined || cost === null || here <= 0 || left <= 0) continue;
    const next = Math.round((here * cost + l.delta * l.unitH) / left);
    if (next > 0) setToday(db, user, changed, l.itemId, next, what);
  }
  return tellChanged(db, user, what, changed);
}
function tellChanged(db, user, what, changed) {
  if (changed.length) {
    const items = S.itemsById(db);
    audit(db, user, 'COST_CHANGED', 'item_cost', null, `Average cost after ${what}: ` + changed.slice(0, 12).map((c) => `${items.get(c.item_id)?.item_code} ${c.from == null ? '—' : sar(c.from)}→${sar(c.to)}`).join(', '), changed);
  }
  return changed;
}
// A batch that makes one product: the product's unit cost is what went in, at cost price, divided by what came out.
function batchUnitCost(db, date, inputs, outputs) {
  if (outputs.size !== 1 || !inputs.size) return null;
  let total = 0;
  for (const [itemId, q] of inputs) { const c = costAt(db, itemId, date); if (c === null) return null; total += q * c; }
  const [[, made]] = outputs;
  return Math.round(total / made);
}

// ───────────────────────── transfer prices ─────────────────────────
function listTransferPrices(db, user, { date } = {}) {
  readOnly(user);
  const d = date ? reqDate(date) : today();
  return db.prepare(`SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.category, w.code AS source_code, w.name AS source_name,
      (SELECT c.unit_cost_h FROM item_costs c WHERE c.item_id=i.id AND c.effective_from<=? ORDER BY c.effective_from DESC, c.id DESC LIMIT 1) AS unit_cost_h,
      (SELECT p.price_h FROM transfer_prices p WHERE p.item_id=i.id AND p.effective_from<=? ORDER BY p.effective_from DESC, p.id DESC LIMIT 1) AS price_h,
      (SELECT p.effective_from FROM transfer_prices p WHERE p.item_id=i.id AND p.effective_from<=? ORDER BY p.effective_from DESC, p.id DESC LIMIT 1) AS price_from,
      (SELECT p.price_h FROM transfer_prices p WHERE p.item_id=i.id AND p.effective_from>? ORDER BY p.effective_from, p.id LIMIT 1) AS next_price_h,
      (SELECT p.effective_from FROM transfer_prices p WHERE p.item_id=i.id AND p.effective_from>? ORDER BY p.effective_from, p.id LIMIT 1) AS next_price_from
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.active=1 AND i.orderable=1 ORDER BY i.warehouse_id, i.sort_order`).all(d, d, d, d, d)
    .map((r) => ({ ...r, margin_pct: r.price_h && r.unit_cost_h !== null ? Math.round(((r.price_h - r.unit_cost_h) / r.price_h) * 1000) / 10 : null }));
}

function setTransferPrices(db, user, { effective_from, lines, note }) {
  setters(user);
  const eff = effective_from ? reqDate(effective_from, 'start date') : today();
  if (!Array.isArray(lines) || !lines.length) throw bad('Nothing to save');
  const clean = lines.map((l) => ({ item_id: id(l.item_id, 'item'), price: money(l.price, 'price') })).filter((l) => l.price !== null);
  if (!clean.length) throw bad('Enter at least one price');
  return db.tx(() => {
    const closed = db.prepare('SELECT month FROM periods WHERE locked=1 AND month>=? ORDER BY month LIMIT 1').get(eff.slice(0, 7));
    if (closed) throw conflict(`${closed.month} is closed — a price starting ${eff} would change its figures. Use a date after the last closed month.`);
    const ins = db.prepare('INSERT INTO transfer_prices (item_id, price_h, effective_from, note, created_by, created_at) VALUES (?,?,?,?,?,?)');
    const changed = [];
    for (const l of clean) {
      const it = db.prepare('SELECT item_code FROM items WHERE id=? AND orderable=1').get(l.item_id);
      if (!it) throw bad('Unknown item, or an item branches cannot order');
      const before = priceAt(db, l.item_id, eff);
      if (before === l.price) continue;
      ins.run(l.item_id, l.price, eff, str(note, 200), user.id, now());
      changed.push({ item: it.item_code, from: before, to: l.price });
    }
    if (changed.length) audit(db, user, 'TRANSFER_PRICE_CHANGED', 'transfer_price', null, `Transfer prices from ${eff}: ` + changed.slice(0, 12).map((c) => `${c.item} ${c.from == null ? '—' : sar(c.from)}→${sar(c.to)}`).join(', ') + (changed.length > 12 ? ` (+${changed.length - 12} more)` : ''), changed);
    return { saved: changed.length, effective_from: eff };
  });
}

function transferPriceHistory(db, user, itemId) {
  readOnly(user);
  return db.prepare(`SELECT p.id, p.price_h, p.effective_from, p.note, p.created_at, u.name AS created_by_name
    FROM transfer_prices p JOIN users u ON u.id=p.created_by WHERE p.item_id=? ORDER BY p.effective_from DESC, p.id DESC`).all(id(itemId));
}

// ───────────────────────── recipe cost and food cost % ─────────────────────────
// For each factory product with a recipe: the cost of its recipe at the cost prices on the day (recipes inside recipes
// are not followed: an input's own cost price is used), its transfer price, and food cost % = recipe cost ÷ price.
function foodCost(db, user, { date } = {}) {
  readOnly(user);
  const d = date ? reqDate(date) : today();
  const recipes = db.prepare(`SELECT r.output_item_id, r.input_item_id, r.quantity, i.item_code, i.item_name FROM recipes r JOIN items i ON i.id=r.input_item_id`).all();
  const products = db.prepare('SELECT id, item_code, item_name, item_name_ar, unit FROM items WHERE warehouse_id=? AND active=1 AND orderable=1 ORDER BY sort_order').all(FACTORY_ID);
  const rows = products.map((p) => {
    const lines = recipes.filter((r) => r.output_item_id === p.id).map((r) => {
      const c = costAt(db, r.input_item_id, d);
      return { item_id: r.input_item_id, item_code: r.item_code, item_name: r.item_name, quantity: r.quantity, unit_cost_h: c, cost_h: c === null ? null : Math.round(r.quantity * c) };
    });
    const missing = lines.filter((l) => l.cost_h === null).length;
    const recipe = lines.length && !missing ? lines.reduce((a, l) => a + l.cost_h, 0) : null;
    const price = priceAt(db, p.id, d);
    return { ...p, lines, inputs_without_cost: missing, recipe_cost_h: recipe, unit_cost_h: costAt(db, p.id, d), price_h: price,
      food_cost_pct: recipe !== null && price ? Math.round((recipe / price) * 1000) / 10 : null };
  });
  const priced = rows.filter((r) => r.food_cost_pct !== null);
  return { date: d, rows, without_recipe: rows.filter((r) => !r.lines.length).length, without_price: rows.filter((r) => r.price_h === null).length,
    average_food_cost_pct: priced.length ? Math.round((priced.reduce((a, r) => a + r.food_cost_pct, 0) / priced.length) * 10) / 10 : null };
}

module.exports = { settings, setSettings, applyAverage, averageAfterPrice, averageAfterQuantity, batchUnitCost, average, autoAverageOn, listTransferPrices, setTransferPrices, transferPriceHistory, foodCost, costAt, priceAt };
