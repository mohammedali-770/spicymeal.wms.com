'use strict';
// Full tax invoices to companies, cleared by ZATCA (e-invoicing phase 2). ZATCA: an invoice to a business is sent to it first;
// ZATCA checks it, stamps it and sends it back, and only then is it given to the customer.
//
//   • The ERP is an invoicing unit of its own, beside the tills (poszatca.js): its key is made and kept on the server, sealed.
//     The administrator or the CFO links it with a one-time code from the Fatoora portal (Branch POS → ZATCA).
//   • Once linked, every customer invoice and credit note gets its document in the same step that saves it: counter, hash of
//     the document before it, signature. It is sent at once, and by the minute job until ZATCA answers.
//   • Refused by ZATCA: the details are put right and it is sent again as a new document. A document is never changed or
//     deleted. A cleared invoice is never cancelled, only credited.
//   • A document belongs to the ZATCA environment it was signed for. With ZATCA's test systems nothing changes for accounts:
//     the invoices are sent as a test beside the present way of working (mode 'test'). The rules below bind in mode 'real'.
//   • Not linked (mode 'off'): accounts type the number of the invoice made in the other e-invoicing system, as before.
const crypto = require('node:crypto');
const S = require('./services');
const X = require('./zatcaxml');
const PZ = require('./poszatca');
const LA = require('./lwauth');
const qrcode = require('./vendor/qrcode-generator');
const { locked } = require('./locked');
const N = () => require('./notify');

const { AppError, bad, conflict, notFound, audit, now, today, addDays } = S;
const PER_RUN = 15, BUDGET_MS = 25_000;
const DONE = ['CLEARED', 'WARNING'];
const HOLD_MS = 90_000; // while one request is at ZATCA, no other sends the same document

/** The other numbers ZATCA takes for a customer without a VAT number. */
const ID_TYPES = { 700: 'Unified number (700)', NAT: 'National ID', IQA: 'Iqama', TIN: 'Tax number (TIN)', MOM: 'MOMRAH licence', MLS: 'MHRSD licence', SAG: 'MISA licence', GCC: 'GCC ID', PAS: 'Passport', OTH: 'Other' };

// ───────────────────────── the ERP's own unit ─────────────────────────
const unitOf = (db) => db.prepare('SELECT * FROM zatca_company_unit WHERE id=1').get() || { status: 'NONE' };
/** 'real': ZATCA must clear every invoice. 'test': linked to ZATCA's test system. 'off': not linked. */
function mode(db) {
  const u = unitOf(db);
  if (u.status !== 'READY' || u.env !== PZ.settings(db).env) return 'off';
  return u.env === 'production' ? 'real' : 'test';
}
const sellerOf = (s) => ({ name: s.name, vatNumber: s.vat_number, idType: /^7\d{9}$/.test(s.crn) ? '700' : 'CRN', idNo: s.crn, street: s.street, building: s.building, district: s.district, city: s.city, postalCode: s.postal_code });

