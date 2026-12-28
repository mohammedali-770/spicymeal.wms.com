'use strict';
// Company Sales: the companies we are trying to sell to, from the first contact to the invoice. The ERP's own records.
//   • A lead has an owner, what the company may spend, a stage and always a next day to follow up. The owner is reminded that day.
//   • A quote is of cooked meals (from the menu, or lines typed by hand) or of goods from the warehouse or factory. A price that
//     is not the menu's or the selling price list's waits for the CFO, exactly as in Direct Sales.
//   • Accepted: accounts say which customer it is. Meals become an ordinary customer invoice with the lines of the quote: no
//     warehouse stock moves, the branches cook as usual. Goods become a Direct Sales order that the manager records from the quote.
const S = require('./services');

const { AppError, bad, notFound, conflict, id, money, reqDate, audit, now, today, whOf, addDays } = S;
const MKT = 'MARKETING', MGR = 'WAREHOUSE_MANAGER', ACC = 'ACCOUNTANT', CFO = 'CFO', ADM = 'ADMIN';
const WRITERS = [MKT, MGR, CFO, ADM], READERS = [...WRITERS, ACC];
const STAGES = ['NEW', 'TALKING', 'QUOTED', 'WON', 'LOST'], OPEN = ['NEW', 'TALKING', 'QUOTED'];
const NOTE_KINDS = ['CALL', 'VISIT', 'MESSAGE', 'NOTE'];
const LIVE = ['PRICE_APPROVAL', 'READY', 'SENT', 'REJECTED']; // a quote a newer one replaces
const KINDS = ['MEALS', 'GOODS'];
const MAX_LINES = 100, MAX_QTY = 100000;
const dayOf = (iso) => N().internal.riyadh(new Date(iso)).slice(0, 10);
const sar = (h) => (h / 100).toFixed(2);
const lastId = (r) => Number(r.lastInsertRowid);
const DS = () => require('./directsales'), AR = () => require('./receivables'), N = () => require('./notify');
const see = (u) => { if (!READERS.includes(u.role)) throw new AppError(403, 'You do not have access to this'); };
const write = (u) => { if (!WRITERS.includes(u.role)) throw new AppError(403, 'Accounts can only see the leads and invoice the orders'); };
function text(v, label, max, required) {
  const t = v === undefined || v === null ? '' : String(v).trim();
  if (!t && required) throw bad(`${label} is required`);
  if (t.length > max) throw bad(`${label} is too long (at most ${max} letters)`);
  return t || null;
}
/** Who works on an accepted quote: accounts, and the managers when it is goods. */
const workersOf = (db, q) => [...N().roleUsers(db, ACC), ...(q.kind === 'GOODS' ? managersOf(db, q.warehouse_id) : [])];
const tell = (db, user, to, title, body, leadId) => { if (to.length) N().notify(db, to, { kind: 'REQUEST', title, body, link: `#/company-sales/${leadId}` }, user?.id); };

const managersOf = (db, wh) => db.prepare('SELECT id, warehouse_id FROM users WHERE role=? AND active=1').all(MGR).filter((u) => whOf(u) === wh).map((u) => u.id);

// ───────────────────────── leads ─────────────────────────
// A warehouse or factory manager sees the companies they look after, and those with a quote for goods of their warehouse.
const mineSql = "(l.owner_id=? OR l.created_by=? OR EXISTS (SELECT 1 FROM b2b_quotes g WHERE g.lead_id=l.id AND g.kind='GOODS' AND g.warehouse_id=?))";
const mineArgs = (u) => [u.id, u.id, whOf(u)];
const SELECT = `SELECT l.*, (SELECT name FROM users m WHERE m.id=l.created_by) AS created_by_name, o.name AS owner_name, o.active AS owner_active, c.name AS customer_name FROM b2b_leads l JOIN users o ON o.id=l.owner_id LEFT JOIN customers c ON c.id=l.customer_id`;
const isOpen = (l) => OPEN.includes(l.stage);
/** An accepted order that accounts still have something to do for: its customer, or the invoice of its meals. */
const forAccounts = (l, q) => q?.status === 'ACCEPTED' && (q.kind === 'GOODS' ? !l.customer_id : q.invoice_status !== 'ISSUED');

function getRow(db, user, leadId) {
  see(user);
  const l = db.prepare(`${SELECT} WHERE l.id=?${user.role === MGR ? ` AND ${mineSql}` : ''}`).get(id(leadId, 'lead'), ...(user.role === MGR ? mineArgs(user) : []));
  if (!l) throw notFound('Lead not found');
  return l;
}
const owners = (db) => db.prepare(`SELECT id, name FROM users WHERE active=1 AND demo=0 AND role IN (${S.IN(WRITERS)}) ORDER BY name`).all(...WRITERS);
const log = (db, user, leadId, kind, said) => db.prepare('INSERT INTO b2b_notes (lead_id, kind, text, by_user, at) VALUES (?,?,?,?,?)').run(leadId, kind, said, user.id, now());

