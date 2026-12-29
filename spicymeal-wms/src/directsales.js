'use strict';
// Goods sold straight from the warehouse or the factory to a customer (not to a branch).
//   • The warehouse or factory manager records the sale: the customer, the real stock items and the quantities.
//   • Prices come from the selling price list, which only the CFO sets. Any other price waits for the CFO's approval.
//   • The accountant issues the invoice (receivables.js). In that moment the goods leave the stock and their cost is
//     booked with the sale, so stock, invoice and books never disagree. The goods are handed over after that.
//   • Goods a customer gives back come in with a credit note against the invoice: the stock goes up again.
//   • The official e-invoice (ZATCA) still comes from the company's e-invoicing system; its number is kept on the invoice.
const S = require('./services');

const { AppError, bad, notFound, conflict, id, qty, money, reqDate, audit, now, today, whOf } = S;
const MGR = 'WAREHOUSE_MANAGER', ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const STATUSES = ['PRICE_APPROVAL', 'READY', 'INVOICED', 'REJECTED', 'CANCELLED'];
const text = (v, max) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const sar = (h) => (h / 100).toFixed(2);
const only = (u, roles, msg) => { if (!roles.includes(u.role)) throw new AppError(403, msg); };
const canSee = (u) => only(u, [MGR, ACC, CFO, ADM], 'You do not have access to this');
const AR = () => require('./receivables');
const N = () => require('./notify');
const tell = (db, user, to, title, body, saleId) => { if (to.length) N().notify(db, to, { kind: 'REQUEST', title, body, link: `#/direct-sales/${saleId}` }, user.id); };

// ───────────────────────── the selling price list ─────────────────────────
const PRICE_AT = 'SELECT price_h FROM selling_prices WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1';
const priceAt = (db, itemId, d) => db.prepare(PRICE_AT).get(itemId, d)?.price_h ?? null;

function listPrices(db, user) {
  only(user, [ACC, CFO, ADM], 'You do not have access to this');
  const d = today();
  return db.prepare(`SELECT i.id, i.item_code, i.item_name, i.item_name_ar, i.unit, i.category, w.code AS source_code, w.name AS source_name,
      (SELECT c.unit_cost_h FROM item_costs c WHERE c.item_id=i.id AND c.effective_from<=? ORDER BY c.effective_from DESC, c.id DESC LIMIT 1) AS unit_cost_h,
      (SELECT p.price_h FROM selling_prices p WHERE p.item_id=i.id AND p.effective_from<=? ORDER BY p.effective_from DESC, p.id DESC LIMIT 1) AS price_h,
      (SELECT p.effective_from FROM selling_prices p WHERE p.item_id=i.id AND p.effective_from<=? ORDER BY p.effective_from DESC, p.id DESC LIMIT 1) AS price_from,
      (SELECT p.price_h FROM selling_prices p WHERE p.item_id=i.id AND p.effective_from>? ORDER BY p.effective_from, p.id DESC LIMIT 1) AS next_price_h,
      (SELECT p.effective_from FROM selling_prices p WHERE p.item_id=i.id AND p.effective_from>? ORDER BY p.effective_from, p.id DESC LIMIT 1) AS next_price_from
    FROM items i JOIN warehouses w ON w.id=i.warehouse_id WHERE i.active=1 ORDER BY i.warehouse_id, i.sort_order`).all(d, d, d, d, d)
    .map((r) => ({ ...r, margin_pct: r.price_h && r.unit_cost_h !== null ? Math.round(((r.price_h - r.unit_cost_h) / r.price_h) * 1000) / 10 : null }));
}