/** The buyer on the three test documents of a link: the one of ZATCA's own samples (a seller may not invoice itself). */
const CHECK_BUYER = { vatNumber: '399999999800003', idType: 'CRN', idNo: '1010010001', name: 'شركة للفحص Check company' };
/** Links the ERP to ZATCA: a new key and request, the portal's one-time code, ZATCA's three test documents, the certificate. */
async function link(db, user, body = {}) {
  const s = PZ.settings(db), otp = String(body.otp || '').trim();
  if (!PZ.complete(s)) throw bad('Fill in and save the company’s tax details first');
  if (!/^\d{6}$/.test(otp)) throw bad('The code from the Fatoora portal has 6 digits');
  const said = (r) => PZ._messages(r.data).join('; ') || `HTTP ${r.status}`;
  const key = X.newKey(), seller = sellerOf(s);
  const csr = X.makeCsr(key, { env: s.env, commonName: 'SpicyMeal-ERP-Invoices', unit: 'Head Office', taxpayer: s.name, vatNumber: s.vat_number, serial: `1-SpicyMeal|2-ERP|3-${crypto.randomUUID()}`, address: s.city, industry: s.industry || 'Restaurant' });
  const c = await PZ._call(s.env, '/compliance', { otp, body: { csr: Buffer.from(csr).toString('base64') } });
  if (c.status !== 200 || !c.data?.binarySecurityToken) throw new AppError(400, `ZATCA refused the request: ${said(c)}`);
  const auth = { token: c.data.binarySecurityToken, secret: c.data.secret }, cert = PZ._certOf(auth.token);
  let pih = X.FIRST_PIH, icv = 0;
  for (const kind of ['INVOICE', 'CREDIT', 'DEBIT']) {
    const uuid = crypto.randomUUID(), at = now();
    const d = X.writeInvoice({ kind, number: `CHECK-${++icv}`, uuid, icv, pih, issuedAt: at, supplyDate: today(), seller, buyer: { ...seller, ...CHECK_BUYER }, lines: [{ name: 'صنف للفحص Check item', qty: 1, price_h: 10000, net_h: 10000, vat_h: 1500 }], creditFor: 'CHECK-1', reason: 'فحص الربط check' }, { key, cert });
    pih = d.hash;
    const r = await PZ._call(s.env, '/compliance/invoices', { auth, body: { invoiceHash: d.hash, uuid, invoice: Buffer.from(d.xml).toString('base64') } });
    if (![200, 202].includes(r.status)) throw new AppError(400, `ZATCA did not accept the test invoice: ${said(r)}`);
  }
  const p = await PZ._call(s.env, '/production/csids', { auth, body: { compliance_request_id: String(c.data.requestID) } });
  if (p.status !== 200 || !p.data?.binarySecurityToken) throw new AppError(400, `ZATCA did not issue the certificate: ${said(p)}`);
  const seal = (t) => LA._seal(LA._keyOf(db), t);
  db.prepare(`INSERT INTO zatca_company_unit (id, env, status, private_key, token, secret, cert, linked_by, linked_at, updated_at) VALUES (1,?,'READY',?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET env=excluded.env, status=excluded.status, private_key=excluded.private_key, token=excluded.token, secret=excluded.secret, cert=excluded.cert,
        linked_by=excluded.linked_by, linked_at=excluded.linked_at, updated_at=excluded.updated_at`)
    .run(s.env, seal(key), p.data.binarySecurityToken, seal(p.data.secret), PZ._certOf(p.data.binarySecurityToken), user.id, now(), now());
  audit(db, user, 'ZATCA_COMPANY_LINKED', 'zatca_company_unit', 1, `${s.env}: certificate issued`);
  return PZ.overview(db);
}
// a till's invoice ZATCA refused, for a sale voided since then, is not needed any more
const NEEDED = "NOT (status='REJECTED' AND source='TILL' AND EXISTS (SELECT 1 FROM pos_tax_docs t JOIN pos_orders o ON o.id=t.order_id WHERE t.id=zatca_docs.source_id AND t.kind='INVOICE' AND o.status<>'PAID'))";
/** Called when the tax details change (poszatca.js): another environment or VAT number needs a new link. */
function detailsMoved(db, before, after) {
  if (before.env === 'production' && db.prepare(`SELECT 1 FROM zatca_docs WHERE env='production' AND replaced_by IS NULL AND status IN ('PENDING'${before.env === after.env ? '' : ",'REJECTED'"}) AND ${NEEDED} LIMIT 1`).get()) throw conflict('Some invoices to companies are waiting for ZATCA, or were refused and not sent again. Finish them first, then change this.');
  if (before.env === 'production') require('./tilltax').detailsMoved(db, before.env !== after.env);
  db.prepare("UPDATE zatca_company_unit SET status='NONE', updated_at=? WHERE id=1 AND status<>'NONE'").run(now());
}
/** For the ZATCA page of Branch POS. */
function overview(db) {
  const u = unitOf(db), env = PZ.settings(db).env, on = u.status === 'READY' && u.env === env;
  const counts = Object.fromEntries(db.prepare(`SELECT status, COUNT(*) n FROM zatca_docs WHERE env=? AND replaced_by IS NULL AND ${NEEDED} GROUP BY status`).all(env).map((r) => [r.status, Number(r.n)]));
  return { status: on ? 'READY' : 'NONE', linked_at: on ? u.linked_at : null, cert_ends_at: on ? PZ.certEnds(u.cert) : null, counts };
}