const TODO = { PRICE: 'price_waiting', ACCOUNTS: 'accounts_waiting' }; // not stages: what waits for the CFO, and for accounts
function list(db, user, q = {}) {
  see(user);
  const mgr = user.role === MGR, t = today();
  const all = db.prepare(`${SELECT}${mgr ? ` WHERE ${mineSql}` : ''} ORDER BY l.next_date IS NULL, l.next_date, l.id DESC`).all(...(mgr ? mineArgs(user) : []));
  const quotes = new Map(db.prepare("SELECT q.lead_id, q.id, q.number, q.status, q.kind, q.subtotal_h, q.valid_until, i.status AS invoice_status FROM b2b_quotes q LEFT JOIN cust_invoices i ON i.id=q.invoice_id WHERE q.status<>'REPLACED' ORDER BY q.id").all().map((x) => [x.lead_id, x]));
  const rows = all.map((l) => ({ id: l.id, number: l.number, company: l.company, wants: l.wants, stage: l.stage, value_h: l.value_h, owner_id: l.owner_id, owner_name: l.owner_name, next_date: l.next_date, next_step: l.next_step,
    late: isOpen(l) && l.next_date < t, due: isOpen(l) && l.next_date === t, closed_at: l.closed_at, lost_reason: l.lost_reason, created_at: l.created_at, quote: quotes.get(l.id) || null, price_waiting: quotes.get(l.id)?.status === 'PRICE_APPROVAL', accounts_waiting: forAccounts(l, quotes.get(l.id)) }));
  const open = rows.filter(isOpen), since = addDays(t, -90), closed = rows.filter((l) => !isOpen(l) && l.closed_at && dayOf(l.closed_at) > since);
  const won = closed.filter((l) => l.stage === 'WON'), month = t.slice(0, 7);
  const wonNow = rows.filter((l) => l.stage === 'WON' && l.closed_at && dayOf(l.closed_at).slice(0, 7) === month);
  const stage = [...STAGES, ...Object.keys(TODO), 'ALL'].includes(q.stage) ? q.stage : 'OPEN';
  const owner = q.owner ? id(q.owner, 'owner') : null, find = String(q.q || '').trim().toLowerCase();
  const shown = rows.filter((l) => (stage === 'ALL' || (stage === 'OPEN' ? isOpen(l) : TODO[stage] ? l[TODO[stage]] : l.stage === stage)) && (!owner || l.owner_id === owner) && (!find || `${l.number} ${l.company} ${l.wants || ''}`.toLowerCase().includes(find)));
  return {
    today: t, stage, rows: shown.slice(0, 500), more: Math.max(0, shown.length - 500), counts: Object.fromEntries([['OPEN', open.length], ...STAGES.map((s) => [s, rows.filter((l) => l.stage === s).length]), ...Object.entries(TODO).map(([s, k]) => [s, rows.filter((l) => l[k]).length]), ['ALL', rows.length]]), partial: mgr,
    totals: { open: open.length, open_value_h: open.reduce((a, l) => a + (l.quote ? l.quote.subtotal_h : l.value_h || 0), 0), due: open.filter((l) => l.late || l.due).length,
      won_month: wonNow.length, won_month_h: wonNow.reduce((a, l) => a + (l.quote?.subtotal_h || 0), 0), closed_90: closed.length, won_90: won.length },
    owners: owners(db), can: { edit: WRITERS.includes(user.role) },
  };
}

