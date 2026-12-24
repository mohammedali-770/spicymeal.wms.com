'use strict';
// Factory: recipes (what one unit of a product should take), the check of each production batch
// against its recipe, yield by weight, the production plan for a day, and label data.
const S = require('./services');
const { FACTORY_ID } = require('./db');

const { bad, notFound, id, audit, AppError } = S;
const MGR = 'WAREHOUSE_MANAGER';
const READERS = ['ACCOUNTANT', 'CFO', 'ADMIN'];
const isFactoryMgr = (u) => u.role === MGR && S.whOf(u) === FACTORY_ID;
const facOnly = (u) => { if (!isFactoryMgr(u)) throw new AppError(403, 'Only the factory manager can do this'); };
const canRead = (u) => { if (!isFactoryMgr(u) && !READERS.includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const TOLERANCE_PCT = 5; // a batch that uses more than this over its recipe is flagged

// ───────────────────────── recipes ─────────────────────────
const recipeLines = (db) => db.prepare(`SELECT r.output_item_id, r.input_item_id, r.quantity, i.item_code, i.item_name, i.item_name_ar, i.unit
  FROM recipes r JOIN items i ON i.id=r.input_item_id ORDER BY i.sort_order`).all();

// Every saved recipe is kept as a version (recipe_versions). A batch is checked against the version of each of its
// products that was in force when the batch was recorded, so changing a recipe never changes how earlier batches look.
function versionsByProduct(db) {
  const m = new Map();
  for (const v of db.prepare('SELECT output_item_id, version, lines, created_at FROM recipe_versions ORDER BY output_item_id, version').all()) {
    if (!m.has(v.output_item_id)) m.set(v.output_item_id, []);
    m.get(v.output_item_id).push({ version: v.version, created_at: v.created_at, lines: JSON.parse(v.lines) });
  }
  return m;
}
// The recipe lines (in recipeLines' shape) in force at `at` for the products of a batch, and which version each was.
function recipesAt(db, versions, items, outputIds, at) {
  const out = [], used = {};
  for (const o of outputIds) {
    const v = (versions.get(o) || []).filter((x) => x.created_at <= at).pop();
    if (!v) continue;
    used[o] = v.version;
    for (const l of v.lines) { const it = items.get(l.input_item_id); out.push({ output_item_id: o, input_item_id: l.input_item_id, quantity: l.quantity, item_code: it?.item_code, item_name: it?.item_name, item_name_ar: it?.item_name_ar, unit: it?.unit }); }
  }
  return { recipes: out, used };
}
function analyseAt(db, b, lines, versions, items) {
  const { recipes, used } = recipesAt(db, versions, items, [...new Set(lines.filter((l) => l.direction > 0).map((l) => l.item_id))], b.created_at);
  return { ...analyse(db, b, lines, recipes), recipe_versions: used };
}

function listRecipes(db, user) {
  canRead(user);
  const lines = recipeLines(db);
  const vers = new Map(db.prepare('SELECT output_item_id, MAX(version) v, COUNT(*) n FROM recipe_versions GROUP BY output_item_id').all().map((r) => [r.output_item_id, r]));
  const items = db.prepare('SELECT id, item_code, item_name, item_name_ar, unit, category, orderable, active FROM items WHERE warehouse_id=? AND active=1 ORDER BY sort_order').all(FACTORY_ID);
  return { products: items.filter((i) => i.orderable).map((i) => ({ ...i, lines: lines.filter((l) => l.output_item_id === i.id), version: vers.get(i.id)?.v ?? null })), inputs: items };
}

function recipeVersions(db, user, outputId) {
  canRead(user);
  const items = S.itemsById(db);
  return db.prepare(`SELECT v.version, v.lines, v.created_at, u.name AS created_by_name FROM recipe_versions v LEFT JOIN users u ON u.id=v.created_by
    WHERE v.output_item_id=? ORDER BY v.version DESC`).all(id(outputId, 'item'))
    .map((v) => ({ version: v.version, created_at: v.created_at.startsWith('0000') ? null : v.created_at, created_by_name: v.created_by_name,
      lines: JSON.parse(v.lines).map((l) => ({ ...l, item_code: items.get(l.input_item_id)?.item_code, item_name: items.get(l.input_item_id)?.item_name })) }));
}

function saveRecipe(db, user, outputId, { lines }) {
  facOnly(user);
  const items = S.itemsById(db);
  const out = items.get(id(outputId, 'item'));
  if (!out || out.warehouse_id !== FACTORY_ID || !out.orderable) throw notFound('Item not found');
  const clean = new Map();
  for (const l of S.arr(lines)) {
    if (l.quantity === '' || l.quantity === null || l.quantity === undefined) continue;
    const t = String(l.quantity).trim();
    if (!/^\d+(\.\d{1,3})?$/.test(t) || Number(t) <= 0) throw bad('Quantities must be numbers above 0, with up to 3 decimals (e.g. 0.25)');
    const inp = items.get(id(l.item_id, 'item'));
    if (!inp || inp.warehouse_id !== FACTORY_ID || !inp.active) throw bad('Unknown or inactive item');
    if (inp.id === out.id) throw bad('A product cannot be an ingredient of itself');
    if (clean.has(inp.id)) throw bad('The same item is listed twice — combine it into one line');
    clean.set(inp.id, Number(t));
  }
  return db.tx(() => {
    db.prepare('DELETE FROM recipes WHERE output_item_id=?').run(out.id);
    const ins = db.prepare('INSERT INTO recipes (output_item_id, input_item_id, quantity, updated_by, updated_at) VALUES (?,?,?,?,?)');
    for (const [inputId, q] of clean) ins.run(out.id, inputId, q, user.id, S.now());
    // a new version, unless nothing changed
    const json = JSON.stringify([...clean].sort((a, b) => a[0] - b[0]).map(([input_item_id, quantity]) => ({ input_item_id, quantity })));
    const last = db.prepare('SELECT version, lines FROM recipe_versions WHERE output_item_id=? ORDER BY version DESC LIMIT 1').get(out.id);
    const same = last && JSON.stringify(JSON.parse(last.lines).sort((a, b) => a.input_item_id - b.input_item_id)) === json;
    if (!same) db.prepare('INSERT INTO recipe_versions (output_item_id, version, lines, created_by, created_at) VALUES (?,?,?,?,?)').run(out.id, (last?.version || 0) + 1, json, user.id, S.now());
    audit(db, user, 'RECIPE_CHANGED', 'item', out.id, clean.size ? `Recipe for ${out.item_code} ${out.item_name}: ${[...clean].map(([k, q]) => `${q} × ${items.get(k).item_code}`).join(', ')}` : `Recipe for ${out.item_code} removed`);
    return { ok: true, lines: clean.size };
  });
}

// ───────────────────────── a batch against its recipe ─────────────────────────
// expected input = Σ (produced quantity × recipe quantity). over = used more than expected.
function analyse(db, batch, lines, recipes) {
  const outs = lines.filter((l) => l.direction > 0), ins = lines.filter((l) => l.direction < 0);
  const expected = new Map();
  let noRecipe = 0;
  for (const o of outs) {
    const rl = recipes.filter((r) => r.output_item_id === o.item_id);
    if (!rl.length) noRecipe++;
    for (const r of rl) expected.set(r.input_item_id, (expected.get(r.input_item_id) || 0) + o.quantity * r.quantity);
  }
  const inputs = ins.map((l) => {
    const exp = expected.has(l.item_id) ? round(expected.get(l.item_id), 2) : null;
    const diff = exp === null ? null : round(l.quantity - exp, 2);
    return { item_id: l.item_id, item_code: l.item_code, item_name: l.item_name, used: l.quantity, expected: exp, difference: diff,
      difference_pct: exp ? round((diff / exp) * 100, 1) : null, weight_g: l.weight_g };
  });
  // expected by the recipe but nothing entered as used
  for (const [k, q] of expected) if (!ins.some((l) => l.item_id === k)) inputs.push({ item_id: k, item_code: recipes.find((r) => r.input_item_id === k).item_code, item_name: recipes.find((r) => r.input_item_id === k).item_name, used: 0, expected: round(q, 2), difference: round(-q, 2), difference_pct: -100, weight_g: null });
  const inKg = ins.reduce((a, l) => a + (l.weight_g || 0), 0) / 1000, outKg = outs.reduce((a, l) => a + (l.weight_g || 0), 0) / 1000;
  const worst = inputs.reduce((m, x) => (x.difference_pct !== null && x.difference_pct > m ? x.difference_pct : m), -Infinity);
  return { inputs, outputs: outs.map((l) => ({ item_id: l.item_id, item_code: l.item_code, item_name: l.item_name, item_name_ar: l.item_name_ar, unit: l.unit, quantity: l.quantity, weight_g: l.weight_g })),
    products_without_recipe: noRecipe, input_kg: inKg || null, output_kg: outKg || null,
    yield_pct: inKg && outKg ? round((outKg / inKg) * 100, 1) : null,
    over: worst > TOLERANCE_PCT, worst_pct: Number.isFinite(worst) ? worst : null };
}

const batchLines = (db) => db.prepare(`SELECT l.item_id, i.item_code, i.item_name, i.item_name_ar, i.unit, l.direction, l.quantity, l.weight_g
  FROM production_lines l JOIN items i ON i.id=l.item_id WHERE l.batch_id=? ORDER BY l.direction, i.sort_order`);

function yieldCheck(db, user, { from, to } = {}) {
  canRead(user);
  const t = to ? S.reqDate(to, 'to') : S.today();
  const f = from ? S.reqDate(from, 'from') : S.addDays(t, -30);
  if (f > t) throw bad('"From" date must be on or before "To" date');
  const versions = versionsByProduct(db), items = S.itemsById(db), lines = batchLines(db);
  const batches = db.prepare(`SELECT p.id, p.production_date, p.notes, p.created_at, u.name AS created_by_name FROM production_batches p JOIN users u ON u.id=p.created_by
    WHERE p.cancelled_at IS NULL AND p.warehouse_id=? AND p.production_date BETWEEN ? AND ? ORDER BY p.production_date DESC, p.id DESC`).all(FACTORY_ID, f, t);
  for (const b of batches) Object.assign(b, analyseAt(db, b, lines.all(b.id), versions, items));
  // totals per input item over the period
  const tot = new Map();
  for (const b of batches) for (const x of b.inputs) {
    const g = tot.get(x.item_id) || { item_code: x.item_code, item_name: x.item_name, used: 0, expected: 0, comparable: 0 };
    if (x.expected !== null) { g.used += x.used; g.expected += x.expected; g.comparable++; }
    tot.set(x.item_id, g);
  }
  const totals = [...tot.values()].filter((g) => g.comparable).map((g) => ({ ...g, expected: round(g.expected), difference: round(g.used - g.expected), difference_pct: g.expected ? round(((g.used - g.expected) / g.expected) * 100, 1) : null }));
  const inKg = batches.reduce((a, b) => a + (b.output_kg && b.input_kg ? b.input_kg : 0), 0), outKg = batches.reduce((a, b) => a + (b.output_kg && b.input_kg ? b.output_kg : 0), 0);
  return { from: f, to: t, tolerance_pct: TOLERANCE_PCT, batches, totals, flagged: batches.filter((b) => b.over).length, yield_pct: inKg ? round((outKg / inKg) * 100, 1) : null };
}

// One batch, for labels and its own check.
function getBatch(db, user, batchId) {
  canRead(user);
  const b = db.prepare(`SELECT p.id, p.production_date, p.notes, p.created_at, p.cancelled_at, u.name AS created_by_name FROM production_batches p JOIN users u ON u.id=p.created_by
    WHERE p.id=? AND p.warehouse_id=?`).get(id(batchId, 'batch'), FACTORY_ID);
  if (!b || b.cancelled_at) throw notFound('Batch not found');
  Object.assign(b, analyseAt(db, b, batchLines(db).all(b.id), versionsByProduct(db), S.itemsById(db)));
  const exp = new Map(db.prepare("SELECT item_id, expiry_date FROM stock_lots WHERE source_type='PRODUCTION' AND source_id=?").all(b.id).map((r) => [r.item_id, r.expiry_date]));
  for (const o of b.outputs) o.expiry_date = exp.get(o.item_id) || null;
  b.company = Object.fromEntries(db.prepare("SELECT key, value FROM app_meta WHERE key LIKE 'company.%'").all().map((r) => [r.key.slice(8), r.value]));
  return b;
}

// ───────────────────────── production plan for a day ─────────────────────────
// demand   = what branches ordered for earlier days and is not accepted yet (it will take today's stock first), plus
//            what they ordered for that day and is not accepted yet, or — when more — the usual quantity for that
//            weekday (average of the last 4 such days) less what is already accepted.
// produce  = demand − stock (stock already has accepted orders taken out).
// raw need = Σ produce × recipe, compared with raw stock.
function productionPlan(db, user, { date } = {}) {
  facOnly(user);
  const t = S.today();
  const d = date ? S.reqDate(date) : S.addDays(t, 1);
  if (d < t) throw bad('Choose today or a later day');
  const stock = S.stockMap(db, FACTORY_ID);
  const sum = (rows) => new Map(rows.map((r) => [r.item_id, r.n]));
  const pendingSql = `SELECT oi.item_id, SUM(oi.requested_quantity) n FROM orders o JOIN order_items oi ON oi.order_id=o.id
    WHERE o.warehouse_id=? AND o.status='SUBMITTED' AND o.order_date`;
  const earlier = sum(db.prepare(`${pendingSql}<? GROUP BY oi.item_id`).all(FACTORY_ID, d));
  const pending = sum(db.prepare(`${pendingSql}=? GROUP BY oi.item_id`).all(FACTORY_ID, d));
  const accepted = sum(db.prepare(`SELECT oi.item_id, SUM(oi.accepted_quantity) n FROM orders o JOIN order_items oi ON oi.order_id=o.id
    WHERE o.warehouse_id=? AND o.order_date=? AND o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED') GROUP BY oi.item_id`).all(FACTORY_ID, d));
  const days = db.prepare(`SELECT DISTINCT order_date FROM orders WHERE warehouse_id=? AND status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED')
    AND order_date < ? AND order_date >= ? AND strftime('%w', order_date) = strftime('%w', ?) ORDER BY order_date DESC LIMIT 4`).all(FACTORY_ID, d, S.addDays(d, -56), d).map((r) => r.order_date);
  const usual = days.length ? sum(db.prepare(`SELECT oi.item_id, SUM(oi.accepted_quantity) * 1.0 / ${days.length} n FROM orders o JOIN order_items oi ON oi.order_id=o.id
    WHERE o.warehouse_id=? AND o.order_date IN (${S.IN(days)}) AND o.status IN ('ACCEPTED','ASSIGNED','DISPATCHED','RECEIVED') GROUP BY oi.item_id`).all(FACTORY_ID, ...days)) : new Map();
  const recipes = recipeLines(db);
  const products = db.prepare('SELECT id, item_code, item_name, item_name_ar, unit FROM items WHERE warehouse_id=? AND active=1 AND orderable=1 ORDER BY sort_order').all(FACTORY_ID);
  const need = new Map();
  const lines = [];
  for (const p of products) {
    const before = earlier.get(p.id) || 0, onDay = pending.get(p.id) || 0, ordered = before + onDay;
    const acc = accepted.get(p.id) || 0, usu = usual.has(p.id) ? Math.round(usual.get(p.id)) : null;
    const demand = before + Math.max(onDay, usu === null ? 0 : Math.max(0, usu - acc));
    const have = stock.get(p.id) || 0;
    const produce = Math.max(0, demand - have);
    if (!ordered && !acc && !usu && have >= 0) continue; // nothing to say about this product
    const rl = recipes.filter((r) => r.output_item_id === p.id);
    if (produce) for (const r of rl) need.set(r.input_item_id, (need.get(r.input_item_id) || 0) + produce * r.quantity);
    lines.push({ ...p, stock: have, ordered, ordered_earlier: before, accepted: acc, usual: usu, demand, produce, has_recipe: rl.length > 0 });
  }
  const items = S.itemsById(db);
  const raw = [...need].map(([k, q]) => { const it = items.get(k), have = stock.get(k) || 0, n = Math.ceil(round(q, 3)); return { item_id: k, item_code: it.item_code, item_name: it.item_name, item_name_ar: it.item_name_ar, unit: it.unit, needed: n, stock: have, short: Math.max(0, n - have) }; })
    .sort((a, b) => a.item_code.localeCompare(b.item_code));
  return { date: d, based_on_days: days.length, lines, raw, to_produce: lines.reduce((a, l) => a + l.produce, 0), missing_recipes: lines.filter((l) => l.produce && !l.has_recipe).length };
}

module.exports = { listRecipes, recipeVersions, saveRecipe, yieldCheck, getBatch, productionPlan, TOLERANCE_PCT };