// ───────────────────────── the customer's details ─────────────────────────
/** What ZATCA needs of a business customer and is missing or wrong, in words (null: nothing). */
function missingOf(c) {
  const out = [];
  if (!X.ARABIC.test(c.name_ar || c.name || '')) out.push('Arabic name');
  if (c.vat_number ? !/^3\d{13}3$/.test(c.vat_number) : !(c.id_type && c.id_no) && !/^\d{10}$/.test(c.cr_number || '')) out.push(c.vat_number ? 'a VAT number that starts and ends with 3' : 'VAT number, or another ID number');
  for (const [k, w] of [['street', 'street'], ['building', 'building number'], ['district', 'district'], ['city', 'city'], ['postal_code', 'postal code']]) if (!c[k]) out.push(w);
  return out.length ? out : null;
}
function buyerOf(c) {
  const cr = /^\d{10}$/.test(c.cr_number || '') ? c.cr_number : null;
  const [idType, idNo] = c.id_type && c.id_no && !(c.vat_number && cr) ? [c.id_type, c.id_no] : cr ? [cr.startsWith('7') ? '700' : 'CRN', cr] : [null, null];
  return { name: X.ARABIC.test(c.name_ar || '') ? c.name_ar : c.name, vatNumber: c.vat_number || null, idType, idNo, street: c.street, building: c.building, district: c.district, city: c.city, postalCode: c.postal_code };
}
/** The customer's tax details as typed: checked when they are saved. */
function customerFields(body, str) {
  const v = { name_ar: str(body.name_ar, 120), id_type: str(body.id_type, 3), id_no: str(body.id_no, 20), street: str(body.street, 120), building: str(body.building, 4), district: str(body.district, 80), city: str(body.city, 80), postal_code: str(body.postal_code, 5) };
  if (v.name_ar && !X.ARABIC.test(v.name_ar)) throw bad('Write the Arabic name in Arabic');
  if (v.id_type && !ID_TYPES[v.id_type]) throw bad('Choose the ID type from the list');
  if (v.id_no) v.id_no = v.id_no.replace(/[\s-]/g, '');
  if (!v.id_type !== !v.id_no) throw bad('Enter both the ID type and the ID number, or neither');
  if (v.id_no && !(['700', 'NAT', 'IQA', 'TIN'].includes(v.id_type) ? /^\d{10}$/ : /^[A-Za-z0-9]+$/).test(v.id_no)) throw bad(['700', 'NAT', 'IQA', 'TIN'].includes(v.id_type) ? 'This ID number has 10 digits' : 'The ID number has letters and digits only');
  if (v.building && !/^\d{4}$/.test(v.building)) throw bad('The building number has 4 digits');
  if (v.postal_code && !/^\d{5}$/.test(v.postal_code)) throw bad('The postal code has 5 digits');
  return v;
}