function readLead(db, user, b, old) {
  const v = { company: text(b.company, 'Company', 120, true), contact_name: text(b.contact_name, 'Contact person', 120), phone: text(b.phone, 'Phone', 30), email: text(b.email, 'Email', 120),
    wants: text(b.wants, 'What they need', 500, true), source: text(b.source, 'How they reached us', 120), value_h: money(b.value, 'expected value') };
  if (v.phone && !/^[+0-9 ()-]{6,30}$/.test(v.phone)) throw bad('Phone number: digits only, for example 05XXXXXXXX or +9665XXXXXXXX');
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw bad('Enter a valid email address');
  v.owner_id = b.owner_id ? id(b.owner_id, 'owner') : old ? old.owner_id : user.id;
  if (v.owner_id !== old?.owner_id && !owners(db).some((o) => o.id === v.owner_id)) throw bad('Choose an owner from the list');
  const same = db.prepare(`SELECT number FROM b2b_leads WHERE lower(company)=lower(?) AND stage IN (${S.IN(OPEN)}) AND id<>?`).get(v.company, ...OPEN, old?.id || 0);
  if (same && (!old || isOpen(old))) throw conflict(`${v.company} already has an open lead: ${same.number}`);
  return v;
}
function nextStep(b) {
  const d = reqDate(b.next_date, 'day to follow up');
  if (d < today()) throw bad('The day to follow up is today or later');
  return [d, text(b.next_step, 'Next step', 200)];
}
const COLS = ['company', 'contact_name', 'phone', 'email', 'wants', 'source', 'value_h', 'owner_id'];
function create(db, user, body = {}) {
  write(user);
  return db.tx(() => {
    const v = readLead(db, user, body, null), [d, step] = nextStep(body), number = AR().nextNumber(db, 'b2b_leads', 'LD');
    const lid = lastId(db.prepare(`INSERT INTO b2b_leads (number, ${COLS.join(', ')}, stage, next_date, next_step, created_by, created_at) VALUES (?,${COLS.map(() => '?').join(',')},'NEW',?,?,?,?)`)
      .run(number, ...COLS.map((k) => v[k]), d, step, user.id, now()));
    audit(db, user, 'B2B_LEAD', 'b2b_lead', lid, `${number} added: ${v.company}`);
    if (v.owner_id !== user.id) tell(db, user, [v.owner_id], `${v.company} is yours to follow up`, step || v.wants, lid);
    return get(db, user, lid);
  });
}
function update(db, user, leadId, body = {}) {
  write(user);
  return db.tx(() => {
    const l = getRow(db, user, leadId), v = readLead(db, user, body, l);
    db.prepare(`UPDATE b2b_leads SET ${COLS.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...COLS.map((k) => v[k]), l.id);
    audit(db, user, 'B2B_LEAD', 'b2b_lead', l.id, `${l.number} changed: ${v.company}`, { before: Object.fromEntries(COLS.map((k) => [k, l[k]])) });
    if (v.owner_id !== l.owner_id) tell(db, user, [v.owner_id], `${v.company} is yours to follow up`, l.next_step || v.wants, l.id);
    return get(db, user, l.id, { gone: true });
  });
}
/** What was said or done, and the next day to follow up. A first contact moves a new lead on by itself. */
function addNote(db, user, leadId, body = {}) {
  write(user);
  return db.tx(() => {
    const l = getRow(db, user, leadId), kind = NOTE_KINDS.includes(body.kind) ? body.kind : null;
    if (!kind) throw bad('Choose what it was');
    log(db, user, l.id, kind, text(body.text, 'What was said', 1000, true));
    if (isOpen(l)) {
      const [d, step] = nextStep(body);
      db.prepare('UPDATE b2b_leads SET next_date=?, next_step=?, stage=? WHERE id=?').run(d, step, l.stage === 'NEW' && kind !== 'NOTE' ? 'TALKING' : l.stage, l.id);
    }
    return get(db, user, l.id);
  });
}
const close = (db, l, stage, reason) => db.prepare('UPDATE b2b_leads SET stage=?, lost_reason=?, closed_at=?, next_date=NULL, next_step=NULL WHERE id=?').run(stage, reason, now(), l.id);
/** Is the order of this accepted quote already an invoice, or a sale that still stands? */
const doneWith = (q) => (q.invoice_status === 'ISSUED' ? q.invoice_number : ['PRICE_APPROVAL', 'READY', 'INVOICED'].includes(q.sale_status) ? q.sale_number : null);
function lose(db, user, leadId, body = {}) {
  write(user);
  return db.tx(() => {
    const l = getRow(db, user, leadId), why = text(body.reason, 'Reason', 300, true);
    if (l.stage === 'LOST') throw conflict('This lead is already closed');
    const live = quotesOf(db, l.id).find((q) => LIVE.includes(q.status) || q.status === 'ACCEPTED');
    const at = live && live.status === 'ACCEPTED' ? doneWith(live) : null;
    if (at) throw conflict(`The order is already ${at}. Cancel that first.`);
    if (live) db.prepare('UPDATE b2b_quotes SET status=? WHERE id=?').run(live.status === 'SENT' ? 'REFUSED' : 'CANCELLED', live.id); // a quote the company never got was not refused by it
    close(db, l, 'LOST', why);
    if (live && live.status === 'ACCEPTED') tell(db, user, workersOf(db, live), `The order of quote ${live.number} was cancelled`, `${l.company}: ${why}`, l.id);
    log(db, user, l.id, 'LOST', why);
    audit(db, user, 'B2B_LEAD_LOST', 'b2b_lead', l.id, `${l.number} ${l.company} lost: ${why}`);
    return get(db, user, l.id);
  });
}
function reopen(db, user, leadId, body = {}) {
  write(user);
  return db.tx(() => {
    const l = getRow(db, user, leadId);
    if (l.stage !== 'LOST') throw conflict('Only a lost lead can be opened again');
    const same = db.prepare(`SELECT number FROM b2b_leads WHERE lower(company)=lower(?) AND stage IN (${S.IN(OPEN)})`).get(l.company, ...OPEN);
    if (same) throw conflict(`${l.company} already has an open lead: ${same.number}`);
    const [d, step] = nextStep(body);
    db.prepare("UPDATE b2b_leads SET stage='TALKING', lost_reason=NULL, closed_at=NULL, next_date=?, next_step=? WHERE id=?").run(d, step, l.id);
    log(db, user, l.id, 'REOPENED', step || '');
    audit(db, user, 'B2B_LEAD', 'b2b_lead', l.id, `${l.number} ${l.company} opened again`);
    return get(db, user, l.id);
  });
}

// ───────────────────────── quotes ─────────────────────────
const quotesOf = (db, leadId) => db.prepare(`SELECT q.*, u.name AS created_by_name, d.name AS decided_by_name, b.branch_name, w.name AS warehouse_name, w.code AS warehouse_code, i.number AS invoice_number, i.status AS invoice_status, s.number AS sale_number, s.status AS sale_status
  FROM b2b_quotes q JOIN users u ON u.id=q.created_by LEFT JOIN users d ON d.id=q.decided_by LEFT JOIN branches b ON b.id=q.branch_id LEFT JOIN warehouses w ON w.id=q.warehouse_id
  LEFT JOIN cust_invoices i ON i.id=q.invoice_id LEFT JOIN direct_sales s ON s.id=q.sale_id WHERE q.lead_id=? ORDER BY q.id DESC`).all(leadId);
const linesOf = (db, quoteId) => db.prepare('SELECT l.*, i.item_code, i.unit FROM b2b_quote_lines l LEFT JOIN items i ON i.id=l.item_id WHERE l.quote_id=? ORDER BY l.id').all(quoteId);

/** The menu before VAT, size by size, and the goods of the warehouse and the factory with their selling prices. No cost, no stock. */
function options(db, user) {
  write(user);
  const list = [];
  for (const m of db.prepare('SELECT menu_item_id, name_en, name_ar, category_en, prices FROM lw_menu_items ORDER BY category_en, name_en').all()) for (const z of menuSizes(m)) list.push({ menu_item_id: m.menu_item_id, category: m.category_en, ...z });
  const d = today(), price = db.prepare('SELECT price_h FROM selling_prices WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1');
  const whs = db.prepare('SELECT id, code, name FROM warehouses ORDER BY id').all().filter((w) => user.role !== MGR || w.id === whOf(user));
  return {
    vat_rate_bp: require('./finance').getCompany(db).vat_rate_bp, menu: list, warehouses: whs, owners: owners(db),
    branches: db.prepare('SELECT id, branch_name FROM branches WHERE active=1 ORDER BY branch_name').all(),
    goods: whs.flatMap((w) => S.listItems(db, { warehouse_id: w.id }).map((i) => ({ id: i.id, warehouse_id: w.id, item_code: i.item_code, item_name: i.item_name, item_name_ar: i.item_name_ar, unit: i.unit, price_h: price.get(i.id, d)?.price_h ?? null }))),
  };
}
/** The till keeps menu prices before VAT. A size's own name goes behind the meal's name when there is more than one. */
function menuSizes(m) {
  let prices = []; try { prices = JSON.parse(m.prices || '[]'); } catch { prices = []; }
  const all = (Array.isArray(prices) ? prices : []).filter(Boolean), sized = all.filter((p) => p.price_id != null);
  const h = (p) => (p && p.price != null && Number.isFinite(Number(p.price)) && Number(p.price) > 0 ? Math.round(Number(p.price) * 100) : null);
  const one = (p, key, size) => ({ size_key: key, name: size ? `${m.name_en} (${size})` : m.name_en, name_ar: m.name_ar ? (size ? `${m.name_ar} (${size})` : m.name_ar) : null, price_h: h(p) });
  return sized.length ? sized.map((p) => one(p, String(p.price_id), sized.length > 1 ? p.size || null : null)) : [one(all[0], '', null)];
}

function readLines(db, user, body, kind, wh) {
  const input = S.arr(body.lines), clean = [], seen = new Set(), items = kind === 'GOODS' ? S.itemsById(db) : null, d = today();
  if (!input.length) throw bad('Add at least one line');
  if (input.length > MAX_LINES) throw bad(`At most ${MAX_LINES} lines`);
  for (const [i, l] of input.entries()) {
    const n = i + 1, q = Number(String(l?.quantity ?? '').trim());
    if (!Number.isInteger(q) || q <= 0 || q > MAX_QTY) throw bad(`Line ${n}: enter a whole quantity`);
    let row;
    if (kind === 'GOODS') {
      const it = items.get(id(l.item_id, 'item'));
      if (!it || !it.active || it.warehouse_id !== wh) throw bad('Unknown or inactive item');
      row = { key: `i${it.id}`, item_id: it.id, name: it.item_name, name_ar: it.item_name_ar, list_h: db.prepare('SELECT price_h FROM selling_prices WHERE item_id=? AND effective_from<=? ORDER BY effective_from DESC, id DESC LIMIT 1').get(it.id, d)?.price_h ?? null };
    } else if (l.menu_item_id) {
      const m = db.prepare('SELECT menu_item_id, name_en, name_ar, prices FROM lw_menu_items WHERE menu_item_id=?').get(String(l.menu_item_id)), z = m && menuSizes(m).find((x) => x.size_key === String(l.size_key ?? ''));
      if (!z) throw bad(`Line ${n}: this meal is not on the menu any more`);
      row = { key: `m${m.menu_item_id}/${z.size_key}`, menu_item_id: m.menu_item_id, size_key: z.size_key, name: z.name, name_ar: z.name_ar, list_h: z.price_h };
    } else row = { key: null, name: text(l.name, `Line ${n}: what is sold`, 150, true), name_ar: null, list_h: null };
    if (row.key && seen.has(row.key)) throw bad('The same item is listed twice — combine it into one line');
    seen.add(row.key);
    const price = money(l.unit_price, 'price') ?? row.list_h;
    if (price === null) throw bad(`Line ${n}: enter the price`);
    if (price <= 0) throw bad('A selling price must be more than zero');
    clean.push({ ...row, quantity: q, price_h: price, amount_h: q * price });
  }
  return clean;
}
/** A new quote; the one before it, if the company has not accepted it, is replaced. The CFO's own prices need nobody else. */
function saveQuote(db, user, leadId, body = {}) {
  write(user);
  return db.tx(() => {
    const l = getRow(db, user, leadId), kind = KINDS.includes(body.kind) ? body.kind : null;
    if (!isOpen(l)) throw conflict('This lead is closed. Open it again first.');
    if (!kind) throw bad('Choose cooked meals or goods');
    const wh = kind === 'GOODS' ? id(body.warehouse_id, 'warehouse') : null;
    if (wh && (!db.prepare('SELECT 1 FROM warehouses WHERE id=?').get(wh) || (user.role === MGR && wh !== whOf(user)))) throw bad('Choose the warehouse or the factory');
    const branch = kind === 'MEALS' && body.branch_id ? id(body.branch_id, 'branch') : null;
    if (branch && !db.prepare('SELECT 1 FROM branches WHERE id=? AND active=1').get(branch)) throw bad('Branch not found');
    const until = reqDate(body.valid_until, 'last day of the quote'), day = body.for_date ? reqDate(body.for_date, 'day of the order') : null;
    if (until < today()) throw bad('The last day of the quote is today or later');
    if (day && day < today()) throw bad('The day of the order is today or later');
    const lines = readLines(db, user, body, kind, wh), special = lines.some((x) => x.price_h !== x.list_h), why = text(body.price_reason, 'Reason', 300);
    if (special && !why && user.role !== CFO) throw bad('Say why the price is not the list price: the CFO has to approve it');
    const rate = require('./finance').getCompany(db).vat_rate_bp, sub = lines.reduce((a, x) => a + x.amount_h, 0), vat = Math.round((sub * rate) / 10000);
    const own = special && user.role === CFO, status = special && !own ? 'PRICE_APPROVAL' : 'READY', number = AR().nextNumber(db, 'b2b_quotes', 'QT');
    db.prepare(`UPDATE b2b_quotes SET status='REPLACED' WHERE lead_id=? AND status IN (${S.IN(LIVE)})`).run(l.id, ...LIVE);
    if (l.stage === 'QUOTED') db.prepare("UPDATE b2b_leads SET stage='TALKING' WHERE id=?").run(l.id); // the company does not have the new one yet
    const qid = lastId(db.prepare(`INSERT INTO b2b_quotes (number, lead_id, kind, warehouse_id, branch_id, status, for_date, valid_until, note, price_reason, vat_rate_bp, subtotal_h, vat_h, created_by, created_at, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(number, l.id, kind, wh, branch, status, day, until, text(body.note, 'Note', 500), special ? why : null, rate, sub, vat, user.id, now(), own ? user.id : null, own ? now() : null));
    const ins = db.prepare('INSERT INTO b2b_quote_lines (quote_id, menu_item_id, size_key, item_id, name, name_ar, quantity, list_price_h, unit_price_h) VALUES (?,?,?,?,?,?,?,?,?)');
    for (const x of lines) ins.run(qid, x.menu_item_id ?? null, x.size_key ?? null, x.item_id ?? null, x.name, x.name_ar, x.quantity, x.list_h, x.price_h);
    log(db, user, l.id, 'QUOTE', number);
    audit(db, user, 'B2B_QUOTE', 'b2b_quote', qid, `${number} for ${l.company}: SAR ${sar(sub)} before VAT${status === 'PRICE_APPROVAL' ? ', price waiting for the CFO' : ''}`);
    if (status === 'PRICE_APPROVAL') tell(db, user, N().roleUsers(db, CFO), `Quote ${number} needs your approval of its price`, l.company, l.id);
    return get(db, user, l.id, { gone: true });
  });
}
function current(db, user, leadId, quoteId, ...states) {
  const l = getRow(db, user, leadId), q = quotesOf(db, l.id).find((x) => x.id === id(quoteId, 'quote'));
  if (!q) throw notFound('Quote not found');
  if (!states.includes(q.status)) throw conflict('This quote has moved on. Look at it again.');
  return [l, q];
}
function decide(db, user, leadId, quoteId, body = {}) {
  if (user.role !== CFO) throw new AppError(403, 'Only the CFO can approve a price');
  return db.tx(() => {
    const [l, q] = current(db, user, leadId, quoteId, 'PRICE_APPROVAL'), ok = body.approve === true, why = text(body.note, 'Reason', 300, !ok);
    db.prepare('UPDATE b2b_quotes SET status=?, decided_by=?, decided_at=?, decision_note=? WHERE id=?').run(ok ? 'READY' : 'REJECTED', user.id, now(), why, q.id);
    audit(db, user, ok ? 'B2B_QUOTE_APPROVED' : 'B2B_QUOTE_REJECTED', 'b2b_quote', q.id, `${q.number} price ${ok ? 'approved' : 'rejected'}${why ? `: ${why}` : ''}`);
    tell(db, user, [q.created_by], `The price of quote ${q.number} was ${ok ? 'approved' : 'rejected'}`, why || l.company, l.id);
    return get(db, user, l.id);
  });
}
function sent(db, user, leadId, quoteId, body = {}) {
  write(user);
  return db.tx(() => {
    const [l, q] = current(db, user, leadId, quoteId, 'READY'), [d, step] = nextStep(body);
    db.prepare("UPDATE b2b_quotes SET status='SENT', sent_at=? WHERE id=?").run(now(), q.id);
    db.prepare("UPDATE b2b_leads SET stage='QUOTED', next_date=?, next_step=? WHERE id=?").run(d, step, l.id);
    log(db, user, l.id, 'SENT', q.number);
    audit(db, user, 'B2B_QUOTE_SENT', 'b2b_quote', q.id, `${q.number} given to ${l.company}`);
    return get(db, user, l.id);
  });
}
function accept(db, user, leadId, quoteId) {
  write(user);
  return db.tx(() => {
    const [l, q] = current(db, user, leadId, quoteId, 'READY', 'SENT');
    db.prepare("UPDATE b2b_quotes SET status='ACCEPTED', accepted_at=? WHERE id=?").run(now(), q.id);
    close(db, l, 'WON', null);
    log(db, user, l.id, 'WON', q.number);
    audit(db, user, 'B2B_LEAD_WON', 'b2b_lead', l.id, `${l.number} ${l.company} accepted ${q.number}: SAR ${sar(q.subtotal_h)} before VAT`);
    const meals = q.kind === 'MEALS';
    const said = `${l.company} accepted quote ${q.number}`, known = !!l.customer_id; // known: chosen before an earlier answer was taken back
    if (meals || !known) tell(db, user, N().roleUsers(db, ACC), said, !meals ? 'Choose the customer, so that the sale can be recorded.' : known ? 'The customer is chosen. Issue the invoice.' : 'Choose the customer and issue the invoice.', l.id);
    if (!meals) tell(db, user, managersOf(db, q.warehouse_id), known ? `Quote ${q.number} is ready to be recorded as a sale` : said, known ? l.company : 'Record the sale once accounts have chosen the customer.', l.id);
    return get(db, user, l.id);
  });
}

/** The yes was a mistake, or the order changed: the quote is with the company again, as long as nothing was invoiced or sold. */
function unaccept(db, user, leadId, quoteId, body = {}) {
  write(user);
  return db.tx(() => {
    const [l, q] = current(db, user, leadId, quoteId, 'ACCEPTED'), at = doneWith(q), [d, step] = nextStep(body);
    if (at) throw conflict(`The order is already ${at}. Cancel that first.`);
    const same = db.prepare(`SELECT number FROM b2b_leads WHERE lower(company)=lower(?) AND stage IN (${S.IN(OPEN)})`).get(l.company, ...OPEN);
    if (same) throw conflict(`${l.company} already has an open lead: ${same.number}`);
    db.prepare("UPDATE b2b_quotes SET status='SENT', sent_at=COALESCE(sent_at, accepted_at), accepted_at=NULL WHERE id=?").run(q.id);
    db.prepare("UPDATE b2b_leads SET stage='QUOTED', closed_at=NULL, next_date=?, next_step=? WHERE id=?").run(d, step, l.id);
    log(db, user, l.id, 'UNDONE', q.number);
    audit(db, user, 'B2B_LEAD', 'b2b_lead', l.id, `${l.number} ${l.company}: the answer to ${q.number} was taken back`);
    tell(db, user, workersOf(db, q), `The answer to quote ${q.number} was taken back`, l.company, l.id);
    return get(db, user, l.id);
  });
}

// ───────────────────────── after the yes: the customer, then the invoice or the sale ─────────────────────────
/** Accounts say which customer the company is: one on the list, or a new one with the VAT number and the rest. */
function setCustomer(db, user, leadId, body = {}) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can do this');
  return db.tx(() => {
    const l = getRow(db, user, leadId), q = quotesOf(db, l.id).find((x) => x.status === 'ACCEPTED');
    if (!q) throw conflict('The company has not accepted a quote yet');
    const at = doneWith(q);
    if (at) throw conflict(`The order is already ${at}. Cancel that first.`);
    const cid = body.customer_id ? id(body.customer_id, 'customer') : AR().saveCustomer(db, user, null, body).id, c = db.prepare('SELECT id, name, active FROM customers WHERE id=?').get(cid);
    if (!c || !c.active) throw bad('Customer not found');
    db.prepare('UPDATE b2b_leads SET customer_id=? WHERE id=?').run(c.id, l.id);
    audit(db, user, 'B2B_LEAD', 'b2b_lead', l.id, `${l.number}: the customer is ${c.name}`);
    if (q.kind === 'GOODS') tell(db, user, managersOf(db, q.warehouse_id), `Quote ${q.number} is ready to be recorded as a sale`, l.company, l.id);
    return get(db, user, l.id);
  });
}
function ready(l, q) {
  if (!l.customer_id) throw conflict('Accounts have to choose the customer first');
  const at = doneWith(q);
  if (at) throw conflict(`The order is already ${at}.`);
}
function invoice(db, user, leadId, quoteId, body = {}) {
  if (user.role !== ACC) throw new AppError(403, 'Only accounts can do this');
  const date = reqDate(body.date || today(), 'invoice date');
  if (date > today()) throw bad('The date cannot be in the future');
  return db.tx(() => {
    const [l, q] = current(db, user, leadId, quoteId, 'ACCEPTED');
    if (q.kind !== 'MEALS') throw conflict('Goods are invoiced from their sale in Direct Sales');
    ready(l, q);
    const inv = AR().createInvoice(db, user, { customer_id: l.customer_id, date, due_date: body.due_date, einvoice_no: body.einvoice_no, notes: body.notes ?? `Quote ${q.number}`, branch_id: q.branch_id,
      lines: linesOf(db, q.id).map((x) => ({ description: x.name, name_ar: x.name_ar, quantity: x.quantity, unit_price: sar(x.unit_price_h), vat_rate: q.vat_rate_bp / 100 })) });
    db.prepare('UPDATE b2b_quotes SET invoice_id=? WHERE id=?').run(inv.id, q.id);
    log(db, user, l.id, 'INVOICE', inv.number);
    audit(db, user, 'B2B_QUOTE_INVOICED', 'b2b_quote', q.id, `${q.number} invoiced as ${inv.number}`);
    tell(db, user, [l.owner_id], `${l.company}: ${inv.number} is issued for quote ${q.number}`, '', l.id);
    return { ...get(db, user, l.id), invoice_id: inv.id };
  });
}
/** The manager records the sale of a goods quote. The CFO has already agreed its prices, so it goes straight to accounts. */
function recordSale(db, user, leadId, quoteId) {
  if (user.role !== MGR) throw new AppError(403, 'Only the warehouse or factory manager can record a sale');
  return db.tx(() => {
    const [l, q] = current(db, user, leadId, quoteId, 'ACCEPTED');
    if (q.kind !== 'GOODS' || q.warehouse_id !== whOf(user)) throw conflict('This order is not from your warehouse');
    ready(l, q);
    const d = DS().createSale(db, user, { customer_id: l.customer_id, note: `Quote ${q.number}`, price_reason: `Quote ${q.number}`, lines: linesOf(db, q.id).map((x) => ({ item_id: x.item_id, quantity: x.quantity, unit_price: sar(x.unit_price_h) })) }, { agreed: true });
    db.prepare('UPDATE b2b_quotes SET sale_id=? WHERE id=?').run(d.id, q.id);
    log(db, user, l.id, 'SALE', d.number);
    return { ...get(db, user, l.id), sale_id: d.id };
  });
}