function setPrices(db, user, { effective_from, lines, note }) {
  only(user, [CFO], 'Only the CFO sets selling prices');
  const eff = effective_from ? reqDate(effective_from, 'start date') : today();
  if (eff < today()) throw bad('A new selling price starts today or later');
  const clean = new Map();
  for (const l of S.arr(lines)) {
    const price = money(l.price, 'price');
    if (price === null) continue;
    if (price <= 0) throw bad('A selling price must be more than zero');
    clean.set(id(l.item_id, 'item'), price);
  }
  if (!clean.size) throw bad('Enter at least one price');
  return db.tx(() => {
    const ins = db.prepare('INSERT INTO selling_prices (item_id, price_h, effective_from, note, created_by, created_at) VALUES (?,?,?,?,?,?)');
    const changed = [];
    for (const [itemId, price] of clean) {
      const it = db.prepare('SELECT item_code FROM items WHERE id=? AND active=1').get(itemId);
      if (!it) throw bad('Unknown or inactive item');
      const before = priceAt(db, itemId, eff);
      if (before === price) continue;
      ins.run(itemId, price, eff, text(note, 200), user.id, now());
      changed.push({ item: it.item_code, from: before, to: price });
    }
    if (changed.length) audit(db, user, 'SELLING_PRICE_CHANGED', 'selling_price', null, `Selling prices from ${eff}: ` + changed.slice(0, 12).map((c) => `${c.item} ${c.from == null ? '—' : sar(c.from)}→${sar(c.to)}`).join(', ') + (changed.length > 12 ? ` (+${changed.length - 12} more)` : ''), changed);
    return { saved: changed.length, effective_from: eff };
  });
}

function priceHistory(db, user, itemId) {
  only(user, [ACC, CFO, ADM], 'You do not have access to this');
  return db.prepare(`SELECT p.id, p.price_h, p.effective_from, p.note, p.created_at, u.name AS created_by_name
    FROM selling_prices p JOIN users u ON u.id=p.created_by WHERE p.item_id=? ORDER BY p.effective_from DESC, p.id DESC`).all(id(itemId, 'item'));
}

// ───────────────────────── recording a sale ─────────────────────────
// What sales that are not invoiced yet have already promised to customers.
function promised(db, wh) {
  return new Map(db.prepare(`SELECT l.item_id, SUM(l.quantity) n FROM direct_sale_lines l JOIN direct_sales d ON d.id=l.sale_id
    WHERE d.warehouse_id=? AND d.status IN ('PRICE_APPROVAL','READY') GROUP BY l.item_id`).all(wh).map((r) => [r.item_id, r.n]));
}
// Everything the manager needs for a new sale: names of customers only (no balances), items with stock and list price.
function options(db, user) {
  only(user, [MGR], 'Only the warehouse or factory manager can record a sale');
  const wh = whOf(user), stock = S.stockMap(db, wh), held = promised(db, wh), d = today(), price = db.prepare(PRICE_AT);
  return {
    vat_rate_bp: require('./finance').getCompany(db).vat_rate_bp,
    customers: db.prepare('SELECT id, name FROM customers WHERE active=1 ORDER BY name').all(),
    items: S.listItems(db, { warehouse_id: wh }).map((i) => ({ id: i.id, item_code: i.item_code, item_name: i.item_name, item_name_ar: i.item_name_ar, category: i.category, unit: i.unit,
      available: (stock.get(i.id) || 0) - (held.get(i.id) || 0), price_h: price.get(i.id, d)?.price_h ?? null })),
  };
}