// ───────────────────────── documents ─────────────────────────
/** The document that counts for an invoice: the real one if there is one, else the last test (only while ZATCA's test system is chosen). */
function docOf(db, source, sourceId) {
  const last = db.prepare('SELECT * FROM zatca_docs WHERE source=? AND source_id=? AND env=? ORDER BY id DESC LIMIT 1');
  const env = PZ.settings(db).env;
  return last.get(source, sourceId, 'production') || (env !== 'production' ? last.get(source, sourceId, env) : null) || null;
}
/** Writes and signs the next document of the ERP's unit. Inside the caller's transaction, so counters never repeat or skip. */
function addDoc(db, user, source, sourceId, d) {
  const u = unitOf(db), s = PZ.settings(db);
  const last = db.prepare('SELECT icv, hash FROM zatca_docs WHERE env=? ORDER BY icv DESC LIMIT 1').get(u.env);
  const uuid = crypto.randomUUID(), icv = (last?.icv || 0) + 1, issuedAt = now();
  const full = { ...d, seller: sellerOf(s), issuedAt };
  const w = X.writeInvoice({ ...full, uuid, icv, pih: last?.hash || X.FIRST_PIH }, { key: LA._open(LA._keyOf(db), u.private_key), cert: u.cert });
  const old = docOf(db, source, sourceId);
  db.prepare(`INSERT INTO zatca_docs (uuid, source, source_id, kind, number, env, icv, hash, xml, data, qr, status, tries, issued_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,'PENDING',0,?,?)`)
    .run(uuid, source, sourceId, d.kind, d.number, u.env, icv, w.hash, w.xml, JSON.stringify(full), w.qr, issuedAt, user.id);
  if (old && old.env === u.env) db.prepare('UPDATE zatca_docs SET replaced_by=? WHERE id=?').run(uuid, old.id);
}
const needs = (miss) => `ZATCA needs more details of this customer. Add to the customer: ${miss.join(', ')}`;
const only15 = (lines) => lines.every((l) => l.vat_rate_bp === X.VAT_BP);

/** Before an invoice is saved (mode 'real'): what ZATCA would refuse is said now, while it is easy to put right. */
function checkNew(db, customer, lines, date) {
  if (mode(db) !== 'real') return;
  const miss = missingOf(customer);
  if (miss) throw bad(needs(miss));
  if (customer.vat_number === PZ.settings(db).vat_number) throw bad('This customer has our own VAT number. ZATCA takes no invoice from a company to itself.');
  if (!only15(lines)) throw bad('Every line of a tax invoice sent from here has 15% VAT');
  if (date > today()) throw bad('The date cannot be in the future');
}
/** An invoice from before the link with a line that is not at 15% VAT: it stays with the other e-invoicing system, and so do its credit notes. */
const elsewhere = (db, i) => mode(db) === 'real' && !docOf(db, 'CUST', i.id) && !only15(typeof i.lines === 'string' ? JSON.parse(i.lines) : i.lines);
/** Before a credit note is saved (mode 'real'): the invoice it lowers must be with ZATCA, or from before the link. */
function checkCredit(db, inv, lines, no) {
  if (mode(db) !== 'real') return;
  if (elsewhere(db, inv)) { if (!no) throw bad('Make this credit note in the other e-invoicing system, and type its number here'); return; }
  const d = docOf(db, 'CUST', inv.id);
  if (d?.status === 'PENDING') throw conflict(`ZATCA has not cleared ${inv.number} yet. Try again in a few minutes.`);
  if (d?.status === 'REJECTED') throw conflict(`ZATCA refused ${inv.number}, so it was not issued. Put it right and send it again, or cancel it.`);
  if (!only15(lines)) throw bad('Every line of a tax invoice sent from here has 15% VAT');
  const miss = missingOf(db.prepare('SELECT * FROM customers WHERE id=?').get(inv.customer_id));
  if (miss) throw bad(needs(miss));
}
/** The number typed from the other e-invoicing system; none when ZATCA clears this one from here, under its own number. */
const typedNo = (db, no, creditOf) => (mode(db) !== 'real' || (creditOf && elsewhere(db, creditOf)) ? no : null);
/** Whether the invoice is with ZATCA: then it is credited, never cancelled. */
const issued = (db, invId) => { const d = docOf(db, 'CUST', invId); return !!d && d.env === 'production' && d.status !== 'REJECTED'; };