// ───────────────────────── one lead ─────────────────────────
function get(db, user, leadId, { gone } = {}) {
  let l;
  try { l = getRow(db, user, leadId); } catch (e) { if (gone && e.status === 404) return { id: Number(leadId), gone: true }; throw e; } // given to another owner
  const t = today(), w = WRITERS.includes(user.role), acc = user.role === ACC, quotes = quotesOf(db, l.id).map((q) => ({ ...q, lines: linesOf(db, q.id), total_h: q.subtotal_h + q.vat_h, expired: ['READY', 'SENT'].includes(q.status) && q.valid_until < t }));
  const q = quotes[0] && quotes[0].status !== 'REPLACED' ? quotes[0] : null, won = q?.status === 'ACCEPTED', done = won ? doneWith(q) : null;
  return {
    ...l, today: t, late: isOpen(l) && l.next_date < t, due: isOpen(l) && l.next_date === t, quotes,
    notes: db.prepare('SELECT n.id, n.kind, n.text, n.at, u.name AS by_name FROM b2b_notes n JOIN users u ON u.id=n.by_user WHERE n.lead_id=? ORDER BY n.id DESC').all(l.id),
    company_info: require('./finance').getCompany(db), zatca: require('./einvoice').mode(db),
    can: { edit: w, note: w, quote: w && isOpen(l), lose: w && l.stage !== 'LOST' && !done, reopen: w && l.stage === 'LOST', decide: user.role === CFO && q?.status === 'PRICE_APPROVAL', send: w && q?.status === 'READY', accept: w && ['READY', 'SENT'].includes(q?.status), unaccept: w && won && !done,
      open_invoice: !!q?.invoice_id && [ACC, CFO, ADM].includes(user.role), open_sale: !!q?.sale_id && ([ACC, CFO, ADM].includes(user.role) || (user.role === MGR && q.warehouse_id === whOf(user))),
      customer: acc && won && !done, invoice: acc && won && !done && q.kind === 'MEALS' && !!l.customer_id, sale: user.role === MGR && won && !done && q.kind === 'GOODS' && q.warehouse_id === whOf(user) && !!l.customer_id },
    ...(w ? { owners: owners(db) } : {}), ...(acc && won ? { customers: db.prepare('SELECT id, name FROM customers WHERE active=1 ORDER BY name').all() } : {}),
  };
}