/** agreed: the lines and prices of a quote the customer accepted (companysales.js); the CFO has already agreed its prices. */
// Accounts issue the invoice; over the customer's credit limit, the CFO does, and hears about it (audit MO-6).
function readyToInvoice(db, user, d) {
  const c = db.prepare('SELECT * FROM customers WHERE id=?').get(d.customer_id);
  const over = c && AR().overLimit(db, c, d.total_h);
  if (over) tell(db, user, N().roleUsers(db, CFO), `Sale ${d.number} is over the customer's credit limit: only you can issue its invoice`, `${c.name} owes SAR ${sar(over.owed_h)}; the limit is SAR ${sar(over.limit_h)}.`, d.id);
  else tell(db, user, N().roleUsers(db, ACC), `Sale ${d.number} is ready for its invoice`, 'Open it to issue the invoice.', d.id);
}
function createSale(db, user, { customer_id, lines, note, price_reason }, { agreed = false } = {}) {
  only(user, [MGR], 'Only the warehouse or factory manager can record a sale');
  const wh = whOf(user), d = today();
  const input = S.arr(lines);
  if (input.length > 100) throw bad('At most 100 lines');
  return db.tx(() => {
    const c = db.prepare('SELECT id, name, active FROM customers WHERE id=?').get(id(customer_id, 'customer'));
    if (!c || !c.active) throw bad('Customer not found');
    const items = S.itemsById(db), held = promised(db, wh), clean = [], seen = new Set();
    for (const l of input) {
      const q = qty(l.quantity);
      if (q <= 0) throw bad('Enter a quantity for every item');
      const it = items.get(id(l.item_id, 'item'));
      if (!it || !it.active || it.warehouse_id !== wh) throw bad('Unknown or inactive item');
      if (seen.has(it.id)) throw bad('The same item is listed twice — combine it into one line');
      seen.add(it.id);
      const list = priceAt(db, it.id, d), price = money(l.unit_price, 'price') ?? list;
      if (price === null) throw bad(`${it.item_code} has no selling price yet: enter the price you agreed`);
      if (price <= 0) throw bad('A selling price must be more than zero');
      const free = S.stockOf(db, it.id) - (held.get(it.id) || 0);
      if (q > free) throw conflict(`Only ${Math.max(0, free)} of ${it.item_code} can be sold (stock less other sales waiting for their invoice)`);
      clean.push({ it, q, list, price });
    }
    if (!clean.length) throw bad('Add at least one item with a quantity');
    const special = clean.filter((l) => l.price !== l.list), why = text(price_reason, 300);
    if (special.length && !why) throw bad('Say why the price is not the list price: the CFO has to approve it');
    const asks = special.length > 0 && !agreed, status = asks ? 'PRICE_APPROVAL' : 'READY';
    const number = AR().nextNumber(db, 'direct_sales', 'DS');
    const sid = Number(db.prepare(`INSERT INTO direct_sales (number, warehouse_id, customer_id, status, sale_date, note, price_reason, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(number, wh, c.id, status, d, text(note, 300), special.length ? why : null, user.id, now()).lastInsertRowid);
    const ins = db.prepare('INSERT INTO direct_sale_lines (sale_id, item_id, quantity, list_price_h, unit_price_h) VALUES (?,?,?,?,?)');
    for (const l of clean) ins.run(sid, l.it.id, l.q, l.list, l.price);
    const total = clean.reduce((s, l) => s + l.q * l.price, 0);
    audit(db, user, 'DIRECT_SALE', 'direct_sale', sid, `${number} for ${c.name}: ${clean.slice(0, 8).map((l) => `${l.it.item_code} ${l.q} × ${sar(l.price)}`).join(', ')} — SAR ${sar(total)} before VAT${asks ? ', price waiting for the CFO' : ''}`);
    if (asks) tell(db, user, N().roleUsers(db, CFO), `Sale ${number} needs your approval of its price`, 'Open it to approve or reject the price.', sid);
    else readyToInvoice(db, user, getSale(db, { ...user, role: ACC }, sid));   // with VAT, as the customer will owe it
    return getSale(db, user, sid);
  });
}

// ───────────────────────── reading ─────────────────────────
const SELECT = `SELECT d.*, c.name AS customer_name, w.name AS source_name, w.code AS source_code, uc.name AS created_by_name, ud.name AS decided_by_name, i.number AS invoice_number,
    (SELECT COALESCE(SUM(l.quantity*l.unit_price_h),0) FROM direct_sale_lines l WHERE l.sale_id=d.id) AS subtotal_h
  FROM direct_sales d JOIN customers c ON c.id=d.customer_id JOIN warehouses w ON w.id=d.warehouse_id JOIN users uc ON uc.id=d.created_by
  LEFT JOIN users ud ON ud.id=d.decided_by LEFT JOIN cust_invoices i ON i.id=d.invoice_id`;

function listSales(db, user, { status } = {}) {
  canSee(user);
  const w = [], p = [];
  if (user.role === MGR) { w.push('d.warehouse_id=?'); p.push(whOf(user)); }
  if (status) {
    const st = String(status).split(',').filter((s) => STATUSES.includes(s));
    if (!st.length) throw bad('Unknown status');
    w.push(`d.status IN (${S.IN(st)})`); p.push(...st);
  }
  const rows = db.prepare(`${SELECT} ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY d.id DESC LIMIT 500`).all(...p);
  const names = db.prepare('SELECT i.item_name FROM direct_sale_lines l JOIN items i ON i.id=l.item_id WHERE l.sale_id=? ORDER BY l.id');
  for (const r of rows) r.items = names.all(r.id).map((x) => x.item_name);
  return rows;
}

const RETURNED = `COALESCE((SELECT SUM(r.quantity) FROM direct_sale_returns r JOIN cust_invoices cn ON cn.id=r.credit_id WHERE r.sale_id=l.sale_id AND r.item_id=l.item_id AND cn.status='ISSUED'),0)`;
const linesOf = (db, saleId) => db.prepare(`SELECT l.item_id, l.quantity, l.list_price_h, l.unit_price_h, l.unit_cost_h, ${RETURNED} AS returned, i.item_code, i.item_name, i.item_name_ar, i.unit
  FROM direct_sale_lines l JOIN items i ON i.id=l.item_id WHERE l.sale_id=? ORDER BY l.id`).all(saleId);

function getSale(db, user, saleId) {
  canSee(user);
  const d = db.prepare(`${SELECT} WHERE d.id=?`).get(id(saleId, 'sale'));
  if (!d || (user.role === MGR && d.warehouse_id !== whOf(user))) throw notFound('Sale not found');
  const waiting = ['PRICE_APPROVAL', 'READY'].includes(d.status), money_ = user.role !== MGR, cost = db.prepare('SELECT unit_cost_h FROM item_costs WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1');
  d.lines = linesOf(db, d.id).map((l) => {
    const out = { ...l, amount_h: l.quantity * l.unit_price_h, stock: waiting ? S.stockOf(db, l.item_id) : null };
    out.short = waiting && l.quantity > out.stock;
    // cost and margin are for accounts, the CFO and the administrator
    if (money_) out.unit_cost_h = waiting ? cost.get(l.item_id, today())?.unit_cost_h ?? null : l.unit_cost_h; else delete out.unit_cost_h;
    return out;
  });
  // recorded from a quote of Company Sales: a stopped sale is recorded again there, at the agreed prices
  d.from_lead_id = db.prepare("SELECT lead_id FROM b2b_notes WHERE kind='SALE' AND text=?").get(d.number)?.lead_id ?? null;
  const rate = require('./finance').getCompany(db).vat_rate_bp;
  d.vat_rate_bp = rate;
  d.zatca = require('./einvoice').mode(db);
  d.vat_h = Math.round((d.subtotal_h * rate) / 10000);
  d.total_h = d.subtotal_h + d.vat_h;
  if (d.invoice_id) { // once invoiced, the invoice's own figures
    const i = db.prepare('SELECT vat_h, total_h FROM cust_invoices WHERE id=?').get(d.invoice_id);
    d.vat_h = i.vat_h; d.total_h = i.total_h;
  }
  if (money_) {
    d.cost_h = d.lines.some((l) => l.unit_cost_h == null) ? null : d.lines.reduce((s, l) => s + l.quantity * l.unit_cost_h, 0);
    if (waiting) {
      const c = AR().listCustomers(db, { ...user, role: ACC }).find((x) => x.id === d.customer_id);
      d.customer_owed_h = c.owed_h; d.customer_overdue_h = c.overdue_h; d.credit_limit_h = c.credit_limit_h;
      d.over_limit = c.credit_limit_h != null && c.owed_h + d.total_h > c.credit_limit_h;
    }
  }
  // over the customer's credit limit, only the CFO issues the invoice (audit MO-6)
  d.can = { decide: user.role === CFO && d.status === 'PRICE_APPROVAL' && d.created_by !== user.id, invoice: (d.over_limit ? user.role === CFO : [ACC, CFO].includes(user.role)) && d.status === 'READY' && d.created_by !== user.id,
    reject: user.role === ACC && d.status === 'READY', withdraw: user.role === MGR && waiting };
  return d;
}

// ───────────────────────── the CFO's answer, and stopping a sale ─────────────────────────
const setStatus = (db, d, user, status, note) => db.prepare('UPDATE direct_sales SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(status, user.id, now(), note, d.id);
function decidePrice(db, user, saleId, { approve, note }) {
  only(user, [CFO], 'Only the CFO can approve a price');
  return db.tx(() => {
    const d = getSale(db, user, saleId), why = text(note, 300);
    if (d.status !== 'PRICE_APPROVAL') throw conflict('This sale is not waiting for a price approval');
    if (d.created_by === user.id) throw new AppError(403, 'Another person must approve a sale you recorded');
    if (!approve && !why) throw bad('Say why the price is rejected');
    setStatus(db, d, user, approve ? 'READY' : 'REJECTED', why);
    audit(db, user, approve ? 'DIRECT_SALE_APPROVED' : 'DIRECT_SALE_REJECTED', 'direct_sale', d.id, `${d.number} price ${approve ? 'approved' : 'rejected'}${why ? `: ${why}` : ''}`);
    tell(db, user, [d.created_by], `The price of sale ${d.number} was ${approve ? 'approved' : 'rejected'}`, why || 'Accounts issue the invoice next.', d.id);
    if (approve) readyToInvoice(db, user, d);
    return getSale(db, user, d.id);
  });
}
// Before the invoice: the manager withdraws the sale, or accounts turn it down with a reason. No stock has moved yet.
function stopSale(db, user, saleId, { reason }) {
  only(user, [MGR, ACC], 'You do not have access to this');
  return db.tx(() => {
    const d = getSale(db, user, saleId), why = text(reason, 300);
    if (!(user.role === MGR ? d.can.withdraw : d.can.reject)) throw conflict('Only a sale without an invoice can be stopped');
    if (!why) throw bad('Say why the sale is stopped');
    setStatus(db, d, user, user.role === MGR ? 'CANCELLED' : 'REJECTED', why);
    audit(db, user, user.role === MGR ? 'DIRECT_SALE_WITHDRAWN' : 'DIRECT_SALE_REJECTED', 'direct_sale', d.id, `${d.number} ${user.role === MGR ? 'withdrawn' : 'turned down by accounts'}: ${why}`);
    if (user.role === ACC) tell(db, user, [d.created_by], `Accounts turned down sale ${d.number}`, why, d.id);
    return getSale(db, user, d.id);
  });
}

// ───────────────────────── the invoice: stock out and cost, together ─────────────────────────
function invoiceSale(db, user, saleId, body) {
  only(user, [ACC, CFO], 'Only accounts or the CFO can do this');
  const date = reqDate(body.date || today(), 'invoice date');
  if (date > today()) throw bad('The date cannot be in the future');
  return db.tx(() => {
    const d = getSale(db, user, saleId);
    if (d.status === 'PRICE_APPROVAL') throw conflict('The CFO has not approved the price of this sale yet');
    if (d.status !== 'READY') throw conflict('This sale is already closed');
    if (d.created_by === user.id) throw new AppError(403, 'Another person must invoice a sale you recorded');
    const short = d.lines.filter((l) => l.short);
    if (short.length) throw conflict(`Not enough stock: ${short.map((l) => `${l.item_code} has ${l.stock}, the sale needs ${l.quantity}`).join('; ')}`);
    if (d.over_limit && user.role !== CFO) throw conflict(`This sale takes ${d.customer_name} over their credit limit of SAR ${sar(d.credit_limit_h)} (they owe SAR ${sar(d.customer_owed_h)} now). Only the CFO can issue the invoice.`);
    const inv = AR().createInvoice(db, user, { customer_id: d.customer_id, date, due_date: body.due_date, einvoice_no: body.einvoice_no, notes: body.notes ?? d.note,
      account_id: require('./ledger').accountFor(db, 'SALES_DIRECT'),
      lines: d.lines.map((l) => ({ description: `${l.item_name} (${l.item_code})`, name_ar: l.item_name_ar, quantity: l.quantity, unit_price: sar(l.unit_price_h) })) }, { limitChecked: true });
    const cost = db.prepare('SELECT unit_cost_h FROM item_costs WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1');
    const setCost = db.prepare('UPDATE direct_sale_lines SET unit_cost_h=? WHERE sale_id=? AND item_id=?');
    for (const l of d.lines) {
      setCost.run(cost.get(l.item_id, date)?.unit_cost_h ?? null, d.id, l.item_id);
      S.post(db, user, { itemId: l.item_id, type: 'STOCK_ADJUSTMENT', delta: -l.quantity, refType: 'DIRECT_SALE', refId: d.id, note: `${d.number} · ${d.customer_name}` });
    }
    db.prepare("UPDATE direct_sales SET status='INVOICED', invoice_id=? WHERE id=?").run(inv.id, d.id);
    audit(db, user, 'DIRECT_SALE_INVOICED', 'direct_sale', d.id, `${d.number} invoiced as ${inv.number}; stock out: ${d.lines.slice(0, 8).map((l) => `${l.item_code} ${l.quantity}`).join(', ')}`);
    tell(db, user, [d.created_by], `Sale ${d.number} is invoiced: hand over the goods`, `Invoice ${inv.number}`, d.id);
    return getSale(db, user, d.id);
  });
}

// ───────────────────────── called by receivables.js, inside its own transaction ─────────────────────────
/** The sale behind an invoice, with what can still be returned; null for an ordinary invoice. */
function ofInvoice(db, invoiceId) {
  const d = db.prepare('SELECT d.id, d.number, w.name AS source_name, w.code AS source_code FROM direct_sales d JOIN warehouses w ON w.id=d.warehouse_id WHERE d.invoice_id=?').get(invoiceId);
  if (!d) return null;
  d.lines = linesOf(db, d.id).map(({ unit_cost_h, list_price_h, ...l }) => l);
  return d;
}
/** Goods given back: the lines of the credit note at the price they were sold for, and the stock they put back. */
function returnLines(db, inv, returns) {
  const d = ofInvoice(db, inv.id);
  if (!d) throw bad('Only goods sold from the warehouse or factory can be returned to stock');
  const seen = new Set(), items = [];
  for (const r of S.arr(returns, 'returns')) {
    const q = qty(r.quantity);
    if (!q) continue;
    const k = d.lines.findIndex((l) => l.item_id === id(r.item_id, 'item')), l = d.lines[k];
    if (!l || seen.has(l.item_id)) throw bad('Unknown item, or the same item twice');
    seen.add(l.item_id);
    if (q > l.quantity - l.returned) throw conflict(`Only ${l.quantity - l.returned} of ${l.item_code} can still be returned`);
    const rate = inv.lines[k].vat_rate_bp;
    items.push({ item_id: l.item_id, quantity: q, line: { description: `${l.item_name} (${l.item_code})`, ...(l.item_name_ar ? { name_ar: l.item_name_ar } : {}), quantity: q, unit_price_h: l.unit_price_h, vat_rate_bp: rate, amount_h: q * l.unit_price_h, vat_h: Math.round((q * l.unit_price_h * rate) / 10000) } });
  }
  if (!items.length) throw bad('Enter how many of at least one item came back');
  return { sale: d, items, lines: items.map((x) => x.line) };
}
function postReturn(db, user, ret, credit) {
  const ins = db.prepare('INSERT INTO direct_sale_returns (sale_id, credit_id, item_id, quantity, created_by, created_at) VALUES (?,?,?,?,?,?)');
  for (const x of ret.items) {
    ins.run(ret.sale.id, credit.id, x.item_id, x.quantity, user.id, now());
    S.post(db, user, { itemId: x.item_id, type: 'STOCK_ADJUSTMENT', delta: x.quantity, refType: 'DIRECT_SALE_RETURN', refId: ret.sale.id, note: `${credit.number} · ${ret.sale.number}` });
  }
}
/** An invoice or credit note was cancelled: whatever stock it moved goes back. */
function afterCancel(db, user, inv, why) {
  if (inv.kind === 'CREDIT') {
    for (const r of db.prepare('SELECT r.sale_id, r.item_id, r.quantity, i.item_code FROM direct_sale_returns r JOIN items i ON i.id=r.item_id WHERE r.credit_id=?').all(inv.id)) {
      const have = S.stockOf(db, r.item_id);
      if (have < r.quantity) throw conflict(`Not enough stock: ${r.item_code} has ${have}, the credit note put back ${r.quantity}`);
      S.post(db, user, { itemId: r.item_id, type: 'STOCK_ADJUSTMENT', delta: -r.quantity, refType: 'DIRECT_SALE_CANCEL', refId: r.sale_id, note: `${inv.number} cancelled` });
    }
    return;
  }
  const d = db.prepare("SELECT * FROM direct_sales WHERE invoice_id=? AND status='INVOICED'").get(inv.id);
  if (!d) return;
  for (const l of linesOf(db, d.id)) S.post(db, user, { itemId: l.item_id, type: 'STOCK_ADJUSTMENT', delta: l.quantity, refType: 'DIRECT_SALE_CANCEL', refId: d.id, note: `${d.number} · ${inv.number} cancelled` });
  setStatus(db, d, user, 'CANCELLED', `Invoice ${inv.number} cancelled: ${why}`.slice(0, 400));
  audit(db, user, 'DIRECT_SALE_CANCELLED', 'direct_sale', d.id, `${d.number}: invoice ${inv.number} cancelled, the goods are back in stock`);
  tell(db, user, [d.created_by], `Sale ${d.number} was cancelled: the goods are back in stock`, why, d.id);
}

// ───────────────────────── the books (called by ledger.js with the other stock movements) ─────────────────────────
// The sale itself (customer, income, VAT) is booked from the invoice. This is the cost of the goods that left with it.
function stockEntries(ctx, inv) {
  const { db, cost } = ctx;
  const build = (rows, sign, prefix, what) => {
    const by = new Map();
    for (const r of rows) {
      if (!by.has(r.doc)) by.set(r.doc, { ...r, v: 0 });
      by.get(r.doc).v += r.q * cost.at(r.item_id, r.d);
      ctx.moves.push([r.item_id, r.d, -sign * r.q]);
    }
    for (const e of by.values()) ctx.add({ source: `${prefix}:${e.doc}`, date: e.d, ref: e.ref, memo: `${what} — ${e.customer_name} (${e.number})`,
      lines: [{ a: ctx.acc('COGS_DIRECT'), v: sign * e.v, w: e.w }, { a: inv(e.w), v: -sign * e.v, w: e.w }] });
  };
  const from = 'JOIN direct_sales d ON d.id=x.sale_id JOIN customers c ON c.id=d.customer_id JOIN cust_invoices i';
  const cols = 'i.id AS doc, i.invoice_date AS d, i.number AS ref, d.number, d.warehouse_id AS w, c.name AS customer_name, x.item_id, x.quantity AS q';
  build(db.prepare(`SELECT ${cols} FROM direct_sale_lines x ${from} ON i.id=d.invoice_id WHERE i.status='ISSUED' ORDER BY x.id`).all(), 1, 'DSC', 'Cost of goods sold');
  build(db.prepare(`SELECT ${cols} FROM direct_sale_returns x ${from} ON i.id=x.credit_id WHERE i.status='ISSUED' ORDER BY x.id`).all(), -1, 'DSR', 'Goods returned to stock');
}

const waitingCount = (db, status) => db.prepare('SELECT COUNT(*) n FROM direct_sales WHERE status=?').get(status).n;

module.exports = { listPrices, setPrices, priceHistory, options, createSale, listSales, getSale, decidePrice, stopSale, invoiceSale, ofInvoice, returnLines, postReturn, afterCancel, stockEntries, waitingCount };