/** Makes the document of a customer invoice or credit note that was just saved. Returns what is missing, or null when it was made. */
function addInvoice(db, user, invId) {
  if (mode(db) === 'off') return null;
  const i = db.prepare('SELECT * FROM cust_invoices WHERE id=?').get(invId), c = db.prepare('SELECT * FROM customers WHERE id=?').get(i.customer_id), lines = JSON.parse(i.lines);
  if (!only15(lines) || (i.einvoice_no && mode(db) === 'real')) return null; // the other e-invoicing system's
  const miss = missingOf(c);
  if (miss) return miss; // stops an invoice only in mode 'real', and before it is saved (checkNew)
  const of = i.kind === 'CREDIT' ? db.prepare('SELECT number, einvoice_no FROM cust_invoices WHERE id=?').get(i.credit_of) : null;
  addDoc(db, user, 'CUST', i.id, { kind: i.kind, number: i.number, supplyDate: i.invoice_date, dueDate: i.kind === 'INVOICE' ? i.due_date : null, buyer: buyerOf(c), payable_h: i.total_h,
    lines: lines.map((l) => ({ name: X.itemName(l.description, l.name_ar), qty: l.quantity, price_h: l.unit_price_h, net_h: l.amount_h, vat_h: Math.round((l.amount_h * l.vat_rate_bp) / 10000) })), ...(of ? { creditFor: of.einvoice_no || of.number, reason: i.notes } : { note: i.notes }) });
  return null;
}
/** Accounts send an invoice again after ZATCA refused it, or one that was saved before the link. */
const sendAgain = locked((db, user, invId) => {
  if (user.role !== 'ACCOUNTANT') throw new AppError(403, 'Only accounts can do this');
  const i = db.prepare('SELECT * FROM cust_invoices WHERE id=?').get(S.id(invId, 'invoice'));
  if (!i) throw notFound('Invoice not found');
  if (!canSend(db, i, docOf(db, 'CUST', i.id))) throw conflict('This invoice cannot be sent to ZATCA now');
  if (i.kind === 'CREDIT') checkCredit(db, db.prepare('SELECT * FROM cust_invoices WHERE id=?').get(i.credit_of), JSON.parse(i.lines), i.einvoice_no);
  const miss = addInvoice(db, user, i.id);
  if (miss) throw bad(needs(miss));
  audit(db, user, 'ZATCA_INVOICE_SENT', 'cust_invoice', i.id, `${i.number} sent to ZATCA`);
});
const canSend = (db, i, d) => mode(db) !== 'off' && i.status === 'ISSUED' && !i.einvoice_no && (!d || d.status === 'REJECTED') && only15(JSON.parse(i.lines));