/** Every hour: the owner is told once about each day to follow up, from 8 in the morning. */
function reminders(db, at = new Date()) {
  const local = N().internal.riyadh(at), d = local.slice(0, 10);
  if (local.slice(11) < '08:00') return 0;
  const rows = db.prepare(`SELECT id, company, owner_id, next_step, wants, next_date FROM b2b_leads WHERE stage IN (${S.IN(OPEN)}) AND next_date<=? AND (reminded_for IS NULL OR reminded_for<>next_date)`).all(...OPEN, d);
  for (const l of rows) db.tx(() => {
    db.prepare('UPDATE b2b_leads SET reminded_for=next_date WHERE id=?').run(l.id);
    tell(db, null, [l.owner_id], `Follow up with ${l.company} today`, l.next_step || l.wants, l.id);
  });
  return rows.length;
}
/** For the home page: prices waiting for the CFO, and accepted quotes accounts still have something to do for. */
function waiting(db) {
  const n = (sql) => db.prepare(`SELECT COUNT(*) n FROM b2b_quotes q JOIN b2b_leads l ON l.id=q.lead_id LEFT JOIN cust_invoices i ON i.id=q.invoice_id ${sql}`).get().n;
  return { price: n("WHERE q.status='PRICE_APPROVAL'"), accounts: n("WHERE q.status='ACCEPTED' AND ((q.kind='MEALS' AND (i.id IS NULL OR i.status='CANCELLED')) OR (q.kind='GOODS' AND l.customer_id IS NULL))") };
}

module.exports = { list, get, create, update, addNote, lose, reopen, options, saveQuote, decide, sent, accept, unaccept, setCustomer, invoice, recordSale, reminders, waiting, READERS, WRITERS };