// ───────────────────────── ZATCA's clearance (right after saving, and the minute job) ─────────────────────────
async function clearPending(db, { limit = PER_RUN, budget = BUDGET_MS } = {}) {
  const u = unitOf(db);
  if (u.status !== 'READY') return 0;
  const start = Date.now(), at = new Date(start).toISOString();
  const rows = db.prepare("SELECT id, uuid, source, source_id, number, hash, xml, qr, tries FROM zatca_docs WHERE status='PENDING' AND env=? AND (next_try_at IS NULL OR next_try_at<=?) ORDER BY icv LIMIT ?").all(u.env, at, limit);
  const auth = rows.length ? { token: u.token, secret: LA._open(LA._keyOf(db), u.secret) } : null;
  let done = 0;
  for (const r of rows) {
    if (Date.now() - start > budget) break;
    // taken by this run: the minute job and a person saving an invoice never send the same document twice
    if (!db.prepare("UPDATE zatca_docs SET next_try_at=? WHERE id=? AND status='PENDING' AND (next_try_at IS NULL OR next_try_at<=?)").run(new Date(Date.now() + HOLD_MS).toISOString(), r.id, at).changes) continue;
    const body = { invoiceHash: r.hash, uuid: r.uuid, invoice: Buffer.from(r.xml).toString('base64') };
    const send = (path, clearance) => PZ._call(u.env, path, { auth, clearance, body }).catch((e) => ({ status: 0, data: { message: e.message } }));
    let res = await send('/invoices/clearance/single', '1');
    // 303: ZATCA has switched clearance off for a while; the signed invoice is then reported instead, and given to the customer
    if (res.status === 303) res = await send('/invoices/reporting/single', '0');
    const stamped = res.data?.clearedInvoice ? Buffer.from(res.data.clearedInvoice, 'base64').toString('utf8') : null;
    // 208, 409: ZATCA has it already (its first answer was lost on the way)
    const ok = [200, 202, 208, 409].includes(res.status), tries = r.tries + 1, vstatus = res.data?.validationResults?.status || null;
    const status = ok ? (res.status === 202 || vstatus === 'WARNING' ? 'WARNING' : 'CLEARED') : res.status === 400 ? 'REJECTED' : 'PENDING';
    db.prepare('UPDATE zatca_docs SET status=?, tries=?, result=?, cleared_xml=?, qr=?, cleared_at=?, next_try_at=? WHERE id=?')
      .run(status, tries, JSON.stringify({ http: res.status, status: vstatus, messages: PZ._messages(res.data) }), stamped, (stamped && X.qrOf(stamped)) || r.qr, ok ? now() : null,
        status === 'PENDING' ? new Date(Date.now() + Math.min(3600e3, 60e3 * 2 ** Math.min(tries, 6))).toISOString() : null, r.id);
    // refused: accounts are told, because the customer has no invoice until it is put right and sent again
    if (status === 'REJECTED' && u.env === 'production' && r.source === 'CUST') N().notify(db, N().roleUsers(db, 'ACCOUNTANT'), { kind: 'REQUEST', title: `ZATCA refused ${r.number}`, body: 'Put right what it names, then send the invoice again.', link: `#/cust-invoices/${r.source_id}` });
    if (status === 'REJECTED' && u.env === 'production' && r.source === 'TILL') N().notify(db, [...N().roleUsers(db, 'ADMIN'), ...N().roleUsers(db, 'CFO')], { kind: 'REQUEST', title: `ZATCA refused ${r.number}`, body: 'Put right what it names, then send the invoice again.', link: '#/pos?tab=zatca' });
    done += 1;
  }
  return done;
}

// ───────────────────────── what the invoice page shows ─────────────────────────
/** The last day for the tax invoice of a supply: 15 days after the end of its month (ZATCA). */
const lastDay = (date) => { const [y, m] = date.split('-').map(Number); return addDays(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10), 14); };
/** ZATCA's side of an invoice or credit note, for its page. */
function view(db, i) {
  const m = mode(db), d = docOf(db, 'CUST', i.id), real = d?.env === 'production', done = d && DONE.includes(d.status);
  const customer = m !== 'off' && !done && i.status === 'ISSUED' ? missingOf(db.prepare('SELECT * FROM customers WHERE id=?').get(i.customer_id)) : null;
  const issuedOn = d && done ? X.riyadh(d.issued_at).date : today(), last = lastDay(i.invoice_date);
  return { mode: m, elsewhere: elsewhere(db, i), status: d?.status || null, test: !!d && !real, messages: d?.result ? JSON.parse(d.result).messages : [], issued_at: d?.issued_at || null, cleared_at: d?.cleared_at || null,
    missing: customer, can_send: canSend(db, { ...i, lines: typeof i.lines === 'string' ? i.lines : JSON.stringify(i.lines) }, d), last_day: last, late: (real || m === 'real') && issuedOn > last, html: done ? taxHtml(d) : null };
}
/** The state of many invoices at once, for the list: invoice id → status. */
function states(db) {
  const env = PZ.settings(db).env, out = new Map();
  for (const r of db.prepare("SELECT source_id, status, env FROM zatca_docs WHERE source='CUST' AND replaced_by IS NULL AND env IN ('production', ?) ORDER BY CASE WHEN env='production' THEN 1 ELSE 0 END, id").all(env)) out.set(r.source_id, { status: r.status, test: r.env !== 'production' });
  return out;
}

const T = (ar, en) => `<span lang="ar">${ar}</span> <span class="en" lang="en">${en}</span>`;
const COLS = [['الوصف', 'Description'], ['الكمية', 'Quantity'], ['سعر الوحدة', 'Unit price'], ['المبلغ الخاضع للضريبة', 'Taxable amount'], ['نسبة الضريبة', 'VAT rate'], ['مبلغ الضريبة', 'VAT amount'], ['المجموع شامل الضريبة', 'Total with VAT']];
/** The tax invoice as it is given to the customer: Arabic first (the law's language), English beside it, ZATCA's QR code. */
function taxHtml(d) {
  const x = JSON.parse(d.data), a = X.amounts(x), e = X.esc, m = (h) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const at = X.riyadh(d.issued_at), q = qrcode(0, 'M');
  q.addData(d.qr); q.make();
  const who = (label, p) => `<div><div class="k">${label}</div><b>${e(p.name)}</b><div>${e([p.building, p.street].filter(Boolean).join(' '))}، ${e(p.district)}، ${e(p.city)} ${e(p.postalCode)}</div>`
    + (p.vatNumber ? `<div>${T('الرقم الضريبي', 'VAT number')} <bdi>${e(p.vatNumber)}</bdi></div>` : '') + (p.idNo ? `<div>${p.idType === 'CRN' ? T('السجل التجاري', 'CR number') : T('رقم الهوية', 'ID number')} <bdi>${e(p.idNo)}</bdi></div>` : '') + '</div>';
  const dmy = (v) => v && v.split('-').reverse().join('/');
  const fact = (label, v) => (v ? `<div>${label} <b><bdi>${e(v)}</bdi></b></div>` : ''), sum = (label, v, cls = '') => `<tr class="${cls}"><td colspan="6">${label}</td><td class="n">${v}</td></tr>`;
  return `<div class="taxinv" dir="rtl"><style>.taxinv{font-size:13px;line-height:1.5;color:#222;background:#fff;padding:16px;overflow-x:auto}.taxinv h1{font-size:19px;margin:0 0 4px;color:#222}.taxinv .en{color:#666;font-size:11px}.taxinv .k{color:#666;margin-bottom:2px}.taxinv .top{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:14px}.taxinv .top>div{flex:1 1 220px}.taxinv .top .qr{flex:0 0 130px}.taxinv .qr svg{width:130px;height:130px;display:block}.taxinv table{width:100%;border-collapse:collapse}.taxinv td,.taxinv th{padding:6px;border-bottom:1px solid #ddd;text-align:start;vertical-align:top;color:#222;font-size:13px}.taxinv th .en{display:block;font-weight:400}.taxinv .n{text-align:end;white-space:nowrap}.taxinv th.n{white-space:normal}@media print{.taxinv{overflow:visible}}.taxinv .sum td{border:0;text-align:end}.taxinv .tot td{font-weight:700;border-top:1px solid #222}.taxinv td .l{display:none}@media screen and (max-width:560px){.taxinv table,.taxinv tbody,.taxinv tr{display:block}.taxinv thead{display:none}.taxinv tr{padding:6px 0;border-bottom:1px solid #ddd}.taxinv td{display:flex;justify-content:space-between;gap:12px;padding:2px 0;border:0}.taxinv td .l{display:inline}.taxinv td.d{font-weight:600}.taxinv .sum tr{display:flex;justify-content:space-between;gap:12px;border:0}.taxinv .sum td{display:block}.taxinv .sum .tot td{border:0}.taxinv .sum tr.tot{border-top:1px solid #222}}.taxinv .testonly{border:1px dashed #b00;color:#b00;padding:6px 10px;margin-bottom:12px;font-weight:600}</style>`
    + (d.env === 'production' ? '' : `<div class="testonly">${T('للتجربة فقط: ليست فاتورة ضريبية', 'Test only: not a tax invoice')}</div>`)
    + `<div class="top"><div><h1>${d.kind === 'CREDIT' ? T('إشعار دائن', 'Credit note') : T('فاتورة ضريبية', 'Tax invoice')}</h1>${fact(T('الرقم', 'Number'), d.number)}${fact(T('تاريخ الإصدار', 'Issue date'), `${dmy(at.date)} ${at.time.slice(0, 5)}`)}${fact(T('تاريخ التوريد', 'Supply date'), dmy(x.supplyDate))}${fact(T('تاريخ الاستحقاق', 'Due date'), dmy(x.dueDate))}${fact(T('عن الفاتورة', 'Against invoice'), x.creditFor)}${x.creditFor ? fact(T('السبب', 'Reason'), x.reason) : ''}</div><div class="qr">${q.createSvgTag({ cellSize: 2, margin: 0, scalable: true })}</div></div>`
    + `<div class="top">${who(T('البائع', 'Seller'), x.seller)}${who(T('المشتري', 'Customer'), x.buyer)}</div>`
    + `<table><thead><tr>${COLS.map((c, k) => `<th${k ? ' class="n"' : ''}>${T(...c)}</th>`).join('')}</tr></thead><tbody>`
    // on a phone's screen each amount stands under the other with its name beside it, so nothing is cut off
    + x.lines.map((l) => `<tr><td class="d">${e(l.name)}</td>${[l.qty, m(l.price_h), m(l.net_h), '15%', m(l.vat_h), m(l.net_h + l.vat_h)].map((v, k) => `<td class="n"><span class="l">${T(...COLS[k + 1])}</span><span>${v}</span></td>`).join('')}</tr>`).join('')
    + `</tbody><tbody class="sum">${a.allowance ? sum(x.rounding_only ? T('تقريب', 'Rounding') : T('الخصم', 'Discount'), `-${m(a.allowance)}`) : ''}${a.charge ? sum(T('تقريب', 'Rounding'), m(a.charge)) : ''}${sum(T('الإجمالي غير شامل الضريبة', 'Total without VAT'), m(a.taxable))}${sum(T('ضريبة القيمة المضافة 15%', 'VAT 15%'), m(a.vat))}${a.rounding ? sum(T('تقريب', 'Rounding'), m(a.rounding)) : ''}${sum(T('الإجمالي المستحق بالريال', 'Total due (SAR)'), m(a.payable), 'tot')}</tbody></table>`
    + (x.note ? `<p>${e(x.note)}</p>` : '') + '</div>';
}
/** The stamped file ZATCA sent back (or the signed one, while it waits). */
function xmlFile(db, invId) {
  const d = docOf(db, 'CUST', S.id(invId, 'invoice'));
  if (!d) throw notFound('This invoice was not sent to ZATCA');
  return { name: PZ._fileName(d.xml, d.number), mime: 'application/xml', download: Buffer.from(d.cleared_xml || d.xml) };
}
/** Invoices to companies ZATCA refused or has not answered for an hour (Fix First). */
function stuck(db) {
  if (mode(db) !== 'real') return [];
  return db.prepare("SELECT d.source_id, d.number, d.status, d.issued_at FROM zatca_docs d JOIN cust_invoices i ON i.id=d.source_id AND i.status='ISSUED' WHERE d.source='CUST' AND d.env='production' AND d.replaced_by IS NULL AND (d.status='REJECTED' OR (d.status='PENDING' AND d.issued_at<?)) ORDER BY d.id")
    .all(new Date(Date.now() - 3600e3).toISOString());
}

module.exports = { ID_TYPES, mode, link, detailsMoved, overview, missingOf, customerFields, checkNew, checkCredit, typedNo, issued, addInvoice, sendAgain, clearPending, view, states, xmlFile, stuck, lastDay, docOf, addDoc, buyerOf, taxHtml };
